"""Live model check in a disposable container. No user credentials or data."""

import asyncio
import base64
import hashlib
import os
import secrets
import tempfile
from pathlib import Path
from datetime import datetime, timedelta

if os.getenv("OWNER_SECRET_DIR") or os.getenv("HOROLOG_DATABASE_URL"):
    raise SystemExit("Use a clean test container.")
temp = tempfile.TemporaryDirectory()
root = Path(temp.name)
os.environ.update(
    HOROLOG_DATABASE_URL=f"sqlite+aiosqlite:///{root}/ai-test.db",
    OWNER_SECRET_DIR=str(root),
    HOROLOG_TIMEZONE="America/New_York",
)
(root / "auth.sha256").write_text(
    hashlib.sha256(b"Basic " + base64.b64encode(b"owner:test")).hexdigest()
)
(root / "token.key").write_text(secrets.token_urlsafe(32))

import httpx
from horolog import api
from horolog.db import init_db
from horolog.settings import settings


async def run():
    cfg = settings()
    assert cfg.llm_provider == "ollama" and not cfg.llm_api_key
    assert cfg.llm_base_url in (
        "http://ollama:11434",
        "http://host.docker.internal:11434",
    )
    try:
        async with httpx.AsyncClient(timeout=10, trust_env=False) as probe:
            res = await probe.post(cfg.llm_base_url + "/api/show", json={"model": cfg.llm_model})
            if not res.is_success:
                raise SystemExit(42)
    except httpx.HTTPError:
        raise SystemExit(42)
    print("Ollama reached from inside Docker. Checking real model responses.")
    await init_db()
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=api.app),
        base_url="http://localhost:3000",
        auth=("owner", "test"),
        headers={"Origin": "http://localhost:3000"},
    ) as c:
        tomorrow = api.origin() + timedelta(days=1)
        start = tomorrow + timedelta(hours=13)
        end = start + timedelta(hours=1)
        event = dict(title="Occupied", start=start.isoformat(), end=end.isoformat())
        assert (await c.post("/api/events", json=event)).status_code == 201
        before = (await c.get("/api/plan")).json()
        response = await c.post(
            "/api/plan/day/preview",
            json={
                "date": tomorrow.date().isoformat(),
                "goals": "Study algorithms for 45 minutes before noon. Work on a project for 60 minutes starting no earlier than 12:30 PM.",
            },
        )
        assert response.status_code == 200, response.text[:500]
        plan = response.json()
        assert plan["model"] == cfg.llm_model
        intervals = [
            (datetime.fromisoformat(t["start"]), datetime.fromisoformat(t["end"]))
            for t in plan["suggestions"]
        ]
        assert len(intervals) == 2, plan
        (a, b), (x, y) = intervals
        assert b - a == timedelta(minutes=45) and b <= tomorrow + timedelta(hours=12), plan
        assert (
            y - x == timedelta(minutes=60) and x >= end and y <= tomorrow + timedelta(hours=23)
        ), plan
        print("PASS · flexible afternoon request moved past an existing 1–2 PM event")
        after = (await c.get("/api/plan")).json()
        assert (before["blocks"], before["busy"]) == (after["blocks"], after["busy"])
        print("PASS · two real AI suggestions, durations, busy time, no preview writes")
        preview = await c.post(
            "/api/plan/day/preview",
            json={
                "date": tomorrow.date().isoformat(),
                "goals": "Review my week every Sunday at 9 PM for the next 6 months.",
            },
        )
        assert preview.status_code == 200, preview.text[:350]
        (item,) = preview.json()["suggestions"]
        count = item["repeat"]["count"]
        assert count in (25, 26, 27) and not item["conflicts"], item
        assert not (await c.get("/api/intents")).json()
        payload = {k: item[k] for k in ("title", "start", "end", "repeat")}
        payload["check_availability"] = True
        created = await c.post("/api/events", json=payload)
        assert created.status_code == 201, created.text[:350]
        path = "/api/events/" + created.json()["id"]
        events = [
            b
            for b in (await c.get("/api/plan")).json()["busy"]
            if (b.get("fixed") or {}).get("repeat")
        ]
        assert len(events) == count, len(events)
        all_starts = [datetime.fromisoformat(e["start"]).astimezone(cfg.zone) for e in events]
        assert all(t.weekday() == 6 and (t.hour, t.minute) == (21, 0) for t in all_starts)
        assert (max(all_starts).date() - min(all_starts).date()).days == 7 * (count - 1)
        assert max(all_starts) == datetime.fromisoformat(item["last_start"])
        assert (await c.post("/api/events", json=payload)).status_code == 409
        assert (await c.delete(path)).status_code == 409
        assert (await c.delete(path + "?series=true")).status_code == 200
        print(f"PASS · {count} Sundays at 9 PM, DST, duplicates, protected series deletion")
        assert (
            await c.post(
                "/api/capture", json={"text": "Project every Sunday for six months at 9pm"}
            )
        ).status_code == 422
        assert not (await c.get("/api/intents")).json()
        print("PASS · old task route cannot silently create the wrong day")
        # A conflict outside the old rolling horizon must also be caught on save.
        blocked = max(all_starts)
        other = dict(
            title="New conflict",
            start=(blocked + timedelta(minutes=2)).isoformat(),
            end=(blocked + timedelta(minutes=20)).isoformat(),
        )
        assert (await c.post("/api/events", json=other)).status_code == 201
        rejection = await c.post("/api/events", json=payload)
        assert rejection.status_code == 409, rejection.text
        print("PASS · rechecked last occurrence when saving a stale preview")
        print("Verified " + cfg.llm_model + " on temporary calendar. No Google writes.")


asyncio.run(run())
