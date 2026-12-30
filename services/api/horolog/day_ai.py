"""Preview one day. The model only sees the user's goals, never calendar data."""

from __future__ import annotations

import re
from collections.abc import Iterable
from datetime import UTC, datetime, time, timedelta
from datetime import date as Date
from typing import Any

import httpx
from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, PrivateAttr, field_validator, model_validator

from horolog import llm
from horolog.day_language import parse_bounds, source_clause
from horolog.settings import settings

SYSTEM = """Break down a single day into 1 to 14 distinct tasks, in priority order.
Each task has a source (quote its exact clause from the user's input including times),
a short actionable title, integer duration in minutes, and a brief reason for priority.
Preserve stated durations. Estimate a realistic duration only if missing.
Use 24-hour HH:MM for explicit time constraints. at = exact start ONLY if asked for
an exact time. after = earliest start (including "no earlier than"). before = latest
end ("by", "before"). For "after 12:30 PM", use at "", after "12:30", before "".
Use "" for all unspecified times. Never assign a time to a flexible task.
The calendar is checked separately. Do not make claims about availability or add
unrequested work. Do not omit tasks that might conflict."""


class DayRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    date: Date
    goals: str = Field(min_length=1, max_length=2000)
    start_min: int | None = Field(default=None, ge=0, lt=1440)
    end_min: int | None = Field(default=None, gt=0, le=1440)

    @model_validator(mode="after")
    def ordered(self) -> DayRequest:
        if (
            self.start_min is not None
            and self.end_min is not None
            and self.start_min >= self.end_min
        ):
            raise ValueError("Choose an end time later than the start time.")
        return self


