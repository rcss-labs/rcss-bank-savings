# Family Bank

Go + PostgreSQL backend. Go code lives in `api/`. The React web app lives in `web/`.

## Pinned versions (looked up 2026-12-04)

| Component | Version |
|---|---|
| Go | 1.27.4 (build image `golang:1.27.4-alpine3.24`) |
| PostgreSQL | `postgres:19.0-alpine3.24` |
| Runtime image | `debian:trixie-20261123-slim` (owner decision, replaces distroless; runs as non-root UID 10001) |
| Node (web build image) | `node:26.14.0-alpine3.24` |
| nginx (web runtime image) | `nginx:1.30.8-alpine3.24` (runs as the non-root `nginx` user, uid 101) |
| Backup image | `postgres:19.0-alpine3.24` plus bash (same as `db`; runs as non-root UID 70) |
| pgx | v5.13.0 |
| golang.org/x/crypto | v0.59.0 |

## Web app versions (looked up on npm 2026-12-04, pinned exactly in `web/package.json`)

Node 26.14.0 (`web/.nvmrc`). Every package is the newest stable release on the lookup date; TypeScript 7 and Vite 8 worked together with Vitest 5, so no package fell back a major.

| Package | Version |
|---|---|
| react, react-dom | 19.3.1 |
| typescript | 7.0.2 |
| vite | 8.4.1 |
| @vitejs/plugin-react | 6.3.1 |
| vitest | 5.1.2 |
| jsdom | 31.0.1 |
| @testing-library/react | 16.3.3 |
| @testing-library/dom | 10.4.2 |
| @testing-library/user-event | 14.6.14 |
| @testing-library/jest-dom | 8.0.0 |
| @playwright/test | 1.65.2 |
| @biomejs/biome | 2.6.10 |
| @types/react / @types/react-dom / @types/node | 19.3.3 / 19.3.0 / 26.6.11 |

Make targets (run from the repository root): `make web-install` (`npm ci`), `make web-lint`, `make web-test`, `make web-build`, `make e2e`. Inside `web/`: `npm run dev` (proxies `/api` to `VITE_API_TARGET`, default `http://127.0.0.1:8080`), `typecheck`, `format`, `test:watch`, `e2e` (needs a running stack; use `make e2e`).

## End-to-end tests

`make e2e` runs the real stack (the real images and nginx, nothing mocked; `compose.e2e.yaml` gives `db` an in-memory data directory, publishes `web` on `127.0.0.1:${E2E_PORT}` only and keeps `backup` off) and drives it with Playwright (`web/e2e/`). It brings the stack up and waits for health, installs the Playwright browsers if missing (`npx playwright install chromium webkit`), runs `playwright test`, always removes the stack with its volumes afterwards, and exits with Playwright's exit code. `make test-all` runs `test`, `web-lint`, `web-test`, `web-build` and `e2e`.

