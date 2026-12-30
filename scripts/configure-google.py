"""Install a Google OAuth web client locally without printing its credentials."""

import json
import os
import re
import sys
import tempfile
from pathlib import Path

CALLBACK = "http://localhost:3000/api/auth/callback/google"


def configure(path: Path, env: Path) -> None:
    if env.is_symlink() or not env.is_file() or env.stat().st_mode & 0o077:
        raise SystemExit("Expected a private .env created by scripts/init-home.py.")
    try:
        client = json.loads(path.read_text(encoding="utf-8"))["web"]
        cid = client["client_id"]
        secret = client["client_secret"]
        redirects = client["redirect_uris"]
    except (OSError, UnicodeError, ValueError, KeyError, TypeError):
        raise SystemExit(
            "Select the downloaded Google Web application client JSON."
        ) from None
    if not isinstance(redirects, list) or CALLBACK not in redirects:
        raise SystemExit(
            f"Register {CALLBACK} in Google and download the client JSON again."
        )
    if not isinstance(cid, str) or not re.fullmatch(
        r"[\w-]+\.apps\.googleusercontent\.com", cid
    ):
        raise SystemExit("Unexpected Google client ID.")
    if not isinstance(secret, str) or not re.fullmatch(
        r"[A-Za-z0-9_.-]{12,256}", secret
    ):
        raise SystemExit("Unexpected Google client secret format.")
    lines = env.read_text().splitlines()
    if "HOROLOG_PUBLIC_WEB_URL=http://localhost:3000" not in lines:
        raise SystemExit("The Mac setup requires http://localhost:3000.")
    for name, value in (("GOOGLE_CLIENT_ID", cid), ("GOOGLE_CLIENT_SECRET", secret)):
        key = f"HOROLOG_{name}="
        matches = [i for i, line in enumerate(lines) if line.startswith(key)]
        if len(matches) != 1 or lines[matches[0]] not in (key, key + value):
            raise SystemExit(
                f"Check {key} in .env. Existing credentials were left unchanged."
            )
        lines[matches[0]] = key + value
    with tempfile.NamedTemporaryFile(
        mode="w", dir=env.parent, prefix=".env.", delete=False
    ) as f:
        temp = Path(f.name)
        f.write("\n".join(lines) + "\n")
    try:
        os.replace(temp, env)
    finally:
        temp.unlink(missing_ok=True)
    print("Google client configured locally. Sign in through Calendars & Sync.")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Provide a Google web client JSON path.")
    configure(Path(sys.argv[1]), Path(__file__).resolve().parents[1] / ".env")
