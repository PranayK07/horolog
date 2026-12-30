"""The local planning path uses Ollama, with no credential or external fallback."""

import asyncio
import json
from unittest.mock import patch

import httpx
import pytest

from horolog import llm
from horolog.settings import Settings


@pytest.mark.parametrize("suffix", ["/v1/", "", "/"])
def test_local_structured_chat(suffix: str) -> None:
    cfg = Settings(
        llm_provider="ollama",
        llm_base_url="http://ollama:11434" + suffix,
        llm_model="llama3.2",
        llm_api_key="test-only",
    )
    with patch.object(llm, "settings", return_value=cfg):
        provider = llm.build_provider()

    def fake(req: httpx.Request) -> httpx.Response:
        assert str(req.url) == "http://ollama:11434/api/chat"
        assert "authorization" not in req.headers
        body = json.loads(req.content)
        assert body["format"] == {"type": "object"}
        assert body["model"] == "llama3.2" and body["stream"] is False
        assert body["messages"][1]["content"] == "Read"
        return httpx.Response(200, json={"message": {"content": "{}"}})

    client = httpx.AsyncClient(transport=httpx.MockTransport(fake))
    with patch.object(httpx, "AsyncClient", return_value=client) as constructor:
        assert asyncio.run(provider.complete("Day", "Read", {"type": "object"}, "Day")) == "{}"
        assert constructor.call_args.kwargs["trust_env"] is False


@pytest.mark.parametrize(
    ("status", "message"),
    [
        (0, "could not reach Ollama"),
        (404, "not found"),
        (500, "HTTP 500"),
        (200, "unreadable"),
    ],
)
def test_ollama_error(status: int, message: str) -> None:
    def fake(req: httpx.Request) -> httpx.Response:
        if not status:
            raise httpx.ConnectError("DNS failure")
        return httpx.Response(status, json={"error": "server response"})

    client = httpx.AsyncClient(transport=httpx.MockTransport(fake))
    provider = llm.OllamaProvider("http://ollama:11434", "llama3.2", 60)
    with (
        patch.object(httpx, "AsyncClient", return_value=client),
        pytest.raises(llm.ProviderError, match=message),
    ):
        asyncio.run(provider.complete("Day", "Read", {}, "Day"))