- `E2E_PROJECT` (default `bank-e2e`) names the compose project and `E2E_PORT` (default `58080`) the host port, so two worktrees can run at once, for example `E2E_PROJECT=bank-e2e-b E2E_PORT=58081 make e2e`. Neither touches the Go test database (`bank-test`).
- Once per run `web/e2e/global-setup.ts` seeds the bank: the first parent through `bank create-parent`, two parents and, for each of the four projects (`phone-he`, `phone-en`, `desktop-he`, `desktop-en`), a kid and an extra `fresh-...` kid whose temporary password is untouched, and the plan types Pocket and Gift, all through the API. Past history cannot be made through the API (plans open today), so `web/e2e/seed/history.sql` inserts it (a 5-month goal plan, a 14-month plan past its term, and a Gift plan with a 100-character name), with dates computed from today. `web/e2e/seed/rewards.sql` runs right after it and adds, for each project's kid, an extra pocket-money deposit of 1500 on the 2nd of each of the last five months (3500 a month with `history.sql`'s 2000) a second goal plan (30000, "Camera savings", 3000 on the 1st of each month) whose goal is within reach at the seeded pace, so the goal forecast is tested in both its branches (on the 90000 plan it says the goal is out of reach, on the 30000 plan it names a date and what a little more would do), and one streak rule "3500 a month for 3 months pays 1000, repeating" limited to that kid and counting from six months back (one completion and a run of 2, which the seed checks). The api is then restarted so its start-up interest job credits every missed month and matures the old plan; the seed fails with a clear message if that did not happen, or if the same restart did not close the past months into a waiting streak award (reason `monthly_limit`, since the default limit is 0) and at least one monthly recap for every project kid. Tests therefore compare the page with figures read from the API, never with fixed amounts.
- The seeded accounts and passwords are throw-away values in `web/e2e/seed/seed.ts`.
- `phone-he-webkit` runs only the tests tagged `@smoke`, in WebKit.
- To rerun specs against a stack that is already up and seeded, set `E2E_REUSE_SEED=1` (the seed cannot run twice; the `fresh-...` test needs a new stack).
- What the specs cover (each runs in all four projects, so phone and desktop in Hebrew and English; the `@smoke` ones also in WebKit):
  - `auth`, `kid`, `access`: sign-in, the forced password choice, the kid's home and plan screens, and who may open what.
  - `parent-setup`: adding a kid who must choose a password, resetting a kid's password, creating, editing and stopping a plan type, opening a plan with one adjusted term, deactivating and reactivating a kid, and changing and restoring the kids' and the parents' password policies.
  - `parent-money`: a deposit (preview, cap, kid's view), a deposit refused above the cap, an early withdrawal and its reversal, a rollover with the tax waived, a payout that closes the plan, a double-tapped confirm and a backdated deposit. A tap is used on phones and the keyboard on desktops.
  - `parent-reports`: the overview's minimum flag and ready-to-collect list, the liability totals against the plan rows, the kid settings, and the refusal to deactivate yourself. The money specs pay the matured plan out, so this spec reverses that payout first, as a parent would.
  - `rewards-kid` (spec sections 7 and 8, the kid's side): the monthly recap that opens once on the first visit and then only in the list of past recaps, the streak with months in a row and what this month still needs, a waiting bonus shown as waiting, the goal forecast, the "money worked for you" card, the Home strip, the what-if simulator (moved by touch on phones and by keyboard on desktops, every request a GET, nothing saved) and a hidden achievement that appears only after a parent awards it. Unseen recaps open a modal dialog on Home, which would block every other test, so the shared `page` fixture shows the page the recaps as already seen (`showRecaps` in `web/e2e/helpers/fixtures.ts`; the server's records are untouched) and the recap test turns that off. When a kid has no unseen recap left (the WebKit smoke run shares the `phone-he` kid), the recap test runs one psql `UPDATE monthly_recaps SET seen_at = NULL` for that kid, because nothing in the api can bring a recap back. The two files depend on order: `rewards-kid` reads the seeded streak award while it still waits, and `rewards-parent` is what approves it, so `rewards-kid` must run first (it does, files run in name order with one worker); if `rewards-parent` has already paid it, the kid's waiting-bonus test fails.
  - `rewards-parent` (spec sections 7 and 8, the parent's side): approving the seeded waiting bonus (overview card gone, a `bonus` entry on the plan, the kid sees it paid), a monthly limit and a feature switched off for one kid and for the whole bank (and back), a streak rule at the kid's minimum refused in words and one above it created, a parent-decided challenge created and marked done, a hidden parent-awarded achievement with an icon awarded, a bonus recorded by hand from the plan screen, the liability bonus figures against the API, and a created bonus declined (the kid still sees the award, marked not paid). The specs restore what they change.
  - `requests` (the deposit-request spec): a kid asks from the reminder card (prefilled form, the request shown as waiting, the card saying waiting, the balance unchanged), a parent approves it as asked (the overview row with the note and the approve-by marker, an approve screen with nothing to edit and the API's dry-run balance, the balance and "saved this month of the minimum" equal to the API, the kid sees "Deposited" and no reminder), a decline with a reason and a second ask, a kid cancelling, the cap hint and the refusal of a larger amount, "hasn't asked yet" and its name going, requests switched off for one kid (button and card gone, a waiting request still approvable) and back on, an on-time achievement and an ask-every-month challenge created (the second refused for a period with no full month), and the parent plan screen's waiting request. Each spec makes a kid of its own with one Pocket plan, so the seeded kids' figures do not move. `global-setup.ts` sets the bank's `reminder_start_day` to 1 so the reminder card does not depend on the day of the run.
  - `parity` (spec section 7): for every screen of both roles (about 36 routes, the reward screens, the bonus form, the kid's ask form and the parent's approve screen among them, with ids from the seed; one waiting request is made through the kid's API first, so the overview, the plan screens and the Rewards screen are swept with a request on them) the same links and buttons and the same amounts and dates at 360 px and 1280 px, no sideways scroll at 360 px and at 720, 820 and 1023 px, every control at least 44 px, one `h1` and the right direction, keyboard reach and no focus trap, and no request to another origin. Phone and desktop are compared in one browser, one after the other, rather than across projects, because all projects share one database and change it between sweeps. A screen with sections (the parent's Rewards) reaches them by a tab bar on a desktop and by a select on a phone; the sweep lists them as `section: <tab>` so the two are compared as the same choices. On a phone the money forms replace the bottom navigation with the confirm bar by design, so navigation is not compared on those screens.
- Wall-clock time of `make e2e` on a developer laptop with warm Docker image caches: about 16 minutes (16.4 minutes on the last run: 291 tests passed and 10 skipped, the skips being the phone/desktop-only variants). The `parity` sweeps (cached per project) are the longest part. The other suites are fast: Go tests, then `npm test` about 10 s, lint and build under a minute. `make test-all` is their sum, about 16 minutes (the Go tests add a few minutes when the test database is warm). The first run after a fresh checkout also downloads the browsers and builds the images.
- Running the whole suite against a reused stack (`E2E_REUSE_SEED=1`) works only once: the money specs spend the seeded plans.

## Development

- `cp .env.example .env` and set `POSTGRES_PASSWORD` (`.env` is git-ignored).
- `make test` starts the shared test database (`bank-test` compose project, host port 55442) and runs the Go tests.
- `make up` / `make down` run the main stack; the app is at `http://localhost:8080` and `GET http://localhost:8080/api/v1/health` goes through nginx to the api.
- `make dev-api` starts `db` and `api` with the api published on `127.0.0.1:8080` only (`compose.dev.yaml`), for `npm run dev` in `web/`.
- `make web-image-test` checks a running stack's web service (routing, caching, security headers); it uses `WEB_PORT` (default 8080); set `WEB_COMPOSE_PROJECT=<project>` to also check that `web` cannot resolve `db`.
- Never run `make test-db-down` while other worktrees are testing.

## API notes

- Money POSTs (`POST /plans`, deposits, withdrawals, payouts, rollovers, `POST /entries/{id}/reversal`) accept an optional `Idempotency-Key` header, 8 to 64 characters of `A-Z a-z 0-9 _ -`. Retrying the same request with the same key returns the first answer (with `Idempotency-Replayed: true`) and records nothing twice. The same key on a different request is 409 `idempotency_key_reused`; a retry while the first is still running is 409 `request_in_progress`. Keys are per user, kept for 24 hours, ignored on dry runs, and freed when the request fails.

## Rewards

### What the engine does and when

- **Streaks, challenges, achievements, bonuses.** A streak rule pays a bonus when a kid's net deposits reach an amount in each of N calendar months in a row (optionally repeating). A challenge is a dated goal with a bonus; an achievement is a badge with an optional bonus. Everything a kid earns becomes an *award*; its bonus is a `bonus` ledger entry in one of the kid's plans, so it earns interest from its date like any deposit.
- **When it runs.** Streaks are settled when a month closes: the nightly interest job closes a kid's finished months, writes the monthly recap, and settles streak awards for them. A month also closes on the first ledger change after its interest is in, without waiting for the job. Challenges and achievements are re-checked after every ledger change (a deposit, a withdrawal, a reversal), so a challenge completes on the deposit that reaches its target, on that day. Running the job again changes nothing.
- **Nothing is paid until a limit is set.** The default monthly bonus limit is 0. Until a parent sets a limit (bank-wide default or per kid in `Rewards > Settings`, `PUT /api/v1/rewards/settings` and `PUT /api/v1/rewards/settings/kids/{id}`), every automatic bonus waits for a decision. Automatic payments never take a kid past their limit in one calendar month; a parent's manual payment is never refused for the limit, but it counts toward that month's total, so it can use up room the payer would otherwise have.
- **Starter rules are ordinary rows.** A fresh database holds two streak rules and seven achievements (in Hebrew, all kids, none paying until a limit is set). Edit or delete them like anything a parent made; deleting is a soft delete, so what a kid already earned stays on record.
- **Earned rewards are never taken away.** A month below the amount resets the running streak but removes nothing; reversing a bonus entry reverses the money, not the award.

### Approving, declining and placing awards

- A waiting award (reason `monthly_limit`, or `no_plan` when the kid has no plan that can take it) shows on the parent overview and in `GET /api/v1/rewards/awards?status=waiting`.
- **Approve:** `POST /api/v1/rewards/awards/{id}/approve` pays it past the limit into the award's own plan. To place it elsewhere, send `{"plan_id": <id>}`: the plan must be that kid's own, active and not matured. A `no_plan` award has no plan of its own, so approving it needs a `plan_id` naming an active plan of that kid; without one the answer is 400 `invalid_input`. If the award's own plan has matured or closed, approving it without a new `plan_id` answers 409 `plan_not_active`. **Decline:** `POST /api/v1/rewards/awards/{id}/decline` closes it without paying; the reward itself stays earned.
- **Waiting awards are never retried automatically.** Neither the job nor a later deposit pays a waiting award; approve it or decline it.
- **Pay by hand:** `POST /api/v1/plans/{id}/bonuses` with `{"amount_agorot", "note"}` records a bonus directly; `?dry_run=true` shows the effect without saving.
- **Decide by hand:** a `parent_decides` challenge is completed per kid with `POST /api/v1/rewards/challenges/{id}/completions`; a `parent_awarded` achievement is granted with `POST /api/v1/rewards/achievements/{id}/grants`. Both honour the same gates as the engine (below).

### Per-kid switches

Each kid has eight switches under `Rewards > Settings`: `streaks`, `challenges`, `achievements`, `forecast`, `simulator`, `earnings`, `recap` and `requests`, plus their own monthly bonus limit. A switch that is off hides that part from the kid and stops its awards.

### Behaviour worth knowing when something looks odd

- **Nothing was paid?** Check, in order: the kid's monthly limit (0 means every award waits), the kid's switches above, whether the kid is active, whether the rule or challenge is active and applies to that kid, and whether the kid has an active plan that can take the bonus.

- **Inactive kids.** An inactive kid has streaks off: their months still close and their runs reset, but no streak, challenge or achievement awards are made and no recap is written. Reactivating a kid does not pay a backlog. Their rewards view reports streaks, challenges and achievements as off. Inactive kids stay on the liability's bonus section only while they still have paid or waiting bonuses.
- **Gates on parent actions.** Granting an achievement or completing a challenge by hand obeys the engine's gates: with the feature switched off it answers 409 `feature_disabled`; with the definition inactive or the kid inactive it answers 409 `conflict`. Switch the feature on (or reactivate) first.
- **Earned rewards stay visible.** A kid keeps seeing what they earned after a parent deactivates or deletes the rule, challenge or achievement it came from. Only unearned items disappear (and a hidden achievement is shown only to a kid who has earned it).
- **Ended `parent_decides` challenges.** A challenge nobody decided before its end date stops counting as a "possible" bonus in the liability forecast (otherwise it would inflate the figure for ever), but a parent can still complete it late and the award is paid as usual.
- **Per-kid lock.** Every operation that can pay or settle for a kid (an approval, a manual bonus, the nightly job, a deposit's reward check) takes a PostgreSQL advisory lock on that kid (`pg_advisory_xact_lock(7301, kid_id)`) after the plan row. Two requests for the same kid therefore queue instead of paying twice; if one hangs, look for a long-running transaction on that kid (`pg_locks` with `classid = 7301`).

## Deposit requests

- **What a request is.** A kid asks to deposit into one of their own plans (`POST /api/v1/deposit-requests`: plan, amount, a source of `pocket_money` or `external`, optional note). A request never moves money: balances, caps used and the overview's pocket money stay as they were until a parent approves it. The ask is refused (409 `request_exceeds_cap`) when it, together with that plan's own pending requests, would pass the plan's monthly or total cap. A kid can cancel their own pending request (`POST /api/v1/deposit-requests/{id}/cancel`); a parent can neither create nor cancel one.
- **Approving and declining.** A parent sees every request in `GET /api/v1/deposit-requests`. `POST /api/v1/deposit-requests/{id}/approve` records an ordinary deposit with the requested plan, amount and source, dated the day of approval (not the day of the request), and answers exactly like a plain deposit. The usual caps and reward checks apply, so an approval can be refused and leave the request pending. `POST /api/v1/deposit-requests/{id}/decline` takes an optional reason (up to 200 characters) that the kid sees in their list. Both are audited (`deposit_request.approve`, `deposit_request.decline`). If a parent later reverses the deposit, the request stays `deposited` and is flagged `deposit_reversed`.
- **Expiry.** A pending request expires when its plan matures or closes; nothing else expires it.
- **The reminder** (`GET /api/v1/kids/{id}/reminder`, computed on read, only about the monthly minimum). It needs the `requests` switch on for the bank and the kid, an active kid, an effectively active plan that accepts pocket money, and today at or after the bank's `reminder_start_day` (1 to 28, default 15). Let remaining be the kid's minimum saving minus this month's net pocket money deposits, and pending the kid's pending pocket-money requests on still-active plans (external requests do not count). Nothing shows when remaining is 0 or less. State `ask` (amount remaining minus pending) shows while pending does not cover remaining; `waiting` (amount pending) shows when it does. When the minimum is 0 the state is `plain`: it shows until the kid has deposited or asked anything this month. Urgency grows as the month ends.
- **`hasnt_asked`** on the parent overview is true for an active kid with requests on, from the reminder start day, who has an effectively active plan that accepts pocket money or external money and, this month, no pending request on a still-active plan and no deposited request whose deposit is dated this month and not reversed.
- **The `requests` switch.** It is both a bank switch and a kid switch (the kid is on only when both are). Off, a kid cannot create requests, has no reminder, and request rewards are hidden and not awarded; a parent can still approve or decline existing requests, and a kid can still cancel.
- **Request rewards.** Only deposited, non-reversed requests count. Two starter achievements ship with Hebrew names and bonus 0 (nothing pays until a parent sets a bonus and a monthly limit): "בקשה ראשונה" (`requests_deposited`, the first approved request) and "בזמן ×3" (`requests_on_time`, a request made by the 20th in three different months). The challenge kind `requests_every_month` (a request by a chosen day in every month of its period) counts full calendar months only, and a challenge whose period holds no full month is refused when saved.

## Environment variables

`POSTGRES_*`, `COOKIE_SECURE`, `WEB_PORT` and `BACKUP_KEEP_DAYS` are set in `.env` (see `.env.example`) and passed on by `compose.yaml`. `LISTEN_ADDR` and `TIMEZONE` are read by the api only; compose does not set them, so the defaults apply unless you add them to the `api` service.

| Variable | Read by | Default | Meaning |
|---|---|---|---|
| `POSTGRES_DB` | compose (`db`, `api`, `backup`) | `bank` | Database name. |
| `POSTGRES_USER` | compose (`db`, `api`, `backup`) | `bank` | Database user. |
| `POSTGRES_PASSWORD` | compose (`db`, `api`, `backup`) | required | Database password; embedded in `DATABASE_URL`, so keep it URL-safe. |
| `DATABASE_URL` | api (`config.Load`) | required | PostgreSQL connection URL; compose builds it from the three `POSTGRES_*` values. |
| `LISTEN_ADDR` | api (`config.Load`) | `:8080` | Address the api listens on inside its container. |
| `TIMEZONE` | api (`config.Load`) | `Asia/Jerusalem` | Time zone for calendar dates and the nightly interest run. |
| `COOKIE_SECURE` | api (`config.Load`), compose | `false` | Set `true` behind HTTPS so the session cookie is marked `Secure`. |
| `WEB_PORT` | compose (`web`) | `8080` | Host port the app is published on. |
| `BACKUP_KEEP_DAYS` | backup (`backup.sh`), compose | `30` | Days of dumps to keep; a whole number, 1 or more (anything else stops the container at start-up). |

## Runbook

### First start

1. `cp .env.example .env` and set `POSTGRES_PASSWORD` (URL-safe: it is embedded in `DATABASE_URL`).
2. `mkdir -p backups`. The backup container runs as UID 70 (`postgres`); on Linux hosts run `sudo chown 70 backups` so it can write there.
3. `docker compose up -d --build --wait` starts `db`, `api`, `web` and `backup`; all four must report healthy (`docker compose ps`). The app is then at `http://<host>:8080` (or `WEB_PORT`).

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

Networks: `data` (db, api, backup) and `app` (api, web) are internal-only (no outbound route), so `web` cannot reach the database and `backup` cannot reach `web` (it shares `data` with the api, as the spec allows). Only `web` also joins the normal `public` network, and it is the only service that publishes a port (`WEB_PORT`, default 8080, on all host interfaces). The api is reachable from `web` only; nginx forwards `/api/` to it. All services have CPU and memory limits and `restart: unless-stopped`; `api`, `web` and `backup` run with a read-only root filesystem and all capabilities dropped; `web` runs as uid 101 with `/tmp` as tmpfs and sets a strict Content-Security-Policy plus the usual hardening headers on every response.

### HTTPS

The app is served over plain HTTP on the home network, so nginx sends no `Strict-Transport-Security` header. When you put an HTTPS proxy in front, set `COOKIE_SECURE=true` in `.env` (so the session cookie is `Secure`) and add HSTS at that proxy.

nginx sets `X-Forwarded-Proto` from its own connection, so the api always sees `http`. A future HTTPS proxy in front must terminate TLS and handle (or pass through) that header deliberately.
