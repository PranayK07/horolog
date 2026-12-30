"""Exercise both directions without contacting Google or the deployed database."""

from __future__ import annotations

import json
from collections.abc import AsyncIterator
from typing import Any

import httpx
import pytest
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine

from horolog.db import Base, FixedEventRow
from horolog.fixed_sync import reconcile
from horolog.integrations.google_calendar import GoogleCalendarWriter
from horolog.providers import SyncError

ID = "bf" * 16
CALENDAR = "test@group.calendar.google.com"


class Google:
    def __init__(self) -> None:
        self.events: dict[str, dict[str, Any]] = {}
        self.calls: list[str] = []
        self.reject = False

    def handle(self, req: httpx.Request) -> httpx.Response:
        self.calls.append(req.method)
        assert req.headers["Authorization"] == "Bearer example"
        url = f"/calendar/v3/calendars/{CALENDAR}/events"
        if req.method == "POST":
            assert req.url.path == url
            body = json.loads(req.content)
            key = body["id"]
            if key in self.events:
                return httpx.Response(409)
            self.events[key] = {**body, "etag": '"first"'}
            return httpx.Response(200, json=self.events[key])
        key = req.url.path.rsplit("/", 1)[1]
        assert req.url.path == f"{url}/{key}"
        if key not in self.events:
            return httpx.Response(404)
        event = self.events[key]
        if req.method == "GET":
            if req.headers.get("If-None-Match") == event["etag"]:
                return httpx.Response(304)
            return httpx.Response(200, json=event)
        assert req.headers["If-Match"] == event["etag"]
        if self.reject:
            return httpx.Response(412)
        if req.method == "DELETE":
            del self.events[key]
            return httpx.Response(204)
        assert req.method == "PATCH"
        event.update(json.loads(req.content), etag='"second"')
        return httpx.Response(200, json=event)

    async def sync(self, db: AsyncSession, calendar: str = CALENDAR) -> tuple[int, int, int]:
        async with httpx.AsyncClient(transport=httpx.MockTransport(self.handle)) as client:
            return await reconcile(db, client, GoogleCalendarWriter("example"), calendar)


@pytest.fixture
async def db() -> AsyncIterator[AsyncSession]:
    engine = create_async_engine("sqlite+aiosqlite://")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    async with AsyncSession(engine, expire_on_commit=False) as session:
        session.add(
            FixedEventRow(
                id=ID,
                state="new",
                payload={
                    "title": "Work on Horolog",
                    "description": "Before class",
                    "start": "2026-12-30T13:00:00-05:00",
                    "end": "2026-12-30T14:00:00-05:00",
                    "category": "Focus",
                    "color": "p3",
                    "tags": ["Locked"],
                },
            )
        )
        await session.commit()
        yield session
    await engine.dispose()


async def test_insert_repeat_update_remove(db: AsyncSession) -> None:
    google = Google()
    assert await google.sync(db) == (1, 0, 0)
    event = google.events["h" + ID]
    assert event["summary"] == "Work on Horolog"
    assert event["start"]["dateTime"] == "2026-12-30T13:00:00-05:00"
    assert event["extendedProperties"]["private"]["horologFixedId"] == ID
    assert await google.sync(db) == (0, 0, 0)
    assert google.calls == ["POST", "GET"]
    row = await db.get_one(FixedEventRow, ID)
    row.state, row.payload = "dirty", {**row.payload, "title": "Updated"}
    assert await google.sync(db) == (0, 1, 0)
    assert event["summary"] == "Updated"
    row.state = "deleted"
    assert await google.sync(db) == (0, 0, 1)
    assert not google.events
    assert await db.get(FixedEventRow, ID) is None


@pytest.mark.parametrize("cancel", [True, False])
async def test_google_edit_and_delete(db: AsyncSession, cancel: bool) -> None:
    google = Google()
    await google.sync(db)
    event = google.events["h" + ID]
    event.update(
        summary="Updated in Google",
        etag='"third"',
        start={"dateTime": "2026-12-30T12:30:00-05:00"},
    )
    assert await google.sync(db) == (0, 1, 0)
    row = await db.get_one(FixedEventRow, ID)
    assert row.payload["title"] == "Updated in Google"
    assert row.payload["start"] == "2026-12-30T12:30:00-05:00"
    assert row.payload["tags"] == ["Locked"]
    if cancel:
        google.events["h" + ID] = {"id": "h" + ID, "status": "cancelled", "etag": '"4"'}
    else:
        google.events.clear()
    assert await google.sync(db) == (0, 0, 1)
    assert await db.get(FixedEventRow, ID) is None
    assert google.calls == ["POST", "GET", "GET"]


async def test_lost_response_and_foreign_collision(db: AsyncSession) -> None:
    google = Google()
    await google.sync(db)
    row = await db.get_one(FixedEventRow, ID)
    row.state, row.calendar_id, row.etag = "new", None, None
    await db.commit()
    assert await google.sync(db) == (0, 0, 0)
    assert row.state == "synced"
    assert len(google.events) == 1
    row.state, row.calendar_id, row.etag = "new", None, None
    del google.events["h" + ID]["extendedProperties"]
    with pytest.raises(SyncError, match="ownership"):
        await google.sync(db)
    assert row.state == "new"
    assert google.calls == ["POST", "POST", "GET", "POST", "GET"]


@pytest.mark.parametrize("state", ["dirty", "deleted"])
@pytest.mark.parametrize("race", [True, False])
async def test_remote_conflict(db: AsyncSession, state: str, race: bool) -> None:
    google = Google()
    await google.sync(db)
    row = await db.get_one(FixedEventRow, ID)
    row.state, row.payload = state, {**row.payload, "title": "Local title"}
    google.reject = race
    if not race:
        google.events["h" + ID].update(summary="Remote title", etag='"change"')
    with pytest.raises(SyncError, match="changed"):
        await google.sync(db)
    assert row.state == state
    assert google.events["h" + ID]["summary"] != "Local title"
    assert len(google.calls) == (3 if race else 2)


async def test_scope_and_account_change(db: AsyncSession) -> None:
    google = Google()
    with pytest.raises(SyncError, match="dedicated"):
        await google.sync(db, "primary")
    await google.sync(db)
    with pytest.raises(SyncError, match="different"):
        await google.sync(db, "other-account")
    assert google.calls == ["POST"]
