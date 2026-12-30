"""Sync only Horolog's own, linked, timed events on the app-created calendar.

The caller serializes syncs. The private marker prevents unrelated events with a
colliding ID from being edited. Never infer ownership from a title or time.
"""

from __future__ import annotations

import re
from datetime import datetime
from typing import Any
from urllib.parse import quote
from zoneinfo import ZoneInfo

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from horolog.db import FixedEventRow
from horolog.fixed import occurrences
from horolog.integrations.google_calendar import GoogleCalendarWriter
from horolog.providers import SyncError

_ROOT = "https://www.googleapis.com/calendar/v3/calendars"
_MARKER = "horologFixedId"
_CONFLICT = (
    "The event changed in Google Calendar. Check both versions before retrying. "
    "No newer Google changes were overwritten."
)
_MALFORMED = "Google returned incomplete event details. Retry calendar sync."
type Counts = tuple[int, int, int]


def _check(response: httpx.Response) -> None:
    if response.is_success:
        return
    if response.status_code in (401, 403):
        raise SyncError("Reconnect Google and allow access to calendars created by Horolog.")
    if response.status_code in (409, 412):
        raise SyncError(_CONFLICT)
    if response.status_code == 429 or response.status_code >= 500:
        raise SyncError("Google Calendar is busy. Retry sync later.")
    raise SyncError(
        f"Google Calendar rejected the event ({response.status_code}). Check its details."
    )


def _owned(response: httpx.Response, row: FixedEventRow) -> dict[str, Any]:
    _check(response)
    event = response.json()
    if not isinstance(event, dict) or event.get("id") != "h" + row.id:
        raise SyncError(_MALFORMED)
    props = event.get("extendedProperties", {})
    private = props.get("private", {}) if isinstance(props, dict) else {}
    if not isinstance(private, dict) or private.get(_MARKER) != row.id:
        raise SyncError("Cannot verify ownership of the Google event. Check the Horolog calendar.")
    if not isinstance(event.get("etag"), str) or not event["etag"]:
        raise SyncError(_MALFORMED)
    if event.get("recurringEventId") or bool(event.get("recurrence")) != bool(
        row.payload.get("repeat")
    ):
        raise SyncError("The Google event changed between a single event and a series.")
    return event


def _timed(data: dict[str, Any]) -> tuple[datetime, datetime]:
    start, end = datetime.fromisoformat(data["start"]), datetime.fromisoformat(data["end"])
    if not start.tzinfo or not end.tzinfo or end <= start:
        raise SyncError("Use a timed event with a start, end and time zone.")
    return start, end


def _details(event: dict[str, Any]) -> dict[str, str]:
    data = {
        "title": event.get("summary") or "(Untitled)",
        "description": event.get("description") or "",
        "start": event.get("start", {}).get("dateTime"),
        "end": event.get("end", {}).get("dateTime"),
    }
    if not all(isinstance(value, str) for value in data.values()):
        raise SyncError("Check the event in Google Calendar. Only timed events can sync.")
    if len(data["title"]) > 200 or len(data["description"]) > 8192:
        raise SyncError("Shorten the event title or description in Google Calendar before syncing.")
    _timed(data)
    return data


def _same(a: dict[str, Any], b: dict[str, Any]) -> bool:
    return (
        a["title"] == b["title"]
        and (a.get("description") or "") == (b.get("description") or "")
        and _timed(a) == _timed(b)
    )


