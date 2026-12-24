"""Check the effective Compose configuration without printing any secrets."""

import json
import re
import subprocess
import sys
from pathlib import Path

config = json.loads(
    subprocess.check_output(["docker", "compose", "config", "--format", "json"])
)
services = config["services"]
ports = [
    (name, port["host_ip"], port["published"], port["target"])
    for name, service in services.items()
    for port in service.get("ports", [])
]
assert ports == [("web", "127.0.0.1", "3000", 3000)], "Unexpected port mapping"
for name, service in services.items():
    assert not service.get("privileged") and service.get("network_mode") != "host"
    if "image" in service:
        assert re.fullmatch(r".+@sha256:[0-9a-f]{64}", service["image"]), name
    if name != "api":
        assert "token.key" not in {s["source"] for s in service.get("secrets", [])}
for name in ["api", "web"]:
    assert "auth.sha256" in {s["source"] for s in services[name]["secrets"]}
    for line in Path(f"infra/Dockerfile.{name}").read_text().splitlines():
        if line.startswith("FROM ") and ":" in line:
            assert re.search(r"@sha256:[a-f0-9]{64}( |$)", line), name
api = services["api"]["environment"]
assert api["HOROLOG_PUBLIC_API_URL"] == api["HOROLOG_PUBLIC_WEB_URL"]
if "--ci" in sys.argv:
    assert api["HOROLOG_DATABASE_URL"].startswith("postgresql+asyncpg://")
    assert api["HOROLOG_LLM_MODEL"] == "ci-canary-value"
    assert api["HOROLOG_CALENDAR_WRITEBACK_ENABLED"] == "false"
print("Private port, credentials and Docker pins checked.")
