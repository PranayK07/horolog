"""Parse calendar quantities in local time. The model supplies only the activity name."""

from __future__ import annotations

import calendar
import re
from bisect import bisect_left
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta

from fastapi import HTTPException
from pydantic import BaseModel, Field

from horolog import day_ai, llm
from horolog.day_language import Bounds, parse_bounds
from horolog.settings import settings

_DAY = re.compile(
    r"\b(mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|"
    r"sat(?:urday)?|sun(?:day)?)(s?)\b",
    re.I,
)
_DAYS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")
_NUM = (
    "zero",
    "one",
    "two",
    "three",
    "four",
    "five",
    "six",
    "seven",
    "eight",
    "nine",
    "ten",
    "eleven",
    "twelve",
)
_SPAN = re.compile(
    r"\b(?:for\s+)?(?:over\s+)?(?:the\s+)?(?:next\s+)?"
    r"(\d{1,4}|an?|"
    + "|".join(_NUM)
    + r")\s*[- ]?(months?|mos?|weeks?|wks?|times?|occurrences?|years?)\b",
    re.I,
)
_REPEAT = re.compile(r"\b(weekly|each|every|repeated|repeating|repeat|recurring|recur)\b", re.I)
_DIFFERENT = re.compile(
    r"\b(daily|nightly|monthly|biweekly|fortnightly|every other|weekdays|weekends|"
    r"(?:every|each) (?:morning|night|day|evening|month))\b",
    re.I,
)


@dataclass(frozen=True)
class Pattern:
    weekday: int
    span: int
    months: bool
    bounds: Bounds


def weekday(text: str) -> int | None:
    days = {_DAYS.index(m[1][:3].lower()) for m in _DAY.finditer(text)}
    if len(days) > 1:
        raise HTTPException(422, "Plan one weekday per request so each date can be checked.")
    return next(iter(days), None)


def has_bounded_repeat(text: str) -> bool:
    return bool(_SPAN.search(text) and (_REPEAT.search(text) or _DIFFERENT.search(text)))


def names_calendar_day(text: str) -> bool:
    return bool(_DAY.search(text) or re.search(r"\b(?:today|tomorrow)\b", text, re.I))


def parse(text: str) -> Pattern | None:
    day = weekday(text)
    span = _SPAN.search(text)
    repeated = bool(_REPEAT.search(text) or any(m[2] for m in _DAY.finditer(text)))
    if _DIFFERENT.search(text):
        raise HTTPException(
            422,
            "For a weekly series, give one weekday and a number of weeks or months.",
        )
    if day is None:
        if repeated and (
            span or re.search(r"\b(?:weekly|repeat\w*|every week|recurring)\b", text, re.I)
        ):
            raise HTTPException(
                422, "Include the weekday, for example every Sunday at 9 PM for 6 months."
            )
        return None
    if not repeated and not span:
        return None
    if not span or re.search(r"\b(?:every|each)\s+\d+\s+weeks?\b", text, re.I):
        raise HTTPException(
            422, "Include the weekly series length, for example every Sunday at 9 PM for 6 months."
        )
    count = span[1].lower()
    n = int(count) if count.isdigit() else 1 if count in ("a", "an") else _NUM.index(count)
    unit = span[2].lower()
    if unit.startswith("year"):
        n *= 12
    months = unit.startswith(("mo", "year"))
    if not (1 <= n <= 12 if months else 2 <= n <= 53):
        raise HTTPException(422, "Choose 1 to 12 calendar months or 2 to 53 weekly occurrences.")
    if re.search(
        r"\b(until|through|starting|beginning)\s+(?:on\s+)?(?:[A-Za-z]{3,9} \d|\d{1,4}[/-])",
        text,
        re.I,
    ):
        raise HTTPException(
            422, "Use the Day field for the start date and give a number of months or weeks."
        )
    without_span = text[: span.start()] + " " + text[span.end() :]
    if len(
        re.findall(r"\b(?:[012]?\d)(?::[0-5]\d)?\s*[ap]\.?m\b", without_span, re.I)
    ) > 1 and not re.search(
        r"\b(?:between|from|before|by)\b|[-\u2013\u2014]|\bto\b", without_span, re.I
    ):
        raise HTTPException(
            422, "Enter one weekly start time and a duration, such as 9 PM for 45 minutes."
        )
    duration = re.sub(
        r"\b(an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+(hours?|minutes?)\b",
        lambda m: f"{1 if m[1].lower() in ('a', 'an') else _NUM.index(m[1].lower())} {m[2]}",
        without_span,
        flags=re.I,
    )
    bounds = parse_bounds(duration)
    if re.search(r"\b(?:at|after|before|around)\s+\d", duration, re.I) and all(
        x is None for x in (bounds.at, bounds.after, bounds.before, bounds.preferred)
    ):
        raise HTTPException(422, "Please include a valid time, for example at 9 PM.")
    return Pattern(day, n, months, bounds)


def first_on_or_after(day: date, target: int) -> date:
    return day + timedelta(days=(target - day.weekday()) % 7)


def add_months(day: date, months: int) -> date:
    year, month = divmod(day.month - 1 + months, 12)
    year += day.year
    return date(year, month + 1, min(day.day, calendar.monthrange(year, month + 1)[1]))


class Name(BaseModel):
    title: str = Field(min_length=1, max_length=160)


