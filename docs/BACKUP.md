# Backup and restore

The home stack uses PostgreSQL. Its dump includes personal events and encrypted OAuth tokens. Use an age recipient whose private identity is stored off the server. Set restrictive permissions on the backup directory. Never store the token key in the database backup.

```bash
bash scripts/backup-home.sh age1YOUR_PUBLIC_RECIPIENT /private/backups/calendar.dump.age
```

Test restoration in a **separate** fresh checkout with a different Compose project and an empty database. Preserve the matching original token key separately for any eventual use of the restore. Keep the API and sync workers stopped while checking a backup.

```bash
set -o pipefail
docker compose -p horolog-restore up -d --wait db
age -d -i /secure/age-identity /private/backups/calendar.dump.age | \
  docker compose -p horolog-restore exec -T db pg_restore --exit-on-error \
    --no-owner --single-transaction -U horolog -d horolog
docker compose -p horolog-restore exec -T db psql -U horolog -d horolog -c '\dt'
```

For development with SQLite, stop the app and encrypt the database with age before copying it elsewhere. Do not overwrite a working database during restore testing. Follow [the home setup](HOME.md) for credential and upgrade handling.
