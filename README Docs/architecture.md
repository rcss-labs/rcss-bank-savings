# Architecture

## Services

```
 browser ──HTTP──> web (nginx, :8080) ──/api/──> api (Go, :8080) ──> db (PostgreSQL)
                                                        backup (pg_dump) ──> db
```

| Service | Image | Role |
|---|---|---|
| `web` | nginx with the built React app | Serves the single-page app, forwards `/api/` to the api, answers `/healthz` itself. The only service that publishes a port. |
| `api` | Go binary on a Debian slim base | The whole backend: HTTP API, sessions, money rules, the nightly interest job and the reward engine. Runs database migrations on start. Also offers `bank create-parent` and `bank healthcheck`. |
| `db` | PostgreSQL | Stores everything. Data in the `db-data` volume. |
| `backup` | PostgreSQL image plus bash | Nightly `pg_dump` into `./backups` with retention. See [Backups](backups.md). |

The api has one Go module (`api/`): `cmd/bank` is the entry point, `internal/httpapi` the handlers and middleware,
`internal/service` the business rules, `internal/store` the SQL, and small pure packages for the arithmetic
(`money`, `interest`, `takeout`, `projection`, `insight`, `calendar`) and the rewards rules (`rewards`). The web app
(`web/src`) is organised by feature: each folder under `features/` holds a screen, its tests and a `messages.ts` with
the Hebrew and English copy.

## Networks

- `data` (internal): `db`, `api`, `backup`. No route to the outside, and `web` is not on it, so it cannot reach the
  database.
- `app` (internal): `api` and `web`. No route to the outside, and `db` and `backup` are not on it.
- `public` (normal bridge): only `web`, so that its published port works.

## Hardening already in the compose file

- `api`, `web` and `backup` run with a read-only root filesystem, all Linux capabilities dropped and
  `no-new-privileges`. `web` and `backup` get a `/tmp` tmpfs.
- Containers run as non-root users: api uid 10001, web uid 101 (nginx), backup uid 70 (postgres).
- CPU and memory limits on every service and `restart: unless-stopped`.
- Every service carries the labels `app`, `env` and `owner`.
- Health checks on all services; `web` waits for a healthy `api`, which waits for a healthy `db`.
- The api drains in-flight requests for 20 seconds on shutdown (`stop_grace_period: 30s`).
- nginx sends a strict Content-Security-Policy, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: no-referrer`, a same-origin opener policy and a restrictive permissions policy on every
  response, and hides its version.
- Application side: passwords hashed with argon2id, a configurable password policy, lock after failed sign-ins,
  session cookie `HttpOnly` and `SameSite=Strict` (and `Secure` when `COOKIE_SECURE=true`), idle session timeouts
  (24 hours for parents, 30 days for kids), a JSON-only rule for state-changing requests as a CSRF guard, and an
  audit log of money and account changes.

## Data model basics

Amounts are stored as whole **agorot** (hundredths of a shekel) in `bigint` columns, and rates as **basis points**
(`bp`, 10000 is 100%). There is no floating-point money. Dates that matter to the bank (when something counts) use the
bank's calendar time zone.

- `users`: parents and kids (`role`), with the password hash, `must_change_password`, language (`he` or `en`), a
  kid's monthly pocket money and minimum saving, and the lock state. `password_policies` holds the two policies and
  `sessions` the signed-in sessions (stored as token hashes).
- `plan_types`: templates (rates, term, deposit sources, caps, withdrawal rule `locked`, `penalty` or `free`,
  penalty months, tax rate, goal or long-term, offered or not).
- `plans`: one per kid. It copies the terms from the plan type when it opens (so later edits to the type do not
  affect it), plus the goal, an optional stamp (`emblem`, null means automatic), the opening, bonus-end and maturity dates and the status (`active`, `matured`,
  `closed`).
- `ledger_entries`: the single source of truth for money. Every deposit, interest credit, bonus, withdrawal,
  penalty, tax, payout and reversal is a row. The table is **append-only**: database triggers reject updates, deletes
  and truncation. A mistake is corrected by a `reversal` row, and the view `ledger_entries_live` shows the entries
  that still count. A balance is the sum of live entries.
- Interest is computed from each day's closing balance, using the monthly rate equivalent to the yearly rate, and
  credited as one `interest` row per plan per month (a unique index prevents a second one). The api runs the job at
  start-up and then every night at 00:10; running it again changes nothing.
- Rewards: `reward_settings`, `streak_rules`, `streak_progress`, `challenges`, `achievements`, `awards` (each earned
  reward and its bonus status), `kid_months` and `monthly_recaps`. A paid bonus is a `bonus` ledger entry.
- `deposit_requests`: a kid's asks. A request moves no money until a parent approves it.
- `idempotency_keys`: lets a retried money request return the first answer instead of recording twice
  (see [Development](development.md)).
- `audit_log`: who did what, when.

Schema changes are plain SQL files in `api/internal/db/migrations/`, applied in order when the api starts.
