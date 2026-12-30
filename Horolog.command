#!/bin/bash
# Local macOS launcher. Double-click or run from Terminal with --help.
set -euo pipefail
umask 077
export PATH="/opt/homebrew/bin:/usr/local/bin:/Applications/Docker.app/Contents/Resources/bin:$PATH"
launch_directory=$PWD
cd "$(dirname "$0")"
case "${1:-}" in
  --help)
    echo "Horolog.command [--check | --google CLIENT_JSON | --model | --stop]"
    echo "Starts the planner with your configured model. --model does the same."
    exit 0 ;;
  --google) [[ $# == 2 ]] || { echo "Provide the path to the downloaded Google web client JSON."; exit 2; } ;;
  ""|--check|--model|--stop) ;;
  *) echo "See --help for options."; exit 2 ;;
esac

if [[ ! -f .env && ! -e .secrets ]]; then
  python3 scripts/init-home.py
fi
for file in .env .secrets/login .secrets/token.key .secrets/auth.sha256; do
  [[ -f "$file" ]] || { echo "Incomplete setup. Restore the missing $file before continuing."; exit 1; }
done
# Never send calendar secrets to a remote Docker context.
if [[ -n "${DOCKER_HOST:-}" ]] || [[ "$(docker context inspect --format '{{.Endpoints.docker.Host}}')" != unix://* ]]; then
  echo "Select a local Docker Desktop context and unset DOCKER_HOST."
  exit 1
fi
if [[ "${1:-}" == --google ]]; then
  source_file=$2
  [[ "$source_file" = /* ]] || source_file="$launch_directory/$source_file"
  python3 scripts/configure-google.py "$source_file"
fi
python3 scripts/check-compose.py
[[ "${1:-}" != --check ]] || exit 0
if ! docker info >/dev/null 2>&1; then
  echo "Starting Docker Desktop. Complete any prompts in Docker Desktop."
  docker desktop start --timeout 120
fi
docker info >/dev/null
if [[ "${1:-}" == --stop ]]; then
  docker compose stop
  exit 0
fi
python3 scripts/local-ai.py
docker compose build api web
docker compose up -d --wait --wait-timeout 180 db
docker compose up -d --no-deps --wait --wait-timeout 180 api
docker compose up -d --no-deps --wait --wait-timeout 180 web
python3 scripts/smoke-home.py
python3 scripts/local-ai.py --verify
echo "Open http://localhost:3000/planner. Your private owner login is in $PWD/.secrets/login."
echo "Use ./Horolog.command --stop to stop the stack without deleting data."
open 'http://localhost:3000/planner'
