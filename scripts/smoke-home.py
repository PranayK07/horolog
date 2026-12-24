"""Read-only smoke checks for the private loopback deployment."""

import base64
import http.client
import json
import subprocess
from pathlib import Path
from urllib.parse import urlsplit

config = json.loads(
    subprocess.check_output(["docker", "compose", "config", "--format", "json"])
)
origin = config["services"]["web"]["environment"]["HOROLOG_PUBLIC_WEB_URL"]
auth = "Basic " + base64.b64encode(Path(".secrets/login").read_bytes().strip()).decode(
    "ascii"
)


def check(path, expected, *, login=False, method="GET", source=None):
    connection = http.client.HTTPConnection("127.0.0.1", 3000, timeout=20)
    headers = {"Host": urlsplit(origin).netloc}
    if login:
        headers["Authorization"] = auth
    if source:
        headers["Origin"] = source
    connection.request(method, path, headers=headers)
    response = connection.getresponse()
    connection.close()
    if response.status != expected:
        raise SystemExit(
            f"Unexpected status {response.status} on {path}, expected {expected}"
        )


for url in ["/planner", "/api/connections", "/api/plan.ics", "/book/test"]:
    check(url, 401)
check("/planner", 200, login=True)
check("/api/connections", 200, login=True)
check(
    "/api/connections", 403, login=True, method="POST", source="https://example.invalid"
)
# Known read-only URL, so an authenticated POST reaches FastAPI and is rejected there.
check("/api/connections", 405, login=True, method="POST", source=origin)
print("Login, private pages, API proxy and write origin checks passed.")
