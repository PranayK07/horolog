"""Run inside the newly built API image with no network, secrets or DB volumes."""
import asyncio
import base64
import hashlib
import json
import os
import secrets
import tempfile
from pathlib import Path
from datetime import datetime, timedelta
from unittest.mock import patch

temporary = tempfile.TemporaryDirectory()
root = Path(temporary.name)
if os.getenv("OWNER_SECRET_DIR") or os.getenv("HOROLOG_DATABASE_URL"):
    raise SystemExit("Use a clean test container.")
os.environ.update(
    HOROLOG_DATABASE_URL=f"sqlite+aiosqlite:///{root}/test.db",
    OWNER_SECRET_DIR=str(root), HOROLOG_TIMEZONE="America/New_York",
    HOROLOG_GOOGLE_WRITEBACK_ENABLED="true",
)
(root / "auth.sha256").write_text(hashlib.sha256(b"Basic " + base64.b64encode(b"owner:test")).hexdigest())
(root / "token.key").write_text(secrets.token_urlsafe(32))

import httpx
from horolog import api, oauth
from horolog.db import init_db, session
from horolog.settings import settings

async def run():
    await init_db()
    client = httpx.AsyncClient
    transport = httpx.ASGITransport(app=api.app)
    start = api.origin() + timedelta(hours=13, minutes=2)
    end = start + timedelta(hours=1)
    when = dict(start=start.isoformat(), end=end.isoformat())
    body = dict(title="Work on Horolog", category="Focus", description="Offline test", **when)
    remote = {}
    def handle(req):
        url = req.url.path
        if url.endswith("/calendars/primary/events"):
            assert req.method == "GET"
            return httpx.Response(200, json={"items":[]})
        if url.endswith("/calendarList"):
            return httpx.Response(200, json={"items":[{"summary":"Horolog","id":"dedicated"}]})
        assert "/calendars/dedicated/events" in url
        if req.method == "POST":
            assert not remote
            remote.update(json.loads(req.content),etag='"v1"')
        if req.method == "PATCH":
            assert req.headers["If-Match"] == remote["etag"]
            remote.update(json.loads(req.content),etag='"v2"')
        if req.method == "DELETE":
            assert req.headers["If-Match"] == remote["etag"]
            remote.clear()
            return httpx.Response(204)
        return httpx.Response(200,json=remote) if remote else httpx.Response(404)
    async with client(transport=transport, base_url="http://localhost:3000",
            auth=("owner","test"),headers={"Origin":"http://localhost:3000"}) as c:
        async def busy():
            return (await c.get("/api/plan")).json()["busy"]
        assert (await c.post("/api/events", json={**body,"end":body["start"]})).status_code==422
        assert (await c.post("/api/events", json={**body,"title":" "})).status_code==422
        response = await c.post("/api/events", json=body)
        assert response.status_code==201 and response.json()["sync"]=="pending",response.text
        eid = response.json()["id"]
        path = "/api/events/" + eid
        assert (await c.post("/api/events",json=body)).status_code==409
        item, = await busy()
        assert item["source"]=="fixed" and item["fixed"]["id"]==eid
        assert datetime.fromisoformat(item["start"]) == start
        assert datetime.fromisoformat(item["end"]) == end
        scope = oauth.requested_scope(settings(),"google")
        assert scope.endswith("calendar.app.created") and "calendar.readonly" in scope
        assert "Write" not in oauth.requested_scope(settings(),"outlook")
        async for db in session():
            await oauth.save_token(db,"google",{"access_token":"mock","scope":scope})
        def fake(**kwargs):
            return client(transport=httpx.MockTransport(handle),**kwargs)
        with patch.object(httpx,"AsyncClient",fake):
            for count in (1,0):
                sync = await c.post("/api/sync/google")
                assert sync.status_code==200 and sync.json()["created"]==count,sync.text
            assert remote["summary"]==body["title"]
            result=await c.put(path,json={**body,"title":"Updated"})
            assert result.json()["sync"]=="synced",result.text
            assert remote["summary"]=="Updated"
            remote.update(summary="Google edit",etag='"v3"')
            assert (await c.post("/api/sync/google")).status_code==200
            assert (await busy())[0]["label"]=="Google edit"
            assert (await c.delete(path)).json()["sync"]=="synced"
            assert not remote and not await busy()
            assert (await c.post("/api/events",json=body)).json()["sync"]=="synced"
            remote.clear()
            assert (await c.post("/api/sync/google")).status_code==200
            assert not await busy()
        print("PASS · fixed times, validation, duplicate prevention, both directions, edits and deletions")

asyncio.run(run())
