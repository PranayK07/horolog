"""AI day previews with a scripted model and synthetic availability."""

import asyncio
import json
from datetime import UTC, datetime, timedelta
from typing import Any
from unittest.mock import patch
from zoneinfo import ZoneInfo

import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from horolog import day_ai, llm
from horolog.day_ai import DayRequest, Draft, Task, ground, place, propose
from horolog.settings import Settings

ZONE = ZoneInfo("America/New_York")
NOW = datetime(2026, 12, 30, 9, 15, 11, tzinfo=ZONE)
DAY = NOW.date()


@pytest.fixture(autouse=True)
def local_config(monkeypatch: pytest.MonkeyPatch) -> Settings:
    cfg = Settings(
        timezone=ZONE.key,
        llm_provider="openai",
        llm_model="fixture",
        workday_start_min=540,
        workday_end_min=1020,
        horizon_days=7,
    )
    monkeypatch.setattr(day_ai, "settings", lambda: cfg)
    return cfg


def task(name: str, minutes: int, *, at: str = "", after: str = "", before: str = "") -> Task:
    return Task(title=name, minutes=minutes, reason="A priority", at=at, after=after, before=before)


def test_exact_times_reserved_first_and_off_grid_busy_respected() -> None:
    draft = Draft(tasks=[task("Work", 45), task("Call", 30, at="10:00")])
    busy = [(NOW.replace(hour=10, minute=30), NOW.replace(hour=11, minute=5).astimezone(UTC))]
    result = place(DAY, draft, busy, NOW)
    call, work = result.suggestions
    assert call.title == "Call" and call.start.isoformat() == "2026-12-30T10:00:00-05:00"
    assert work.start.isoformat() == "2026-12-30T11:06:00-05:00"
    assert work.end - work.start == timedelta(minutes=45)
    assert result.model == "fixture" and result.timezone == ZONE.key
    assert len(busy) == 1 and not result.unscheduled


def test_conflicts_and_deadlines_reported_instead_of_silently_moved() -> None:
    draft = Draft(
        tasks=[
            task("Too early", 15, at="09:15"),
            task("Busy", 30, at="10:00"),
            task("No room", 60, after="16:15"),
            task("Deadline", 30, before="09:45"),
            task("Four PM", 60, after="16:00"),
        ]
    )
    busy = [(NOW.replace(hour=9, minute=59), NOW.replace(hour=11))]
    result = place(DAY, draft, busy, NOW)
    assert [s.title for s in result.suggestions] == ["Four PM"]
    assert result.suggestions[0].end.hour == 17
    assert len(result.unscheduled) == 4


def test_next_day_bounds_and_cross_midnight_busy_interval() -> None:
    day = DAY + timedelta(days=1)
    busy = [(NOW, NOW + timedelta(days=1, hours=1))]
    result = place(day, Draft(tasks=[task("Review", 25)]), busy, NOW)
    assert result.suggestions[0].start.isoformat() == "2026-12-31T10:16:00-05:00"
    for delta in (-1, 7):
        with pytest.raises(HTTPException) as error:
            place(DAY + timedelta(days=delta), Draft(tasks=[task("Review", 25)]), [], NOW)
        assert error.value.status_code == 422


def test_dst_nonexistent_local_time_is_not_proposed(local_config: Settings) -> None:
    local_config.workday_start_min = 0
    now = datetime(2026, 3, 8, 0, 0, tzinfo=ZONE)
    result = place(now.date(), Draft(tasks=[task("Check", 10, at="02:10")]), [], now)
    assert not result.suggestions and result.unscheduled


def test_invalid_requests_and_model_outputs() -> None:
    for text in (" ", "x" * 2001):
        with pytest.raises(ValidationError):
            DayRequest(date=DAY, goals=text)
    with pytest.raises(ValidationError):
        DayRequest.model_validate({"date": DAY, "goals": "Read", "provider": "external"})
    with pytest.raises(ValidationError):
        task("Test", 0)
    with pytest.raises(ValidationError):
        task("Test", 10, at="25:00")
    with pytest.raises(ValidationError):
        Draft(tasks=[task("Test", 10)] * 15)


def test_preview_calls_configured_structured_model() -> None:
    class Scripted:
        async def complete(self, system: str, user: str, schema: dict[str, Any], name: str) -> str:
            assert name == "Draft" and "tasks" in schema["properties"]
            assert user == f"Date: {body.date}\nGoals: {body.goals}"
            return json.dumps({"tasks": [task("Study", 45).model_dump()]})

    body = DayRequest(date=datetime.now(ZONE).date(), goals="45 minutes of studying")
    with patch.object(llm, "build_provider", return_value=Scripted()):
        draft = asyncio.run(propose(body))
    assert draft.tasks[0].minutes == 45


@pytest.mark.parametrize(
    ("failure", "status"), [(llm.ExtractionFailed, 422), (llm.ProviderError, 503)]
)
def test_failures_surface_without_raw_server_text(failure: type[Exception], status: int) -> None:
    body = DayRequest(date=datetime.now(ZONE).date(), goals="Write")
    with (
        patch.object(llm, "extract", side_effect=failure("private exception")),
        pytest.raises(HTTPException) as error,
    ):
        asyncio.run(propose(body))
    assert error.value.status_code == status
    assert "private exception" not in error.value.detail


