"""Single-owner login verifier and authenticated encryption for provider tokens."""

from __future__ import annotations

import base64
import hashlib
import os
import re
import secrets
from functools import lru_cache
from pathlib import Path

from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from starlette.datastructures import Headers
from starlette.responses import Response
from starlette.types import ASGIApp, Receive, Scope, Send

DEFAULT_DIR = Path(__file__).resolve().parents[3] / ".secrets"
PREFIX = "enc:v1:"


def _read(name: str) -> str:
    location = Path(os.environ.get("OWNER_SECRET_DIR", DEFAULT_DIR))
    return (location / name).read_text(encoding="ascii").strip()


@lru_cache(maxsize=1)
def verifier() -> bytes:
    value = _read("auth.sha256")
    if not re.fullmatch("[a-f0-9]{64}", value):
        raise RuntimeError("Invalid login verifier")
    return bytes.fromhex(value)


@lru_cache(maxsize=1)
def cipher() -> AESGCM:
    value = _read("token.key")
    if not re.fullmatch("[a-zA-Z0-9_-]{43}", value):
        raise RuntimeError("Invalid OAuth storage key")
    return AESGCM(base64.urlsafe_b64decode(value + "="))


def seal(provider: str, field: str, token: str) -> str:
    nonce = secrets.token_bytes(12)
    label = f"{PREFIX}{provider}:{field}".encode()
    encrypted = cipher().encrypt(nonce, token.encode(), label)
    return PREFIX + base64.urlsafe_b64encode(nonce + encrypted).decode("ascii")


def unseal(provider: str, field: str, value: str) -> str:
    if not value.startswith(PREFIX):
        raise ValueError("Legacy token found. Revoke and disconnect before upgrading.")
    data = base64.b64decode(value[len(PREFIX) :], altchars=b"-_", validate=True)
    label = f"{PREFIX}{provider}:{field}".encode()
    return cipher().decrypt(data[:12], data[12:], label).decode()


class OwnerAuth:
    """Pure ASGI middleware preserves event-stream cancellation and backpressure."""

    def __init__(self, app: ASGIApp, origin: str) -> None:
        self.app = app
        self.origin = origin

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "websocket":
            await send({"type": "websocket.close", "code": 1008})
            return
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        if scope["path"] == "/api/health" and scope["method"] == "GET":
            await self.app(scope, receive, send)
            return
        headers = Headers(scope=scope)
        auth = headers.getlist("authorization")
        if len(auth) != 1 or not secrets.compare_digest(
            hashlib.sha256(auth[0].encode("latin1")).digest(), verifier()
        ):
            await Response(status_code=401, headers={"WWW-Authenticate": 'Basic realm="Horolog"'})(
                scope, receive, send
            )
            return
        if scope["method"] not in {"HEAD", "GET"} and headers.getlist("origin") != [self.origin]:
            await Response(status_code=403)(scope, receive, send)
            return
        await self.app(scope, receive, send)
