"""Start only the selected local model. No port publication or cloud fallback."""

import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.request

NATIVE = "http://host.docker.internal:11434"
PRIVATE = "http://ollama:11434"


def cli(*args, capture=False, **kwargs):
    result = subprocess.run(
        args, check=True, stdout=subprocess.PIPE if capture else None, **kwargs
    )
    return result.stdout.decode().strip() if capture else None


def tags():
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    try:
        with opener.open("http://127.0.0.1:11434/api/tags", timeout=2) as response:
            return {m["name"] for m in json.load(response)["models"]}
    except (OSError, ValueError, KeyError, TypeError):
        return None


def ensure(url, model):
    if not re.fullmatch(r"[A-Za-z0-9_.-]+(:[A-Za-z0-9_.-]+)?", model) or model.endswith(
        ("-cloud", ":cloud")
    ):
        raise RuntimeError("Expected a local Ollama model name.")
    full = model if ":" in model else model + ":latest"
    if url == NATIVE:
        env = {
            **os.environ,
            "OLLAMA_HOST": "127.0.0.1:11434",
            "HOMEBREW_NO_AUTO_UPDATE": "1",
        }
        if not shutil.which("ollama"):
            raise RuntimeError("The local Ollama command is missing.")
        if tags() is None:
            print("Starting Mac Ollama for this login session.", flush=True)
            cli("brew", "services", "run", "ollama", env=env)
            for _ in range(50):
                if tags() is not None:
                    break
                time.sleep(0.3)
        installed = tags()
        if installed is None:
            raise RuntimeError("Mac Ollama did not start.")
        if full not in installed:
            cli("ollama", "pull", model, env=env)
    elif url == PRIVATE:
        cli(
            "docker",
            "compose",
            "up",
            "-d",
            "--no-deps",
            "--wait",
            "--wait-timeout",
            "180",
            "ollama",
        )
        command = ["docker", "compose", "exec", "-T", "ollama", "ollama"]
        if not any(
            line.split()[:1] == [full]
            for line in cli(*command, "list", capture=True).splitlines()
        ):
            cli(*command, "pull", model)
    else:
        raise RuntimeError("Expected the local Ollama server.")
    print("Local model available · " + model, flush=True)


def configured():
    cfg = json.loads(
        cli("docker", "compose", "config", "--format", "json", capture=True)
    )
    return cfg["services"]["api"]["environment"]


def main():
    cfg = configured()
    url = cfg["HOROLOG_LLM_BASE_URL"].rstrip("/").removesuffix("/v1")
    model = cfg["HOROLOG_LLM_MODEL"]
    if cfg["HOROLOG_LLM_PROVIDER"] in ("ollama", "openai") and url in (NATIVE, PRIVATE):
        if "--verify" not in sys.argv:
            ensure(url, model)
        else:
            code = """import httpx,os
url = os.environ["HOROLOG_LLM_BASE_URL"].rstrip("/").removesuffix("/v1")
model = os.environ["HOROLOG_LLM_MODEL"]
with httpx.Client(timeout=12, trust_env=False) as client:
    r = client.post(url+"/api/show",json={"model":model})
if not r.is_success:
    raise SystemExit("Model unavailable to the API. Reopen Horolog.command.")
print("Confirmed that Horolog can reach Ollama · "+model)
"""
            cli(
                "docker",
                "compose",
                "exec",
                "-T",
                "api",
                "python",
                "-",
                input=code.encode(),
            )
    else:
        print("Using the model provider configured in .env.")


if __name__ == "__main__":
    try:
        main()
    except (RuntimeError, subprocess.CalledProcessError, OSError) as exc:
        sys.exit(f"Ollama startup check failed. {exc}")
