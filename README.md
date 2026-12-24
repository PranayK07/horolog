# Horolog

[![AGPL-3.0 License](https://img.shields.io/badge/License-AGPL_3.0-blue.svg)](LICENSE)
[![Python 3.12](https://img.shields.io/badge/Python-3.12-3776AB.svg?logo=python&logoColor=white)](services/api/pyproject.toml)
[![Next.js 15](https://img.shields.io/badge/Next.js-15-000000.svg?logo=next.js&logoColor=white)](apps/web/package.json)
[![CI Status](https://img.shields.io/github/actions/workflow/status/PranayK07/horolog/ci.yml?branch=main&label=CI)](.github/workflows/ci.yml)
[![Changelog](https://img.shields.io/badge/Changelog-0.2.0-lightgrey.svg)](CHANGELOG.md)

![Horolog Interface Banner](docs/hero.png)

**An open-source, self-hosted AI calendar that defends your time.**

Horolog places focus time, habits and tasks around the meetings you actually
have - then keeps them there. It runs entirely on your own machine, against your
own calendar, with whichever language model you already trust.

It is a working alternative to [Reclaim.ai](https://reclaim.ai) (acquired by
Dropbox in 2024). At the time of writing no open-source equivalent existed:
Cal.com covers booking links, but the auto-scheduling half - focus time, habits,
priority preemption, automatic rescheduling - had not been built in the open.

## Private home deployment

This edition adapts [Horolog](https://github.com/ujjwalredd/horolog) for a single owner. Read [the deployment guide](docs/HOME.md) before adding accounts. This build requires one generated owner login and serves the web app only on loopback. The API and database stay inside Docker. Calendar access starts read-only.

## Why this exists

Most "AI calendar" tools re-plan your entire week whenever anything changes, so
you stop trusting what you see. Horolog optimises for the opposite:

| | |
|---|---|
| **Re-plan latency** | **0.6–97 ms** (Reclaim documents ~15 s) |
| **Blocks moved when a meeting lands** | **only the ones it hit** - verified by test, not asserted |
| **Re-plan with nothing changed** | a provable no-op, to the slot |
| **Where your calendar lives** | your machine |
| **Model** | Ollama, vLLM, SGLang, llama.cpp, Anthropic, OpenAI - your choice |

The stability guarantee is the point. Measured on 20 blocks with an eight-hour
meeting dropped into the middle of the week: **4 blocks collided, 4 blocks
moved, 16 untouched.** An earlier single-pass placer moved 16 of 20 - the
regression test that pins this is
[`test_a_busy_week_does_not_cascade`](services/api/tests/test_solver.py).

The same property pays off on the way out, too: pushing the plan onto a real
calendar (below) diffs against the last push, so those same 4 moved blocks
become **4 API calls, not a wipe-and-recreate of the whole calendar.**

---

## The five agents

Each is the same scheduling primitive wearing a different hat - one engine, not
five subsystems. See [ARCHITECTURE.md](docs/ARCHITECTURE.md) for why that matters.

| Agent | What it does |
|---|---|
| **Smart Task Scheduler** | Deadline-aware tasks, split across sittings and placed around real meetings. Priority P1–P4 decides who wins a contested slot. |
| **Habit & Routine Manager** | "Gym three times a week between 10 and 4." Recurrence, time-of-day windows, per-day caps, automatic relocation. |
| **Dynamic Calendar Sync** | ICS feeds and CalDAV servers in, an ICS feed of your plan back out. Recurring events expanded; free/transparent events ignored. |
| **Smart Meetings** | Multi-attendee scheduling that intersects everyone's availability - without letting a colleague's calendar block your own solo work. |
| **Productivity Analytics** | Deep-work hours, meeting load, fragmentation, longest free run per day, after-hours load, unmet demand. |

Three more, built on the same engine:

| Feature | What it does |
|---|---|
| **Decompression buffers** | Off by default (`HOROLOG_AUTO_BUFFER_ENABLED`). Holds recovery time after every meeting between 30 minutes and 4 hours, from any source — ICS, CalDAV or typed in. A run of back-to-back meetings gets one buffer, at the end. It spends real capacity, which is why it is opt-in. |
| **Booking links** | `/book/<name>` offers *true* free time from `GET /api/availability`: hours holding flexible focus work are still bookable, because accepting one moves that work rather than colliding with it. Only real commitments close a slot. `POST /api/book` writes the accepted meeting to the calendar mirror and re-solves around it. |
| **Multi-Provider Integrations** | Native sync modules for **Linear**, **Todoist**, **GitHub Issues**, **Notion**, **ClickUp**, and **Jira** (all under `services/api/horolog/integrations/`). Tasks and issues automatically schedule as fluid work around your real-life calendar. |
| **Zoom links** | Set `HOROLOG_ZOOM_*` and every Smart Meeting gets a real Zoom link automatically — a "no fixed time" meeting, so it stays correct no matter how the solver moves the block later. Off by default; never blocks scheduling if Zoom is unreachable. |
| **Calendar write-back** | Push scheduled blocks onto a dedicated "Horolog" calendar on a connected Google or Outlook account, as real events colleagues can see and can't double-book — never your primary calendar, so it can never be read back as busy time Horolog then schedules around. Off by default (`HOROLOG_CALENDAR_WRITEBACK_ENABLED`); Outlook needs the broader `Calendars.ReadWrite` scope since Graph has no "only what this app created" equivalent to Google's. |

> Booking links and ICS feeds require the owner login. Keep them private.

## Screens

Real captures, from `npm run seed:demo`'s sample week - not mockups.

**Planner** — month, week, day or list. Priority by accent weight, kind by
glyph, movability by rule style. Live over SSE.

![Planner](docs/screenshots/planner.png)

**Task inbox** — every intent and where it actually landed. Anything that did
not fit is called out, not hidden.

![Task inbox](docs/screenshots/inbox.png)

**Habits & Focus Time** — builds routines and weekly focus goals in the units
people speak: "3× a week, an hour each, between 10 and 4" or "10 hours a week,
≥90-minute sittings".

![Habits & Focus Time](docs/screenshots/habits.png)

**Meetings** — a Smart Meeting only lands where every attendee's busy time
allows, without ever blocking your own solo work.

![Meetings](docs/screenshots/meetings.png)

**Analytics** — stat tiles plus a per-day load chart. Palette validated for
colour-vision deficiency, not eyeballed.

![Analytics](docs/screenshots/analytics.png)

**Calendars** — connect Google or Outlook, an ICS feed, or a CalDAV server;
export your plan as a subscribable feed.

![Calendars](docs/screenshots/connect.png)

**Time** — a live "today" view: what's happening right now, what's next, and
a moving now-line on the day's timeline.

![Time](docs/screenshots/time.png)

`⌘K` anywhere opens natural-language capture: *"write the design doc, about
three hours, by Friday"*.

---

## Bring your own model

The model only ever fills in a form. It reads your sentence and produces a
schema-checked request; it never picks a time and it cannot write to your
calendar. The scheduler does that, from your real availability. Output is
constrained at decode time, so malformed answers are not caught - they are
impossible.

```bash
# Local, zero cost (default)
HOROLOG_LLM_PROVIDER=openai
HOROLOG_LLM_BASE_URL=http://localhost:11434/v1
HOROLOG_LLM_MODEL=qwen3:8b

# Anthropic
HOROLOG_LLM_PROVIDER=anthropic
HOROLOG_LLM_MODEL=claude-opus-5
HOROLOG_LLM_API_KEY=sk-ant-...

# OpenAI, or anything OpenAI-compatible (vLLM, SGLang, Groq, Together)
HOROLOG_LLM_PROVIDER=openai
HOROLOG_LLM_BASE_URL=https://api.openai.com/v1
HOROLOG_LLM_MODEL=gpt-4.1
HOROLOG_LLM_API_KEY=sk-...
```

Anthropic needs the optional extra: `pip install 'horolog[anthropic]'`
(already included in the Docker image).

---

## Local development

Use Python 3.12, uv and Node.js 24. In a clean checkout run `npm run setup` followed by `npm run dev`. View the owner login privately in `.secrets/login`. The development API uses SQLite. Use Compose for the home server.

### Tests and checks

```bash
npm test       # 143 tests, ~3s
npm run bench  # solve-time + quality benchmark
npm run check  # ruff + ruff format + mypy strict + pytest, then tsc + next build
```

The suite is fast on purpose - the scheduling engine has no I/O, so its
properties are checked directly rather than through a server.

### Benchmark

```
$ python -m horolog.bench
horizon 2016 slots (21 days), 9:00-18:00 workday
demand held at 85% of open capacity | 7 runs each

 intents   reqs   load  blocks  cold p50  cold p95  warm p50  warm p95  unmet
      30     70   84%     107      3.8ms     4.6ms     3.0ms     5.3ms      5
     100    232   86%     224     13.6ms    14.8ms     8.9ms    16.9ms      8
     300    700  185%     335     59.6ms    92.2ms    54.2ms    64.2ms    365
```

The 300-intent row is deliberately over-subscribed (185% of capacity) - the
`unmet` column is correct behaviour there, not a failure.

---

## Configuration

Every setting is read from the environment with a `HOROLOG_` prefix and
validated at boot, so a bad value fails the process rather than the first
request that needs it. Full list in [`.env.example`](.env.example).

The one worth knowing: `HOROLOG_TIMEZONE` defaults to the host's own zone. Left
at UTC on a machine that isn't, a 9-to-5 goal silently lands at 5am.

---

## Deployment

Follow [the private setup](docs/HOME.md) and [backup guide](docs/BACKUP.md). Avoid exposing the service directly to the internet.

## Project layout

```
services/api/horolog/
  domain/         Pydantic contracts - the single source of truth
  solver/         expand → greedy placement → score
  providers.py    ICS + CalDAV
  integrations/   calendar providers + tracker integrations
  llm.py          multi-provider structured extraction
  capture.py      natural language → validated intent
  analytics.py    derived metrics
  api.py          HTTP surface + SSE
apps/web/app/     Next.js 15, App Router, Tailwind v4
docs/             ARCHITECTURE.md
docker-compose.yml, infra/Dockerfile.*   deployment
```

---

## Contributing

We welcome contributions! Please read our [Contributing Guide](CONTRIBUTING.md) and [Code of Conduct](CODE_OF_CONDUCT.md) before submitting pull requests.

The engine is the product; everything else is I/O around it. If you change
anything under `solver/`, the property tests in
[`services/api/tests/test_solver.py`](services/api/tests/test_solver.py) are the contract - they encode behaviour
(no overlap, bounded churn, honest shortfall) rather than implementation, so a
better algorithm should keep them all passing.

Run `python -m horolog.bench` before and after any placement change and put the
numbers in the PR.

## Security

Please see our [Security Policy](SECURITY.md) for vulnerability reporting guidelines.

## Licence

[AGPL-3.0-or-later](LICENSE). If you run a modified version as a network service, publish your
changes.

**Not affiliated with Reclaim.ai or Dropbox.** "Reclaim.ai" is referenced only
to describe the category this project reimplements.
