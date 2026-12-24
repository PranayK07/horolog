# Private home deployment

Use a new checkout and a fresh database. This is a single-owner service. The whole web app, including booking pages and ICS, requires the same login. Never share this password with calendar subscribers. Do not forward router ports to this stack.

## Before first use

1. Check that CI passed for the exact revision you intend to run. Forks may need Actions enabled. Review dependency alerts and build logs before adding secrets.
2. Use a trusted Linux host with Docker Engine, the Compose v2 plugin, Python 3 and enough memory and storage for the local model. Keep the checkout in a directory only the server owner can access. Anyone with Docker administration access can read mounted secrets.
3. Run these commands from the repository root on the server.

```bash
python3 scripts/init-home.py
python3 scripts/check-compose.py
docker compose up -d --build
docker compose ps
```

The initializer refuses to replace existing secrets. It generates a random PostgreSQL password, a high-entropy owner password and a separate token encryption key. Move the owner login from `.secrets/login` into your password manager privately. Keep this file for the smoke test. Keep `.env` and the private `.secrets` directory out of source control and shared folders. The two container-readable files live inside a mode 0700 directory. Back up the encryption key securely and separately from the database. Never paste the output of `docker compose config` into an issue.

Allow time for the initial model download. Once the web service is healthy, run `python3 scripts/smoke-home.py` on the server. This performs read-only checks using the local owner login. Stop if any check fails. Start with disposable data.

## Access from another device

On your laptop, replace the SSH destination below with your own server login. Leave the command running.

```bash
ssh -N -L 127.0.0.1:3000:127.0.0.1:3000 user@home-server
```

Open http://localhost:3000/planner and sign in as `owner`. The browser caches HTTP Basic credentials. Close the private browser session to sign out. Use loopback through SSH or a private HTTPS proxy with MFA. HTTP Basic credentials must never traverse an unencrypted network. A proxy must preserve Host and Authorization, avoid recording query strings or headers, and disable buffering for event streams. Set HOROLOG_PUBLIC_WEB_URL to the exact external HTTPS origin without a trailing slash, then recreate the containers. Keep the loopback port mapping.

## Calendar connections

Google and Microsoft request read access by default. Create a dedicated OAuth application. With the example tunnel, register the appropriate callback URL.

- Google Calendar uses `http://localhost:3000/api/auth/callback/google`.
- Microsoft uses `http://localhost:3000/api/auth/callback/outlook`.

For a private HTTPS proxy, replace the origin in these URLs. Add only the needed provider ID and secret in .env. Set HOROLOG_TIMEZONE to your IANA time zone, recreate the stack with `docker compose up -d`, and open Connect. Keep the default local model endpoint for private input. Calendar sync and optional cloud models send data to the selected providers.

Write-back requires HOROLOG_CALENDAR_WRITEBACK_ENABLED=true and new consent. Outlook then grants write access across calendars. Google grants writes to app-created calendars. When changing permissions, disconnect, revoke the previous provider grant and reconnect. GitHub OAuth accepts public access only and rejects a previously elevated grant. Never paste a broad repository token.

## Upgrades and recovery

The Compose project name is horolog-home, isolating its volumes from upstream. Existing upstream credentials are plaintext. For migration, back up the original instance first, disconnect and revoke all existing grants there, and reconnect on the new instance. Never point this fork at a legacy token database. The API stops at startup if a token cannot be decrypted. Losing the key requires reauthorization. Tasks and event metadata are still readable in the database. Use encrypted disks and encrypted backups.

For PostgreSQL backups, install age and store the private identity separately. Use `bash scripts/backup-home.sh age1YOUR_PUBLIC_RECIPIENT /private/backups/calendar.dump.age`. Only encrypted bytes reach the output file. Test recovery against a new empty database before relying on any backup. See [backup and restore](BACKUP.md).

For updates, run CI, review new provider permissions and lockfile changes, then back up and repeat the build and smoke checks. Use `docker compose down` to stop without deleting data. Never use the volume deletion option on the home server. Maintain one API worker. The service uses in-memory OAuth state and event streams.