def _weekly(event: dict[str, Any], zone_name: str) -> dict[str, Any]:
    """Accept Google normalization of our bounded, single-weekday weekly RRULE."""
    rules = [r for r in event["recurrence"] if r.startswith("RRULE:")]
    if len(rules) != 1 or event["start"].get("timeZone") != zone_name:
        raise SyncError("Check the series time zone and weekly rule in Google Calendar.")
    fields = dict(part.split("=", 1) for part in rules[0][6:].split(";"))
    count = int(fields.get("COUNT", 0))
    if (
        fields.get("FREQ") != "WEEKLY"
        or fields.get("INTERVAL", "1") != "1"
        or not 2 <= count <= 53
        or set(fields) - {"FREQ", "COUNT", "BYDAY", "WKST", "INTERVAL"}
    ):
        raise SyncError("Only weekly Google series with 2 to 53 occurrences can sync.")
    details = _details(event)
    day = _timed(details)[0].astimezone(ZoneInfo(zone_name)).weekday()
    weekday = ("MO", "TU", "WE", "TH", "FR", "SA", "SU")[day]
    if fields.get("BYDAY", weekday) != weekday:
        raise SyncError("Check the weekly start day in Google Calendar.")
    return {**details, "repeat": {"timezone": zone_name, "count": count}}


async def _refresh_series(
    client: httpx.AsyncClient,
    headers: dict[str, str],
    url: str,
    row: FixedEventRow,
    master: dict[str, Any],
) -> Counts:
    """Individual changes can leave the master's ETag untouched.

    Keep only exceptions, keyed to the original start. Never modify the master
    or individual occurrences on Google when pulling this read-only snapshot.
    """
    local = row.payload
    zone_name = local["repeat"]["timezone"]
    payload = local.copy()
    payload.pop("_overrides", None)
    payload.update(_weekly(master, zone_name))
    expected = {
        datetime.fromisoformat(item["start"]): (str(i), item)
        for i, item in enumerate(occurrences(payload))
    }
    overrides: dict[str, Any] = {}
    params = {
        "timeZone": zone_name,
        "showDeleted": "true",
        "maxResults": "250",
        "fields": (
            "nextPageToken,items(recurringEventId,originalStartTime,status,"
            "summary,description,start,end)"
        ),
    }
    for _ in range(5):
        response = await client.get(url + "/instances", headers=headers, params=params)
        _check(response)
        page = response.json()
        for instance in page["items"]:
            if instance.get("recurringEventId") != "h" + row.id:
                raise SyncError(_MALFORMED)
            original = datetime.fromisoformat(instance["originalStartTime"]["dateTime"])
            matched = expected.pop(original, None)
            if not matched:
                raise SyncError("The Google series changed. Retry calendar sync.")
            index, scheduled = matched
            if instance["status"] == "cancelled":
                overrides[index] = None
            else:
                details = _details(instance)
                if not _same(scheduled, details):
                    overrides[index] = details
        if not page.get("nextPageToken"):
            break
        params["pageToken"] = page["nextPageToken"]
    else:
        raise SyncError("The weekly calendar response was truncated. Retry sync.")
    # EXDATE can suppress an occurrence without returning a cancellation tombstone.
    if expected and not any(r.startswith("EXDATE") for r in master["recurrence"]):
        raise SyncError("The Google series is incomplete. Retry sync after it has expanded.")
    for index, _ in expected.values():
        overrides[index] = None
    if overrides:
        payload["_overrides"] = overrides
    row.etag = master["etag"]
    if payload == local:
        return (0, 0, 0)
    row.payload = payload
    return (0, 1, 0)


