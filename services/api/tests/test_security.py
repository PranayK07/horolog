"""Exercise the real authorization middleware independently of a running database."""

import asyncio
import base64
import hashlib
import os
import secrets
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from cryptography.exceptions import InvalidTag
from starlette.responses import Response

from horolog import security

ORIGIN = "http://localhost:3000"
AUTH = b"Basic " + base64.b64encode(b"owner:standalone-test")


class SecurityTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.environment = patch.dict(os.environ, OWNER_SECRET_DIR=tmp.name)
        self.environment.start()
        self.addCleanup(self.environment.stop)
        (self.root / "auth.sha256").write_text(hashlib.sha256(AUTH).hexdigest())
        (self.root / "token.key").write_text(secrets.token_urlsafe(32))
        for fn in [security.cipher, security.verifier]:
            fn.cache_clear()
            self.addCleanup(fn.cache_clear)

    def request(self, auth=None, origin=None, method="GET", path="/api/connections"):
        statuses = []

        async def send(event):
            if event["type"] == "http.response.start":
                statuses.append(event["status"])

        async def receive():
            return {"type": "http.disconnect"}

        headers = []
        if auth is not None:
            headers.append((b"authorization", auth))
        if origin is not None:
            headers.append((b"origin", origin.encode()))
        scope = {"type": "http", "path": path, "headers": headers, "method": method}
        app = security.OwnerAuth(Response(status_code=204), ORIGIN)
        asyncio.run(app(scope, receive, send))
        return statuses

    def test_all_private(self):
        for path in ["/api/connections", "/api/plan.ics", "/api/auth/google", "/docs", "/api/book"]:
            self.assertEqual(self.request(path=path), [401])
        self.assertEqual(self.request(b"Basic invalid"), [401])
        self.assertEqual(self.request(AUTH), [204])
        self.assertEqual(self.request(path="/api/health"), [204])
        self.assertEqual(self.request(path="/api/health", method="POST"), [401])

    def test_writes(self):
        for method in ["POST", "PATCH", "DELETE", "PUT"]:
            self.assertEqual(self.request(AUTH, None, method), [403])
            self.assertEqual(self.request(AUTH, "https://example.invalid", method), [403])
            self.assertEqual(self.request(AUTH, ORIGIN, method), [204])

    def test_tokens(self):
        value = security.seal("google", "access", "test-token")
        self.assertNotIn("test-token", value)
        self.assertNotEqual(value, security.seal("google", "access", "test-token"))
        self.assertEqual(security.unseal("google", "access", value), "test-token")
        for provider, field in [("google", "refresh"), ("outlook", "access")]:
            with self.assertRaises(InvalidTag):
                security.unseal(provider, field, value)
        with self.assertRaises(ValueError):
            security.unseal("google", "access", "legacy")
        (self.root / "token.key").write_text(secrets.token_urlsafe(32))
        security.cipher.cache_clear()
        with self.assertRaises(InvalidTag):
            security.unseal("google", "access", value)

    def test_missing_secrets(self):
        (self.root / "token.key").unlink()
        with self.assertRaises(FileNotFoundError):
            security.cipher()
        (self.root / "auth.sha256").write_text("")
        with self.assertRaises(RuntimeError):
            security.verifier()


if __name__ == "__main__":
    unittest.main()