class Task(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    source: str = Field(default="", max_length=2000)
    title: str = Field(min_length=1, max_length=200)
    _preferred: int | None = PrivateAttr(default=None)
    _split: bool = PrivateAttr(default=False)
    minutes: int = Field(gt=0, le=1440)
    at: str
    after: str
    before: str
    reason: str = Field(min_length=1, max_length=300)

    @field_validator("at", "after", "before")
    @classmethod
    def clock(cls, value: str) -> str:
        if not value or value == "24:00":
            return ""
        parsed = time.fromisoformat(value)
        if parsed.isoformat(timespec="minutes") != value:
            raise ValueError("Use 24-hour HH:MM or an empty string.")
        return value


class Draft(BaseModel):
    tasks: list[Task] = Field(min_length=1, max_length=14)


class Suggestion(BaseModel):
    title: str
    start: datetime
    end: datetime
    reason: str
    repeat: dict[str, Any] | None = None
    last_start: datetime | None = None
    conflicts: list[str] = Field(default_factory=list)


class Preview(BaseModel):
    date: Date
    model: str
    timezone: str
    suggestions: list[Suggestion]
    unscheduled: list[str]


def _check_day(day: Date, now: datetime) -> None:
    cfg = settings()
    days = getattr(cfg, "calendar_days", cfg.horizon_days)
    if not 0 <= (day - now.date()).days < days:
        raise HTTPException(422, f"Choose a date within the {days}-day planning window.")


async def propose(body: DayRequest) -> Draft:
    cfg = settings()
    _check_day(body.date, datetime.now(cfg.zone))
    try:
        draft = await llm.extract(Draft, SYSTEM, f"Date: {body.date}\nGoals: {body.goals}")
        return ground(draft, body.goals)
    except llm.ExtractionFailed as exc:
        raise HTTPException(
            422, "Try fewer goals with a duration for each. No calendar changes were made."
        ) from exc
    except (httpx.HTTPError, RuntimeError) as exc:
        if cfg.llm_provider == "ollama" and isinstance(exc, llm.ProviderError):
            # Native Ollama errors carry safe, specific remedies such as restarting the launcher.
            raise HTTPException(503, str(exc)) from exc
        raise HTTPException(
            503,
            f"Could not run {cfg.llm_model}. Check that your model server is running "
            "and the model is installed, then retry.",
        ) from exc


def _minute(text: str) -> int:
    hour, minute = text.split(":")
    return int(hour) * 60 + int(minute)


def _clock(value: int | None) -> str:
    return "" if value is None else f"{value // 60:02d}:{value % 60:02d}"


def ground(draft: Draft, goals: str) -> Draft:
    """Do not let generated clock fields invent constraints absent from the prompt."""
    for index, task in enumerate(draft.tasks):
        source = source_clause(goals, task.source, task.title, index, len(draft.tasks))
        bounds = parse_bounds(source)
        task.at, task.after, task.before = map(_clock, (bounds.at, bounds.after, bounds.before))
        task._preferred = bounds.preferred
        if bounds.minutes is not None:
            task.minutes = bounds.minutes
        task._split = bool(
            not task.at
            and re.search(
                r"\b(split|break up|chunks?|study|studying|read|reading|work|review|coding|code)\b",
                source,
            )
            and not re.search(
                r"\b(no split|do not split|don't split|uninterrupted|one sitting|continuous)\b",
                source,
            )
        )
        if re.search(
            r"\b(no time|no room|no space|cannot fit|no available|no free|unavailable|conflict)\b",
            task.reason,
            re.I,
        ):
            task.reason = "Placed around existing commitments."
    return draft


def _free_minutes(midnight: datetime, occupied: Iterable[tuple[datetime, datetime]]) -> list[bool]:
    """Identify whole wall-clock minutes, excluding occupied minutes and DST gaps/folds."""
    busy = sorted(
        (a.astimezone(UTC), b.astimezone(UTC))
        for a, b in occupied
        if a < midnight + timedelta(days=1) and b > midnight
    )
    times = [midnight + timedelta(minutes=i) for i in range(1441)]
    utc = [t.astimezone(UTC) for t in times]
    valid = [t.utcoffset() == t.replace(fold=1).utcoffset() for t in times]
    free = []
    index = 0
    for i in range(1440):
        while index < len(busy) and busy[index][1] <= utc[i]:
            index += 1
        free.append(
            valid[i]
            and valid[i + 1]
            and utc[i + 1] - utc[i] == timedelta(minutes=1)
            and (index == len(busy) or utc[i + 1] <= busy[index][0])
        )
    return free


def _next_starts(free: list[bool], start: int, end: int, minutes: int) -> list[int]:
    """Table indexed by prior finish, returning the first available start or a sentinel."""
    table = [1441] * 1441
    run = 0
    upcoming = 1441
    for minute in reversed(range(end)):
        run = run + 1 if minute >= start and free[minute] else 0
        if run >= minutes:
            upcoming = minute
        table[minute] = upcoming
    return table


def _arrange(tasks: list[Task], options: list[list[int]]) -> dict[int, int]:
    """Find a feasible ordering, rather than committing permanently to a greedy first fit.

    Of all orders producing the same subset, its earliest possible end dominates every
    later end. Appending each remaining task at the earliest valid time is sufficient.
    Fourteen tasks bound the search at 16,384 states, no matter how full the calendar is.
    """
    n = len(tasks)
    size = 1 << n
    ends = [1441] * size
    ends[0] = 0
    previous = [-1] * size
    fixed = sum(1 << i for i, t in enumerate(tasks) if t.at)
    weight = [1 << (n - i - 1) for i in range(n)]
    winner, best = 0, (0, 0, 0)
    for mask, end in enumerate(ends):
        if end > 1440:
            continue
        score = (
            (mask & fixed).bit_count(),
            mask.bit_count(),
            sum(w for i, w in enumerate(weight) if mask & (1 << i)),
        )
        if score > best:
            winner, best = mask, score
        candidates = (size - 1) ^ mask
        while candidates:
            bit = candidates & -candidates
            candidates ^= bit
            i = bit.bit_length() - 1
            finish = options[i][end] + tasks[i].minutes
            if finish < ends[mask | bit]:
                ends[mask | bit] = finish
                previous[mask | bit] = i
    result = {}
    while winner:
        i = previous[winner]
        result[i] = ends[winner] - tasks[i].minutes
        winner ^= 1 << i
    return result


def _parts(free: list[bool], first: int, last: int, minutes: int) -> list[tuple[int, int]]:
    """Only split flexible work if a full block was unavailable and every part fits."""
    result = []
    cursor = first
    while cursor < last and minutes > 0:
        if not free[cursor]:
            cursor += 1
            continue
        start = cursor
        while cursor < last and free[cursor]:
            cursor += 1
        length = min(minutes, cursor - start)
        if 0 < minutes - length < 15:
            length = minutes - 15
        if length >= 15:
            result.append((start, length))
            minutes -= length
    return result if minutes == 0 else []


def place(
    day: Date,
    draft: Draft,
    occupied: Iterable[tuple[datetime, datetime]],
    now: datetime,
    *,
    start_min: int | None = None,
    end_min: int | None = None,
) -> Preview:
    cfg = settings()
    zone = cfg.zone
    now = now.astimezone(zone)
    _check_day(day, now)
    midnight = datetime.combine(day, time.min, tzinfo=zone)
    lower = (
        getattr(cfg, "planner_start_min", getattr(cfg, "ai_start_min", None))
        if start_min is None
        else start_min
    )
    upper = (
        getattr(cfg, "planner_end_min", getattr(cfg, "ai_end_min", None))
        if end_min is None
        else end_min
    )
    lower = cfg.workday_start_min if lower is None else lower
    upper = cfg.workday_end_min if upper is None else upper
    if lower >= upper:
        raise HTTPException(422, "Choose an end time later than the start time.")
    current = 0
    if day == now.date():
        current = now.hour * 60 + now.minute + int(bool(now.second or now.microsecond))
    free = _free_minutes(midnight, occupied)
    windows = []
    options = []
    tasks = draft.tasks
    for task in tasks:
        first, last = lower, upper
        if task.at:
            # An explicit appointment can be outside default hours, but never outside
            # a planning window specified by the user for this particular request.
            exact = _minute(task.at)
            first = max(exact, start_min or 0)
            last = min(end_min or 1440, exact + task.minutes)
        if task.after:
            first = max(first, _minute(task.after))
        if task.before:
            last = min(last, _minute(task.before))
        first = max(current, first)
        windows.append((first, last))
        options.append(_next_starts(free, first, last, task.minutes))

    chosen = _arrange(tasks, options)
    for i, start in chosen.items():
        free[start : start + tasks[i].minutes] = [False] * tasks[i].minutes
    for i in sorted(chosen):
        goal = tasks[i]._preferred
        if goal is None:
            continue
        start, n = chosen[i], tasks[i].minutes
        free[start : start + n] = [True] * n
        valid = _next_starts(free, *windows[i], n)
        closest = min((v for j, v in enumerate(valid) if j == v), key=lambda v: abs(v - goal))
        free[closest : closest + n] = [False] * n
        chosen[i] = closest

    suggestions: list[Suggestion] = []
    unscheduled: list[str] = []
    for i, task in enumerate(tasks):
        first, last = windows[i]
        if i in chosen:
            parts = [(chosen[i], task.minutes)]
        elif task._split:
            parts = _parts(free, first, last, task.minutes)
        else:
            parts = []
        if not parts:
            if task.at:
                why = f"requested start {task.at} is unavailable"
            elif first >= last:
                why = "no remaining time inside the requested hours"
            elif options[i][0] <= 1440:
                why = "competes with another task in this plan"
            else:
                why = (
                    f"needs {task.minutes} uninterrupted minutes"
                    f" from {_clock(first)} to {_clock(last)}"
                )
            unscheduled.append(f"{task.title} · {why}")
        for number, (minute, length) in enumerate(parts, 1):
            free[minute : minute + length] = [False] * length
            session_start = midnight + timedelta(minutes=minute)
            suffix = f" ({number}/{len(parts)})" if len(parts) > 1 else ""
            suggestions.append(
                Suggestion(
                    title=task.title[: 200 - len(suffix)] + suffix,
                    start=session_start,
                    end=session_start + timedelta(minutes=length),
                    reason=task.reason,
                )
            )
    return Preview(
        date=day,
        model=cfg.llm_model,
        timezone=cfg.timezone,
        suggestions=sorted(suggestions, key=lambda s: s.start),
        unscheduled=unscheduled,
    )