def test_native_ollama_remedy_preserved(local_config: Settings) -> None:
    local_config.llm_provider = "ollama"
    body = DayRequest(date=datetime.now(ZONE).date(), goals="Study")
    message = "Horolog could not reach Ollama. Reopen Horolog.command."
    with (
        patch.object(llm, "extract", side_effect=llm.ProviderError(message)),
        pytest.raises(HTTPException) as error,
    ):
        asyncio.run(propose(body))
    assert error.value.status_code == 503 and error.value.detail == message


@pytest.mark.parametrize(
    "prefix", ["after", "starting no earlier than", "not before", "at or after"]
)
def test_flexible_time_is_not_exact(prefix: str) -> None:
    draft = Draft(tasks=[task("Study", 60, at="12:30", before="13:30")])
    ground(draft, f"Study for 60 minutes {prefix} 12:30 PM")
    start = NOW.replace(hour=13, minute=0, second=0)
    result = place(DAY, draft, [(start, start + timedelta(hours=1))], NOW)
    assert result.suggestions[0].start.hour == 14
    assert not result.unscheduled
    assert draft.tasks[0].at == "" and draft.tasks[0].before == ""


def test_source_takes_precedence_over_generated_times() -> None:
    draft = Draft(
        tasks=[
            task("Walk", 10, at="10:45"),
            task("Call", 10, at="14:00"),
            task("Study", 60, at="14:00"),
        ]
    )
    ground(draft, "Study for 45 minutes before noon. Walk for 30 minutes. Call for 1 hour at 9 PM.")
    assert draft.tasks[2].before == "12:00" and draft.tasks[2].minutes == 45
    assert draft.tasks[0].at == "" and draft.tasks[0].minutes == 30
    result = place(DAY, draft, [], NOW)
    assert not result.unscheduled and result.suggestions[-1].start.hour == 21


def test_overbooked_around_is_a_preference() -> None:
    draft = Draft(tasks=[task("Walk", 30, at="14:00")])
    ground(draft, "Walk for 30 minutes around 2pm")
    start = NOW.replace(hour=14, minute=0, second=0)
    result = place(DAY, draft, [(start, start + timedelta(hours=1))], NOW)
    assert result.suggestions[0].end == start


def test_permutations_rescue_a_valid_plan() -> None:
    # Two gaps of 60 and 30 minutes. Greedy places the short meeting in the
    # first gap, which is also the only slot for the longer meeting.
    start = NOW.replace(hour=10, minute=0, second=0)
    draft = Draft(tasks=[task("Call", 30), task("Review", 60)])
    result = place(
        DAY,
        draft,
        [(start + timedelta(hours=1), start + timedelta(hours=2))],
        NOW,
        start_min=600,
        end_min=750,
    )
    assert [item.title for item in result.suggestions] == ["Review", "Call"]
    assert not result.unscheduled


def test_split_only_when_permitted() -> None:
    start = NOW.replace(hour=10, minute=30, second=0)
    busy = [(start, start + timedelta(minutes=30))]
    for words, expected in [
        ("Study for 60 minutes", 2),
        ("Study for 60 uninterrupted minutes", 0),
        ("Meet for 60 minutes", 0),
    ]:
        draft = ground(Draft(tasks=[task("Task", 60)]), words)
        result = place(DAY, draft, busy, NOW, start_min=600, end_min=690)
        assert len(result.suggestions) == expected
        if expected:
            assert sum((s.end - s.start).total_seconds() for s in result.suggestions) == 3600


def test_whole_day_uses_supplied_bounds() -> None:
    draft = Draft(tasks=[task(str(i), 60) for i in range(14)])
    result = place(DAY + timedelta(days=1), draft, [], NOW, start_min=420, end_min=1380)
    assert len(result.suggestions) == 14 and result.suggestions[0].start.hour == 7
    assert result.suggestions[-1].end.hour == 21
    with pytest.raises(ValidationError):
        DayRequest(date=DAY, goals="Write", start_min=1000, end_min=1000)


def test_between_and_deadline_are_not_exact() -> None:
    draft = Draft(tasks=[task("Walk", 30, at="10:00"), task("Read", 30, at="11:30")])
    ground(draft, "Walk for 30 minutes between 10 and 11 am. Read for 30 minutes by 11:30 am.")
    assert (draft.tasks[0].after, draft.tasks[0].before) == ("10:00", "11:00")
    assert draft.tasks[1].before == "11:30" and not any(t.at for t in draft.tasks)


def test_evening_ranges_keep_original_start_and_length() -> None:
    for text in ("Work 9-9:45 PM", "Work from 9 to 9:45 PM", "Work from 21:00 to 21:45"):
        draft = ground(Draft(tasks=[task("Work", 60)]), text)
        assert (draft.tasks[0].at, draft.tasks[0].minutes) == ("21:00", 45)
