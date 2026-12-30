"""User-created calendar commitments. Wall times survive the planner's midnight rollover."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any, Literal
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from horolog.db import FixedEventRow
from horolog.domain.events import BusyInterval
from horolog.domain.time import SLOT_MINUTES, SLOTS_PER_DAY, to_slot
from horolog.settings import settings


class WeeklyRepeat(BaseModel):
    """Repeat on the first event's local weekday, including that first event."""

    model_config = ConfigDict(extra="forbid")
    count: int = Field(ge=2, le=53, strict=True)
    timezone: str = Field(min_length=1, max_length=128)

    @field_validator("timezone")
    @classmethod
    def configured_timezone(cls, value: str) -> str:
        if value != settings().timezone:
            raise ValueError(f"Use your Horolog time zone ({settings().timezone}).")
        return value


class FixedIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=8192)
    start: AwareDatetime
    end: AwareDatetime
    category: Literal["Task", "Habit", "Focus", "Meeting", "Buffer"] = "Focus"
    color: Literal["p1", "p2", "p3", "p4"] = "p3"
    repeat: WeeklyRepeat | None = None
    tags: list[str] = Field(default_factory=list, max_length=40)

    @field_validator("title")
    @classmethod
    def strip_title(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Enter a title.")
        return value.strip()


def occurrences(payload: dict[str, Any]) -> list[dict[str, Any]]:
    """Expand a master on the *local calendar*, applying private Google exceptions.

    The database stores one series and exception overrides by original week index.
    No solver origin, UTC offset, or rolling horizon defines its recurrence.
    """
    repeat = payload.get("repeat")
    if not repeat:
        return [payload]
    zone = ZoneInfo(repeat["timezone"])
    start = datetime.fromisoformat(payload["start"]).astimezone(zone)
    end = datetime.fromisoformat(payload["end"]).astimezone(zone)
    template = payload.copy()
    overrides = template.pop("_overrides", {})
    result: list[dict[str, Any]] = []
    for i in range(repeat["count"]):
        change = overrides.get(str(i), {})
        if change is None:
            continue  # Single occurrence cancelled in Google.
        delta = timedelta(weeks=i)
        a, b = start + delta, end + delta
        result.append({**template, "start": a.isoformat(), "end": b.isoformat(), **change})
    return result


def validated(body: FixedIn, base: datetime, days: int) -> dict[str, Any]:
    if body.end.astimezone(UTC) <= body.start.astimezone(UTC):
        raise HTTPException(422, "End time must be after start time.")
    if body.start < base or body.start >= base + timedelta(days=days):
        raise HTTPException(422, f"Choose a start within the {days}-day planning window.")
    payload = body.model_dump(mode="json", exclude_none=True)
    if body.repeat:
        zone = ZoneInfo(body.repeat.timezone)
        start, end = body.start.astimezone(zone), body.end.astimezone(zone)
        duration = end - start
        if not timedelta(0) < duration < timedelta(weeks=1):
            raise HTTPException(422, "A weekly event must end before its next occurrence.")
        # A fold or gap cannot reliably map to one wall time on both calendars.
        for i in range(body.repeat.count):
            delta = timedelta(weeks=i)
            a, b = start + delta, end + delta
            if any(t.utcoffset() != t.replace(fold=1).utcoffset() for t in (a, b)) or (
                b.astimezone(UTC) - a.astimezone(UTC) != duration
            ):
                raise HTTPException(422, f"Choose a time clear of the clock change on {a.date()}.")
        payload.update(start=start.isoformat(), end=end.isoformat())
    return payload


async def create(db: AsyncSession, body: FixedIn, base: datetime, days: int) -> FixedEventRow:
    payload = validated(body, base, days)
    existing = await db.scalars(select(FixedEventRow).where(FixedEventRow.state != "deleted"))
    for row in existing:
        p = row.payload
        if (
            p["title"] == body.title
            and datetime.fromisoformat(p["start"]) == body.start
            and datetime.fromisoformat(p["end"]) == body.end
        ):
            raise HTTPException(409, "An event with this title and time already exists.")
    event = FixedEventRow(id=uuid.uuid4().hex, payload=payload, state="new")
    db.add(event)
    return event


async def visible(db: AsyncSession, base: datetime, days: int) -> dict[str, FixedEventRow]:
    rows = await db.scalars(select(FixedEventRow).where(FixedEventRow.state != "deleted"))
    limit = base + timedelta(days=days)
    output = {}
    for row in rows:
        for i, item in enumerate(occurrences(row.payload)):
            if datetime.fromisoformat(item["end"]) <= base:
                continue
            if datetime.fromisoformat(item["start"]) >= limit:
                continue
            key = "fixed:" + row.id
            if row.payload.get("repeat"):
                # Transient view only. Keep the master out of the identity map's
                # dirty set and never save fragments back as separate events.
                output[f"{key}:{i}"] = FixedEventRow(id=row.id, payload=item, state=row.state)
            else:
                output[key] = row
    return output


def occupied(key: str, row: FixedEventRow, base: datetime, days: int) -> BusyInterval:
    # Only the solver rounds outwards to a grid. UI and Google get exact instants.
    start = datetime.fromisoformat(row.payload["start"]).astimezone(base.tzinfo)
    end = datetime.fromisoformat(row.payload["end"]).astimezone(base.tzinfo)
    lo = max(0, to_slot(start, base))
    hi = to_slot(end + timedelta(minutes=SLOT_MINUTES, microseconds=-1), base)
    return BusyInterval(
        source_id=key,
        label=row.payload["title"],
        start_slot=lo,
        end_slot=min(days * SLOTS_PER_DAY, max(lo + 1, hi)),
    )