async def name_activity(text: str) -> str:
    try:
        named = await llm.extract(
            Name,
            "Return only a short calendar title for this one recurring activity. Leave out "
            "the schedule, recurrence, dates, and duration. Preserve the user's wording. "
            "If no activity is named, use 'Weekly task'.",
            text,
        )
        return named.title.strip() or "Weekly task"
    except llm.ExtractionFailed as exc:
        raise HTTPException(422, "Name one activity for this series and try again.") from exc
    except llm.ProviderError as exc:
        raise HTTPException(
            503, str(exc) if settings().llm_provider == "ollama" else "Check model availability."
        ) from exc


class Conflicts:
    """Search the union of occupied intervals for each proposed occurrence."""

    def __init__(self, occupied: Iterable[tuple[datetime, datetime]]):
        starts: list[datetime] = []
        ends: list[datetime] = []
        for a, b in sorted((x.astimezone(UTC), y.astimezone(UTC)) for x, y in occupied):
            if ends and a <= ends[-1]:
                ends[-1] = max(b, ends[-1])
            else:
                starts.append(a)
                ends.append(b)
        self.starts = starts
        self.ends = ends

    def overlaps(self, a: datetime, b: datetime) -> bool:
        i = bisect_left(self.starts, b.astimezone(UTC))
        return bool(i and self.ends[i - 1] > a.astimezone(UTC))


def preview(
    pattern: Pattern,
    title: str,
    request: day_ai.DayRequest,
    occupied: Iterable[tuple[datetime, datetime]],
    now: datetime,
) -> day_ai.Preview:
    cfg = settings()
    now = now.astimezone(cfg.zone)
    anchor = request.date
    first = first_on_or_after(anchor, pattern.weekday)
    rule = pattern.bounds
    duration = rule.minutes or 60
    if rule.at is not None:
        lo = hi = rule.at
        if lo < (request.start_min or 0) or lo + duration > (request.end_min or 2880):
            raise HTTPException(422, "The exact time is outside your selected hours.")
        if (rule.after is not None and lo < rule.after) or (
            rule.before is not None and lo + duration > rule.before
        ):
            raise HTTPException(
                422, "The weekly start and duration do not fit your requested times."
            )
    else:
        lo = request.start_min if request.start_min is not None else cfg.planner_start_min
        end = request.end_min if request.end_min is not None else cfg.planner_end_min
        lo = max(lo, rule.after or 0)
        hi = min(end, rule.before if rule.before is not None else 1440) - duration
    if hi < lo:
        raise HTTPException(
            422, "The duration exceeds the requested window. Widen the hours or shorten the task."
        )
    if (
        first == now.date()
        and datetime.combine(first, time.min, tzinfo=cfg.zone) + timedelta(minutes=hi) < now
    ):
        first += timedelta(days=7)
    if not 0 <= (anchor - now.date()).days < cfg.calendar_days:
        raise HTTPException(422, "Select a start date inside the calendar window.")
    count = pattern.span
    if pattern.months:
        exclusive = add_months(anchor, pattern.span)
        count = ((exclusive - first).days + 6) // 7
    last = first + timedelta(weeks=count - 1)
    if not 2 <= count <= 53 or last >= now.date() + timedelta(days=cfg.calendar_days):
        raise HTTPException(422, "Choose a series that finishes within the calendar window.")
    busy = Conflicts(occupied)
    days = [
        datetime.combine(first + timedelta(weeks=i), time.min, tzinfo=cfg.zone)
        for i in range(count)
    ]
    delta = timedelta(minutes=duration)
    pref = rule.preferred if rule.preferred is not None else lo
    best: tuple[int, list[str]] | None = None
    for minute in sorted(range(lo, hi + 1), key=lambda m: abs(m - pref)):
        starts = [d + timedelta(minutes=minute) for d in days]
        if starts[0] < now:
            continue
        if any(
            at.utcoffset() != at.replace(fold=1).utcoffset()
            or (at + delta).utcoffset() != (at + delta).replace(fold=1).utcoffset()
            or (at + delta).utcoffset() != at.utcoffset()
            for at in starts
        ):
            continue
        conflicts = [s.date().isoformat() for s in starts if busy.overlaps(s, s + delta)]
        if best is None or len(conflicts) < len(best[1]):
            best = minute, conflicts
        if not conflicts:
            break
    if best is None:
        raise HTTPException(422, "Choose a time that exists in every week across the clock change.")
    minute, conflicts = best
    start = days[0] + timedelta(minutes=minute)
    reason = f"Every {first:%A} for {duration} minutes."
    if not rule.minutes:
        reason += " Assumed 1 hour because no duration was given."
    suggestion = day_ai.Suggestion(
        title=title,
        start=start,
        end=start + delta,
        reason=reason,
        last_start=days[-1] + timedelta(minutes=minute),
        conflicts=conflicts,
        repeat={"count": count, "timezone": cfg.timezone},
    )
    return day_ai.Preview(
        date=first,
        model=cfg.llm_model,
        timezone=cfg.timezone,
        suggestions=[suggestion],
        unscheduled=[],
    )


def resolve_day(request: day_ai.DayRequest, today: date) -> day_ai.DayRequest:
    """An explicit scheduling weekday overrides the default day, unlike a due date."""
    text = request.goals
    anchor = request.date
    target = weekday(text)
    if re.search(r"\btomorrow\b", text, re.I):
        anchor = today + timedelta(days=1)
    elif re.search(r"\btoday\b", text, re.I):
        anchor = today
    match = _DAY.search(text)
    if (
        target is not None
        and match
        and not re.search(r"\b(?:by|before|due)\s*$", text[: match.start()], re.I)
    ):
        day = first_on_or_after(anchor, target)
        if day == today and re.search(r"\bnext\s*$", text[: match.start()], re.I):
            day += timedelta(days=7)
        anchor = day
    return request.model_copy(update={"date": anchor})
