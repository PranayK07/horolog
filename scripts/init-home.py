"""Create random secrets once. Run locally in a new private checkout."""

import base64
import hashlib
import os
import secrets
from pathlib import Path

root = Path(__file__).resolve().parents[1]
private = root / ".secrets"
os.umask(0o077)
if (root / ".env").exists() or private.exists():
    raise SystemExit("Refusing to overwrite .env or .secrets. See docs/HOME.md.")
private.mkdir(mode=0o700)
password = secrets.token_urlsafe(32)
auth = b"Basic " + base64.b64encode(f"owner:{password}".encode())
with (private / "login").open("x") as f:
    f.write(f"owner:{password}\n")
# Compose uses read-only file mounts. The parent is private on the host.
for name, value in [
    ("auth.sha256", hashlib.sha256(auth).hexdigest()),
    ("token.key", secrets.token_urlsafe(32)),
]:
    path = private / name
    with path.open("x") as f:
        f.write(value + "\n")
    path.chmod(0o444)
with (root / ".env").open("x") as f:
    f.write(
        (root / ".env.example")
        .read_text()
        .replace(
            "POSTGRES_PASSWORD=\n",
            "POSTGRES_PASSWORD=" + secrets.token_hex(32) + "\n",
            1,
        )
    )
print(
    "Created .env and .secrets. See .secrets/login privately. Store the key separately."
)
