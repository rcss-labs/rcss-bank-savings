# Family Bank

Go + PostgreSQL backend. Go code lives in `api/`.

## Pinned versions (looked up 2026-12-04)

| Component | Version |
|---|---|
| Go | 1.27.4 (build image `golang:1.27.4-alpine3.24`) |
| PostgreSQL | `postgres:19.0-alpine3.24` |
| Runtime image | `debian:trixie-20261123-slim` (owner decision, replaces distroless; runs as non-root UID 10001) |
| Backup image | `postgres:19.0-alpine3.24` plus bash (same as `db`; runs as non-root UID 70) |
| pgx | v5.13.0 |
| golang.org/x/crypto | v0.59.0 |

## Development

- `cp .env.example .env` and set `POSTGRES_PASSWORD` (`.env` is git-ignored).
- `make test` starts the shared test database (`bank-test` compose project, host port 55442) and runs the Go tests.
- `make up` / `make down` run the main stack; `GET http://localhost:8080/api/v1/health`.
- Never run `make test-db-down` while other worktrees are testing.

## Environment variables

`POSTGRES_*`, `COOKIE_SECURE` and `BACKUP_KEEP_DAYS` are set in `.env` (see `.env.example`) and passed on by `compose.yaml`. `LISTEN_ADDR` and `TIMEZONE` are read by the api only; compose does not set them, so the defaults apply unless you add them to the `api` service.

| Variable | Read by | Default | Meaning |
|---|---|---|---|
| `POSTGRES_DB` | compose (`db`, `api`, `backup`) | `bank` | Database name. |
| `POSTGRES_USER` | compose (`db`, `api`, `backup`) | `bank` | Database user. |
| `POSTGRES_PASSWORD` | compose (`db`, `api`, `backup`) | required | Database password; embedded in `DATABASE_URL`, so keep it URL-safe. |
| `DATABASE_URL` | api (`config.Load`) | required | PostgreSQL connection URL; compose builds it from the three `POSTGRES_*` values. |
| `LISTEN_ADDR` | api (`config.Load`) | `:8080` | Address the api listens on inside its container. |
| `TIMEZONE` | api (`config.Load`) | `Asia/Jerusalem` | Time zone for calendar dates and the nightly interest run. |
| `COOKIE_SECURE` | api (`config.Load`), compose | `false` | Set `true` behind HTTPS so the session cookie is marked `Secure`. |
| `BACKUP_KEEP_DAYS` | backup (`backup.sh`), compose | `30` | Days of dumps to keep; a whole number, 1 or more (anything else stops the container at start-up). |

## Runbook

### First start

1. `cp .env.example .env` and set `POSTGRES_PASSWORD` (URL-safe: it is embedded in `DATABASE_URL`).
2. `mkdir -p backups`. The backup container runs as UID 70 (`postgres`); on Linux hosts run `sudo chown 70 backups` so it can write there.
3. `docker compose up -d --build --wait` starts `db`, `api` and `backup`; all three must report healthy (`docker compose ps`).

### Create the first parent

The binary is installed at `/usr/local/bin/bank` in the api image (it is also the entrypoint), so:

    echo '<password>' | docker compose exec -T api bank create-parent --username admin --display-name Admin

### Backups

- The `backup` service writes `./backups/bank-YYYY-MM-DD.dump` (custom format) every night at 02:30 Asia/Jerusalem and deletes dumps older than `BACKUP_KEEP_DAYS` (default 30).
- Take one now: `docker compose exec backup /backup.sh --once`. Usage: `docker compose exec backup /backup.sh --help`.
- Its healthcheck fails when the newest dump is more than 26 hours old.
- Copy `./backups` off the machine regularly; it is the only copy outside the database volume.

### Restore a backup into a fresh database

    docker compose exec -T db sh -c 'createdb -U "$POSTGRES_USER" restore_check'
    docker compose exec -T backup sh -c 'pg_restore --no-owner -d restore_check /backups/bank-YYYY-MM-DD.dump'
    docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d restore_check -Atc "select count(*) from schema_migrations"'

Compare that count with the same query against the live database (`-d "$POSTGRES_DB"`). Drop the scratch database with `dropdb` when done.
To replace the live data, stop the api (`docker compose stop api`), restore into a new database as above, then swap names (`ALTER DATABASE ... RENAME`) or point `POSTGRES_DB` at it, and start the api again.

### Upgrade

1. Take a backup first: `docker compose exec backup /backup.sh --once` (migrations run on start and are irreversible).
2. `git pull`.
3. `docker compose up -d --build --wait`.
A new PostgreSQL major version needs dump and restore into a fresh volume; it is not an in-place bump of the image tag.

The backup image is single-stage on purpose: it is the pinned PostgreSQL image plus bash, and a build stage would add nothing.

### Hardening

`db` and `backup` sit on an internal-only network (no outbound route); `db` publishes no port. `api` is on that network plus a normal one for its published port: until plan 2 adds the `web` service, `api` publishes 8080 on all host interfaces, so anyone who can reach the host can reach the API. All services have CPU and memory limits and `restart: unless-stopped`; `api` and `backup` run with a read-only root filesystem and all capabilities dropped.
