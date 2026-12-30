"""Weekly calendar commitments, independent from short-horizon task planning."""

import asyncio
import json
from datetime import datetime, timedelta
from typing import Any
from unittest.mock import AsyncMock

import httpx
import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from horolog import fixed, fixed_sync
from horolog.db import FixedEventRow
from horolog.integrations.google_calendar import GoogleCalendarWriter
from horolog.providers import SyncError
from horolog.settings import Settings

ZONE = "America/New_York"
MASTER = "b1" * 16


@pytest.fixture(autouse=True)
def config(monkeypatch: pytest.MonkeyPatch) -> datetime:
    settings = Settings(timezone=ZONE)
    monkeypatch.setattr(fixed, "settings", lambda: settings)
    return datetime(2026, 12, 30, tzinfo=settings.zone)


def series(base: datetime, **fields: Any) -> dict[str, Any]:
    payload = {
        "title": "Study",
        "start": "2027-01-03T21:00:00-05:00",
        "end": "2027-01-03T22:00:00-05:00",
        "repeat": {"count": 26, "timezone": ZONE},
        **fields,
    }
    return fixed.validated(fixed.FixedIn.model_validate(payload), base, 28)


def test_sunday_nights_through_daylight_saving(config: datetime) -> None:
    payload = series(config)
    events = fixed.occurrences(payload)
    assert len(events) == 26
    assert events[-1]["start"] == "2027-06-27T21:00:00-04:00"
    for event in events:
        start = datetime.fromisoformat(event["start"])
        assert start.weekday() == 6 and (start.hour, start.minute) == (21, 0)
        assert datetime.fromisoformat(event["end"]) - start == timedelta(hours=1)

    row = FixedEventRow(id=MASTER, payload=payload, state="new")
    db = AsyncMock()
    db.scalars.return_value = [row]
    visible = asyncio.run(fixed.visible(db, config, 365))
    assert len(visible) == 26
    assert all(item.id == MASTER for item in visible.values())
    first = fixed.occupied(f"fixed:{MASTER}:0", row, config, 28)
    assert first.start_slot == 4 * 96 + 21 * 4
    assert len(asyncio.run(fixed.visible(db, config + timedelta(days=5), 365))) == 25
    assert row.payload == payload


@pytest.mark.parametrize(
    "repeat",
    [
        {"count": 0, "timezone": ZONE},
        {"count": 54, "timezone": ZONE},
        {"count": 26, "timezone": "America/Chicago"},
    ],
)
def test_limits(config: datetime, repeat: dict[str, Any]) -> None:
    with pytest.raises(ValidationError):
        series(config, repeat=repeat)


def test_gap_is_explicit(config: datetime) -> None:
    with pytest.raises(HTTPException, match="clock change"):
        series(config, start="2027-01-03T02:30:00-05:00", end="2027-01-03T03:30:00-05:00")


def test_google_series_round_trip(config: datetime) -> None:
    row = FixedEventRow(id=MASTER, payload=series(config), state="new")
    remote: dict[str, Any] = {}
    db = AsyncMock()
    instances: list[dict[str, Any]] = []
    calls: list[str] = []

    def google(req: httpx.Request) -> httpx.Response:
        calls.append(req.method)
        assert req.headers["Authorization"] == "Bearer fake"
        if req.method == "POST":
            remote.update(json.loads(req.content), etag='"first"')
            return httpx.Response(200, json=remote)
        if req.url.path.endswith("/instances"):
            assert req.method == "GET" and req.url.params["timeZone"] == ZONE
            if "pageToken" in req.url.params:
                return httpx.Response(200, json={"items": instances[10:]})
            return httpx.Response(200, json={"items": instances[:10], "nextPageToken": "next"})
        if req.method == "DELETE":
            assert req.headers["If-Match"] == remote["etag"]
            return httpx.Response(204)
        assert req.method == "GET"
        return httpx.Response(200, json=remote)

    async def sync() -> tuple[int, int, int]:
        async with httpx.AsyncClient(transport=httpx.MockTransport(google)) as client:
            return await fixed_sync._one(db, client, GoogleCalendarWriter("fake"), "secondary", row)

    assert asyncio.run(sync()) == (1, 0, 0)
    assert remote["recurrence"] == ["RRULE:FREQ=WEEKLY;COUNT=26"]
    assert remote["start"]["timeZone"] == remote["end"]["timeZone"] == ZONE
    remote["recurrence"] = ["RRULE:FREQ=WEEKLY;BYDAY=SU;COUNT=26"]
    for event in fixed.occurrences(row.payload):
        instances.append(
            {
                "summary": event["title"],
                "status": "confirmed",
                "recurringEventId": remote["id"],
                "originalStartTime": {"dateTime": event["start"]},
                "start": {"dateTime": event["start"]},
                "end": {"dateTime": event["end"]},
            }
        )
    assert asyncio.run(sync()) == (0, 0, 0)
    assert calls.count("POST") == 1
    instances[7]["status"] = "cancelled"
    instances[-1]["summary"] = "Special session"
    instances[-1]["start"] = {"dateTime": "2027-06-27T21:30:00-04:00"}
    assert asyncio.run(sync()) == (0, 1, 0)
    updated = fixed.occurrences(row.payload)
    assert len(updated) == 25 and updated[-1]["title"] == "Special session"
    assert updated[-1]["start"] == "2027-06-27T21:30:00-04:00"
    assert "_overrides" not in updated[-1]
    assert asyncio.run(sync()) == (0, 0, 0)
    removed = instances.pop()
    with pytest.raises(SyncError, match="incomplete"):
        asyncio.run(sync())
    assert updated == fixed.occurrences(row.payload)
    instances.append(removed)
    row.state = "deleted"
    assert asyncio.run(sync()) == (0, 0, 1)
    db.delete.assert_awaited_once_with(row)
