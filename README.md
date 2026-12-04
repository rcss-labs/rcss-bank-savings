# Family Bank

Go + PostgreSQL backend. Go code lives in `api/`.

## Pinned versions (looked up 2026-12-04)

| Component | Version |
|---|---|
| Go | 1.27.4 (build image `golang:1.27.4-alpine3.24`) |
| PostgreSQL | `postgres:19.0-alpine3.24` |
| Runtime image | `debian:trixie-20261123-slim` (owner decision, replaces distroless; runs as non-root UID 10001) |
| pgx | v5.13.0 |
| golang.org/x/crypto | v0.59.0 (added when first used) |

## Development

- `cp .env.example .env` and set `POSTGRES_PASSWORD` (`.env` is git-ignored).
- `make test` starts the shared test database (`bank-test` compose project, host port 55442) and runs the Go tests.
- `make up` / `make down` run the main stack; `GET http://localhost:8080/api/v1/health`.
- Never run `make test-db-down` while other worktrees are testing.
