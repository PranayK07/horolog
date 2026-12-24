#!/usr/bin/env bash
# Usage: scripts/backup-home.sh age1... /private/backups/calendar.dump.age
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
if [[ $# -ne 2 || $1 != age1* || $2 != /*.age || -e $2 ]]; then
  echo 'Provide an age public recipient and a new absolute output path ending in .age.' >&2
  exit 2
fi
command -v age >/dev/null
tmp=$(mktemp "$2.XXXXXXXX")
trap 'rm -f "$tmp"' EXIT
docker compose exec -T db pg_dump -Fc --no-owner -U horolog horolog | age -r "$1" > "$tmp"
ln "$tmp" "$2"