async def _one(
    db: AsyncSession,
    client: httpx.AsyncClient,
    writer: GoogleCalendarWriter,
    calendar_id: str,
    row: FixedEventRow,
) -> Counts:
    if row.calendar_id and row.calendar_id != calendar_id:
        raise SyncError("This event belongs to a different Google calendar. Check the account.")
    if not re.fullmatch("[a-f0-9]{32}", row.id):
        raise SyncError("Invalid local event ID. Check the event in Horolog.")

    collection = f"{_ROOT}/{quote(calendar_id, safe='')}/events"
    eid = "h" + row.id
    url = f"{collection}/{eid}"
    auth = writer._headers
    local = row.payload
    changes: dict[str, Any] = {
        "summary": local["title"],
        "description": local.get("description") or "",
        "start": {"dateTime": local["start"]},
        "end": {"dateTime": local["end"]},
    }

    repeat = local.get("repeat")
    if repeat:
        zone = repeat["timezone"]
        changes["start"]["timeZone"] = zone
        changes["end"]["timeZone"] = zone
        changes["recurrence"] = [f"RRULE:FREQ=WEEKLY;COUNT={repeat['count']}"]

    if row.state == "new":
        _timed(local)
        insert = {"id": eid, "extendedProperties": {"private": {_MARKER: row.id}}, **changes}
        response = await client.post(collection, headers=auth, json=insert)
        if response.status_code != 409:
            created = _owned(response, row)
            if repeat and _weekly(created, repeat["timezone"])["repeat"] != repeat:
                raise SyncError(_CONFLICT)
            row.calendar_id, row.etag, row.state = calendar_id, created["etag"], "synced"
            return (1, 0, 0)
        # The previous POST may have succeeded while its response was lost.
        # Resolve this exact ID without replacing an unrecognized event.

    headers = dict(auth)
    if row.state == "synced" and row.etag and not repeat:
        headers["If-None-Match"] = row.etag
    response = await client.get(url, headers=headers)
    if response.status_code == 304 and "If-None-Match" in headers:
        return (0, 0, 0)
    missing = response.status_code in (404, 410)
    if not missing:
        _check(response)
        data = response.json()
        # A Google cancellation tombstone may contain just id and status.
        missing = data.get("status") == "cancelled" and data.get("id") == eid
    if missing:
        if row.state not in ("synced", "deleted"):
            raise SyncError(_CONFLICT)
        await db.delete(row)
        return (0, 0, 1)

    event = _owned(response, row)
    if row.state == "synced":
        if repeat:
            return await _refresh_series(client, auth, url, row, event)
        if row.etag == event["etag"]:
            return (0, 0, 0)
        row.payload = {**local, **_details(event)}
        row.etag = event["etag"]
        return (0, 1, 0)

    if row.state in ("new", "dirty"):
        remote = _weekly(event, repeat["timezone"]) if repeat else _details(event)
        if _same(local, remote) and remote.get("repeat") == repeat:
            # Idempotent recovery after a lost insert or update response.
            row.calendar_id, row.etag, row.state = calendar_id, event["etag"], "synced"
            return (0, 0, 0)
    if not row.etag or row.etag != event["etag"]:
        raise SyncError(_CONFLICT)
    conditional = {**auth, "If-Match": row.etag}
    if row.state == "deleted":
        response = await client.delete(url, headers=conditional)
        if response.status_code not in (404, 410):
            _check(response)
        await db.delete(row)
        return (0, 0, 1)
    if row.state != "dirty":
        raise SyncError(_CONFLICT)
    _timed(local)
    response = await client.patch(url, headers=conditional, json=changes)
    updated = _owned(response, row)
    row.etag, row.state = updated["etag"], "synced"
    return (0, 1, 0)


async def reconcile(
    db: AsyncSession,
    client: httpx.AsyncClient,
    writer: GoogleCalendarWriter,
    calendar_id: str,
) -> Counts:
    """Reconcile linked events, returning created, changed and removed counts."""
    if not calendar_id or calendar_id.lower() in {"primary", ".", ".."}:
        raise SyncError("Choose the dedicated Horolog calendar before syncing.")
    ids = (await db.scalars(select(FixedEventRow.id))).all()
    created = moved = removed = 0
    first_error: SyncError | None = None
    for key in ids:
        row = await db.get(FixedEventRow, key)
        if row is None:
            continue
        try:
            added, changed, gone = await _one(db, client, writer, calendar_id, row)
        except SyncError as exc:
            # A single event conflict must not block other events indefinitely.
            first_error = first_error or exc
            continue
        except httpx.HTTPError:
            raise SyncError("Cannot reach Google Calendar. Retry when connected.") from None
        except (AttributeError, TypeError, KeyError, ValueError, OverflowError):
            first_error = first_error or SyncError(_MALFORMED)
            continue
        if added or changed or gone or db.is_modified(row):
            await db.commit()
        created += added
        moved += changed
        removed += gone
    if first_error:
        raise first_error
    return created, moved, removed
