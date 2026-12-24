"""Keep the test database independent of the owner's real deployment secrets."""

import base64
import hashlib
import os
import secrets
import tempfile
from pathlib import Path

_private = tempfile.TemporaryDirectory()
directory = Path(_private.name)
os.environ["OWNER_SECRET_DIR"] = str(directory)
os.environ["HOROLOG_PUBLIC_WEB_URL"] = "http://localhost:3000"
auth = b"Basic " + base64.b64encode(b"owner:fixture-only")
(directory / "auth.sha256").write_text(hashlib.sha256(auth).hexdigest())
(directory / "token.key").write_text(secrets.token_urlsafe(32))
