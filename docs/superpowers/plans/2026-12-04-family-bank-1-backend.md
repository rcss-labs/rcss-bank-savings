# Family Bank — Plan 1 of 3: Backend Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Go backend and PostgreSQL database, run by Docker Compose, that implements the whole bank through a JSON API: sign-in, people, plan types, plans, the ledger, interest, tax, and the parent and kid reports.

**Architecture:** One Go binary (`bank`) with pure calculation packages (money, calendar, interest, take-out split, projection, password policy) under a service layer that enforces every money rule inside one database transaction, a thin `net/http` API on top, and an in-process daily job that credits interest. PostgreSQL is the only store; the ledger table is append-only at the database level.

**Tech Stack:** Go 1.27.4, standard-library `net/http` router, `database/sql` with `github.com/jackc/pgx/v5` v5.13.0 (stdlib driver), `golang.org/x/crypto` v0.59.0 (argon2id), PostgreSQL 19.0, Docker Compose.

**Spec:** `docs/superpowers/specs/2026-12-04-family-bank-design.md`. Read it before any task. Where this plan and the spec disagree, stop and ask.

## The three plans

| Plan | Delivers | Status |
|---|---|---|
| 1. Backend (this file) | API, database, interest job, backups, Compose for `api`, `db`, `backup` | ready |
| 2. Web app | React app (Hebrew and English, desktop and mobile parity), `web` nginx service, end-to-end tests. Starts with screen mockups for the owner's approval | to be written after plan 1 |
| 3. Gamification | Spec section 8: streak rules, challenges, achievements, bonuses, forecast, simulator, recap, in backend and web | to be written after plan 2 |

Plan 1 already reserves what plan 3 needs in the ledger (the `bonus` entry kind and its place in the profit calculation), so plan 3 does not rewrite money rules.

## Library decisions

Scored with TypeSafe Jev (`jev-1.14.0`) against the priorities "few dependencies, low supply-chain risk, long-term low maintenance":

| Decision | Chosen | Probability | Runner-up |
|---|---|---|---|
| HTTP routing | standard library `net/http` | 0.99 | chi 0.01 |
| Database access | `database/sql` with the pgx stdlib driver, hand-written SQL | 0.78 | native pgx 0.18 |
| Migrations | in-house runner of embedded forward-only SQL files | 0.77 | golang-migrate 0.19 |
| PostgreSQL for tests | a Compose-started container, address from an environment variable | 0.98 | testcontainers 0.02 |

Third-party Go modules allowed in this plan: `github.com/jackc/pgx/v5` and `golang.org/x/crypto`, plus whatever they pull in. Adding any other module needs the owner's agreement.

## Global Constraints

- **Latest versions, pinned exactly (owner's decision).** Versions looked up on 2026-12-04: Go 1.27.4, PostgreSQL 19.0, pgx v5.13.0, x/crypto v0.59.0. At the start of execution, look each one up again and use the newest stable release; record the versions used in `README.md`. Never use `latest` as a tag.
- **PostgreSQL 19 is a new major release.** If the driver or a query fails because of it, stop and tell the owner; do not silently drop to 18.
- **Money** is whole agorot in `int64` (`money.Agorot`) everywhere: database, Go, JSON. No floating-point amounts. The only floating-point operation allowed is converting an annual rate to a monthly rate in `money.MonthlyRatePPT`.
- **Rates** (interest and tax) are integers in basis points: 7959 means 79.59%.
- **Dates** are calendar dates in `Asia/Jerusalem`. "Today" always comes from an injected `Clock`, never from `time.Now()` directly.
- **Rounding** is half-up to the agora, done once per calculated amount.
- **The ledger is append-only.** No code path updates or deletes a row of `ledger_entries`.
- **Withdrawals, payouts and rollovers are always effective today.** Only deposits may be backdated. This narrows the spec's general backdating rule; the owner is told at hand-off.
- **Errors** are JSON `{"error":{"code":"<code>","message":"<English text>"}}` with the codes listed in Task 1. The web app translates by code.
- **Access:** a kid session that asks for anything belonging to another kid gets HTTP 404 with code `not_found`, never 403.
- **Docker:** pinned tags, multi-stage builds, non-root user, a `HEALTHCHECK` in every image, CPU and memory limits on every service. No outbound network access is needed at runtime.
- **No secrets in git.** `.env` is ignored; `.env.example` holds names only.
- **Test-first.** Each task writes its tests, sees them fail for the stated reason, then implements. Tests check behaviour through public functions and the HTTP API, not internals.
- **Commits** are conventional (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`) and say why. Work happens on a branch, not on `main`.

## Review Focus

Conditions the spec implies but does not spell out. Each has a named test in the task that owns the code.

1. **Two parents record a deposit into the same plan at the same moment, and together they pass the cap.** Exactly one succeeds. (Task 11, `TestDeposit_ConcurrentDepositsRespectCap`)
2. **The server is off across one or more month ends, or a request arrives minutes after midnight in Israel while UTC is still on the previous day.** Interest is credited for every missed month in order, and "today" is the Israeli date. (Task 3 `TestToday_UsesJerusalemDate`, Task 14 `TestRun_CatchesUpMissedMonths`)
3. **Amounts that are not sane:** zero, negative, a fraction of an agora, or absurdly large. All are refused with `invalid_input`; nothing is written. (Task 11, `TestDeposit_RejectsInvalidAmounts`)
4. **A user is deactivated, or has their password reset, while still signed in.** Their existing sessions stop working at once. A deactivated kid's plans keep earning. (Task 7 `TestSession_RevokedOnDeactivate`, Task 8 `TestResetPassword_RevokesSessions`)
5. **The interest job starts twice at once** (a restart while the daily run is in progress). No month is credited twice and neither run fails. (Task 14, `TestRun_ConcurrentRunsCreditOnce`)

## File Structure

```
compose.yaml                 services: db, api, backup
compose.test.yaml            db-test for the test suite
.env.example  .gitignore  Makefile  README.md
backup/Dockerfile  backup/backup.sh
api/go.mod                   module github.com/rcss-labs/rcss-bank-savings/api
api/Dockerfile
api/cmd/bank/main.go         subcommands: serve, healthcheck, create-parent
api/internal/
  config/      environment parsing
  clock/       Clock interface, real and fixed clocks
  money/       Agorot, rounding, rate conversion
  calendar/    Date, month arithmetic, Jerusalem "today"
  interest/    month interest calculation (pure)
  takeout/     penalty and tax split (pure)
  projection/  future balance projection (pure)
  password/    policy validation and hashing (pure)
  db/          connection, migrator, migrations/*.sql
  store/       all SQL, one file per table group
  audit/       audit log writer
  service/     auth, people, plantypes, plans, ledger, interestjob, reports
  httpapi/     router, middleware, one handler file per resource
  testutil/    test database and API client helpers
```

Each `service` file owns one resource's rules; each `httpapi` file only decodes, calls a service, and encodes.

---

### Task 1: Project scaffold and health check

**Files:**
- Create: `.gitignore`, `.env.example`, `Makefile`, `README.md`, `compose.yaml`, `compose.test.yaml`
- Create: `api/go.mod`, `api/Dockerfile`, `api/cmd/bank/main.go`
- Create: `api/internal/config/config.go`, `api/internal/clock/clock.go`, `api/internal/httpapi/router.go`, `api/internal/httpapi/errors.go`, `api/internal/httpapi/health.go`
- Test: `api/internal/config/config_test.go`, `api/internal/httpapi/health_test.go`, `api/internal/httpapi/errors_test.go`

**Interfaces — produces:**
- `config.Load(getenv func(string) string) (config.Config, error)` with fields `DatabaseURL string`, `ListenAddr string` (default `:8080`), `CookieSecure bool` (default false), `Timezone string` (default `Asia/Jerusalem`).
- `clock.Clock` interface with `Now() time.Time`; `clock.Real{}`; `clock.Fixed(t time.Time) *clock.FixedClock` with `Set(t time.Time)`.
- `httpapi.WriteError(w http.ResponseWriter, status int, code string, message string)` and `httpapi.WriteJSON(w http.ResponseWriter, status int, v any)`.
- Error codes (constants in `errors.go`): `invalid_input`, `invalid_credentials`, `account_locked`, `password_change_required`, `password_policy_failed`, `unauthenticated`, `forbidden`, `not_found`, `conflict`, `plan_not_active`, `plan_locked`, `source_not_accepted`, `cap_exceeded`, `date_out_of_window`, `negative_balance`, `not_reversible`, `already_reversed`, `plan_type_not_offered`, `internal`.
- `GET /api/v1/health` returns 200 `{"status":"ok"}` when the database answers a ping, 503 otherwise.
- `bank healthcheck` exits 0 when `GET http://127.0.0.1<ListenAddr>/api/v1/health` returns 200, else 1.

**Behaviour:**
- `Makefile` targets: `test-db-up` (starts `db-test` and waits until healthy), `test` (depends on `test-db-up`, runs `go test ./...` in `api` with `TEST_DATABASE_URL` set), `test-db-down`, `fmt`, `vet`, `up`, `down`.
- `compose.yaml`: `db` (PostgreSQL, named volume, internal network only, healthcheck with `pg_isready`), `api` (built from `api/Dockerfile`, depends on `db` healthy, port published on the host for now; plan 2 moves the published port to `web`). Every service has `cpus` and `memory` limits, and `TZ=Asia/Jerusalem`.
- `api/Dockerfile`: build stage on the pinned Go image; final stage a pinned distroless static image, non-root, `HEALTHCHECK` running `bank healthcheck`.

**Tests:**
- `TestLoad_Defaults`: only `DATABASE_URL` set gives the defaults above.
- `TestLoad_MissingDatabaseURL`: returns an error naming `DATABASE_URL`.
- `TestLoad_CookieSecureParsesBool`: `COOKIE_SECURE=true` gives true; `COOKIE_SECURE=banana` is an error.
- `TestWriteError_Shape`: body is exactly `{"error":{"code":"not_found","message":"x"}}` with `Content-Type: application/json`.
- `TestHealth_OKWhenDBUp` and `TestHealth_503WhenDBDown` (the handler takes a `Ping(ctx) error` dependency).

**Steps:**
- [ ] Look up and record the current stable versions (see Global Constraints).
- [ ] Write the tests above; run `cd api && go test ./internal/config/... ./internal/httpapi/...`; expect failure because the packages do not exist.
- [ ] Implement the files.
- [ ] Run `make test`; expect PASS. Run `go vet ./...` and `gofmt -l .`; expect no output.
- [ ] Run `docker compose up -d --build --wait`; expect `db` and `api` healthy; `curl -s localhost:8080/api/v1/health` prints `{"status":"ok"}`. Then `docker compose down`.
- [ ] Commit: `chore: scaffold backend, compose and health check`.

**Accepted when:** both Compose services report healthy, and the image runs as non-root with no shell.

---

### Task 2: Database connection, migrator and schema

**Files:**
- Create: `api/internal/db/db.go`, `api/internal/db/migrate.go`, `api/internal/db/migrations/0001_core.sql`
- Create: `api/internal/testutil/db.go`
- Test: `api/internal/db/migrate_test.go`, `api/internal/db/schema_test.go`
- Modify: `api/cmd/bank/main.go` (run migrations at the start of `serve`)

**Interfaces — produces:**
- `db.Open(ctx context.Context, url string) (*sql.DB, error)`.
- `db.Migrate(ctx context.Context, d *sql.DB) error`: applies embedded files in name order, each in its own transaction, recording `version` and `applied_at` in `schema_migrations`; takes a PostgreSQL advisory lock for the duration.
- `testutil.NewDB(t *testing.T) *sql.DB`: creates a uniquely named schema in the database at `TEST_DATABASE_URL`, sets it as the connection's `search_path`, migrates it, and drops it at cleanup. Skips the test with a clear message if the variable is unset.

**Schema (`0001_core.sql`)** — all ids `bigint generated always as identity`, all amounts `bigint`, all timestamps `timestamptz`:

- `users`: `id`, `role` (`parent`|`kid`), `username` (unique, case-insensitive), `display_name`, `password_hash`, `password_set_at`, `must_change_password bool`, `language` (`he`|`en`, default `he`), `pocket_money_agorot` (default 10000), `min_saving_agorot` (default 2000), `active bool`, `failed_attempts int`, `locked_until`, `created_at`.
- `password_policies`: `role` (primary key), `min_length`, `require_lower`, `require_upper`, `require_digit`, `require_symbol`, `allow_username bool`, `expiry_days`, `max_failed_attempts`, `lock_minutes`. Seeded with the spec's defaults: parent `12, true, true, true, true, false, 0, 5, 5`; kid `8, true, false, true, false, false, 0, 5, 5`.
- `sessions`: `token_hash bytea` (primary key), `user_id`, `created_at`, `last_seen_at`, `password_change_required bool`.
- `plan_types`: `id`, `name`, `description`, `accepts_pocket_money`, `accepts_external`, `accepts_rollover`, `bonus_rate_bp`, `bonus_months`, `base_rate_bp`, `term_months`, `monthly_cap_agorot` (nullable), `total_cap_agorot` (nullable), `withdrawal_rule` (`locked`|`penalty`|`free`), `penalty_months`, `tax_rate_bp`, `is_goal`, `offered`.
- `plans`: `id`, `kid_id`, `plan_type_id`, `name`, `goal_name` (nullable), `goal_amount_agorot` (nullable), the same term columns as `plan_types` from `accepts_pocket_money` through `is_goal` (the snapshot), `opened_on date`, `bonus_until date`, `matures_on date`, `status` (`active`|`matured`|`closed`), `created_by`, `created_at`.
- `ledger_entries`: `id`, `plan_id`, `kind` (`deposit`|`interest`|`bonus`|`withdrawal`|`penalty`|`tax`|`payout`|`reversal`), `amount_agorot` (signed, may be 0 only for `interest`), `source` (nullable: `pocket_money`|`external`|`rollover`), `effective_date date`, `interest_month date` (nullable, first of month), `reverses_entry_id` (nullable, unique), `group_id uuid` (nullable; ties a withdrawal or payout to its penalty, tax and rollover deposit), `profit_part_agorot` (nullable), `tax_rate_bp` (nullable), `tax_waived bool`, `note`, `created_by` (nullable for the job), `created_at`.
- Unique index on `ledger_entries (plan_id, interest_month)` where `kind = 'interest'`.
- A trigger on `ledger_entries` that raises an exception on any `UPDATE` or `DELETE`.
- View `ledger_entries_live`: entries that are not of kind `reversal` and are not referenced by any entry's `reverses_entry_id`.
- `audit_log`: `id`, `actor_id` (nullable), `action`, `subject_type`, `subject_id`, `detail jsonb`, `created_at`.
- Check constraints for every enumerated column and for sign by kind (`deposit`, `interest`, `bonus` ≥ 0; `withdrawal`, `penalty`, `tax`, `payout` ≤ 0).

**Tests:**
- `TestMigrate_AppliesOnceAndIsIdempotent`: second call applies nothing and returns nil.
- `TestMigrate_ConcurrentCallsDoNotConflict`: two goroutines migrate the same empty schema; both return nil; each version recorded once.
- `TestSchema_LedgerUpdateRejected` and `TestSchema_LedgerDeleteRejected`: both statements fail with the trigger's error.
- `TestSchema_InterestUniquePerPlanMonth`: a second interest entry for the same plan and month fails; a deposit with the same values does not.
- `TestSchema_SignChecks`: a negative deposit and a positive withdrawal are both refused.
- `TestSchema_LiveViewExcludesReversedPairs`: after inserting a deposit and its reversal, the view shows neither.
- `TestSchema_PolicyDefaultsSeeded`: both rows exist with the values above.

**Steps:**
- [ ] Write the tests; run `make test`; expect failure because `db` and `testutil` do not exist.
- [ ] Implement.
- [ ] Run `make test`; expect PASS.
- [ ] Commit: `feat: add schema with an append-only ledger`.

---

### Task 3: Money and calendar

**Files:**
- Create: `api/internal/money/money.go`, `api/internal/calendar/calendar.go`
- Test: `api/internal/money/money_test.go`, `api/internal/calendar/calendar_test.go`

**Interfaces — produces:**
- `type money.Agorot int64`.
- `money.DivRoundHalfUp(numerator, denominator *big.Int) *big.Int` (half away from zero; denominator > 0).
- `money.MulDivRound(a Agorot, numerator, denominator int64) Agorot`: `a × numerator ÷ denominator`, half-up, computed with `math/big`.
- `money.MonthlyRatePPT(annualBP int) int64`: `round(((1 + annualBP/10000)^(1/12) − 1) × 10^12)`. This is the one place `float64` and `math.Pow` are used.
- `money.MaxAmount = Agorot(100_000_000_00)` (100 million ₪), the upper bound for any single entered amount.
- `type calendar.Date struct{ Year int; Month time.Month; Day int }` with `String()` (ISO), `Before`, `After`, `Equal`, `AddDays(n int) Date`, JSON and SQL (`date`) encoding.
- `calendar.Parse(s string) (Date, error)`.
- `calendar.Today(c clock.Clock, loc *time.Location) Date`.
- `calendar.MonthStart(d Date) Date`, `calendar.NextMonthStart(d Date) Date`, `calendar.DaysInMonth(d Date) int`.
- `calendar.AddMonthsClamped(d Date, months int) Date`: same day-of-month, or the last day when the target month is shorter.

**Tests (exact values):**
- `TestMonthlyRatePPT`: 0 → 0; 400 → 3273739782; 2500 → 18769265122; 7959 → 50002127915; 10000 → 59463094359.
- `TestDivRoundHalfUp`: 5/2 → 3; 4999/10000 → 0; 5000/10000 → 1; −5/2 → −3.
- `TestMulDivRound`: (333, 100, 1000) → 33; (50, 2500, 10000) → 13 (12.5 rounds up); large values near `MaxAmount` do not overflow.
- `TestAddMonthsClamped`: 2027-01-31 +1 → 2027-02-28; 2028-01-31 +1 → 2028-02-29; 2026-08-30 +6 → 2027-02-28; 2026-12-04 +12 → 2027-12-04; 2026-11-30 +3 → 2027-02-28.
- `TestDaysInMonth`: February 2027 → 28; February 2028 → 29; December → 31.
- `TestToday_UsesJerusalemDate`: clock at 2026-12-31T22:30:00Z gives 2027-01-01.
- `TestDate_JSONRoundTrip`: `"2026-12-04"` both ways; `"2026-13-01"` and `"04/12/2026"` are errors.

**Steps:**
- [ ] Write the tests; run `go test ./internal/money/... ./internal/calendar/...`; expect failure (packages missing).
- [ ] Implement.
- [ ] Run the same command; expect PASS.
- [ ] Commit: `feat: add money and calendar primitives`.

---

### Task 4: Month interest calculation

**Files:**
- Create: `api/internal/interest/interest.go`
- Test: `api/internal/interest/interest_test.go`

**Interfaces — produces:**
- `type interest.Movement struct{ Date calendar.Date; Amount money.Agorot }` (signed).
- `type interest.Terms struct{ BonusRateBP, BaseRateBP int; BonusUntil, MaturesOn calendar.Date }`.
- `interest.ForMonth(month calendar.Date, openingBalance money.Agorot, movements []Movement, t Terms) money.Agorot`.
  - `month` is any date in the month; `openingBalance` is the closing balance of the day before the month starts; `movements` are that month's entries.

**Algorithm (spec section 6, Interest):**
- For each day of the month: closing balance = opening balance + movements dated on or before that day.
- A day earns only if it is before `MaturesOn`.
- The day's rate is `MonthlyRatePPT(BonusRateBP)` if the day is before `BonusUntil`, else `MonthlyRatePPT(BaseRateBP)`.
- Result = `DivRoundHalfUp(Σ(closing balance × day rate), days in month × 10^12)`.

**Tests (30-day month is June 2027, 31-day month is July 2027; "never" means a date far in the future):**
- `TestForMonth_FullMonth`: 10000 all June at 7959 → 500.
- `TestForMonth_FullMonth31Days`: 10000 all July at 10000 → 595.
- `TestForMonth_MinimumSaving`: 2000 all July at 7959 → 100.
- `TestForMonth_MidMonthDeposit`: opening 10000, +5000 on June 16, at 7959 → 625.
- `TestForMonth_BonusEndsInsideMonth`: 10000 all June, bonus 7959 until June 10 (exclusive), base 400 → 173.
- `TestForMonth_MaturesInsideMonth`: 10000 all June at 7959, matures June 16 → 250.
- `TestForMonth_MaturesOnFirstDay`: matures June 1 → 0.
- `TestForMonth_TinyBalanceRoundsToZero`: 1 all June at 400 → 0.
- `TestForMonth_ZeroBalance`: → 0.
- `TestForMonth_WithdrawalMidMonth`: opening 15000, −5000 on June 16 at 7959 → 625 (15 days at 15000, 15 days at 10000).
- `TestForMonth_TwelveMonthsCompound`: feeding each month's result back in as the next opening balance, twelve 30-day months from 10000 at 7959 end at 17960.

**Steps:**
- [ ] Write the tests; run `go test ./internal/interest/...`; expect failure (package missing).
- [ ] Implement `ForMonth`.
- [ ] Run again; expect PASS.
- [ ] Commit: `feat: add monthly interest calculation`.

---

### Task 5: Take-out split (penalty and tax)

**Files:**
- Create: `api/internal/takeout/takeout.go`
- Test: `api/internal/takeout/takeout_test.go`

**Interfaces — produces:**
- `type takeout.Input struct{ Amount, Balance, Profit, RecentInterestNet money.Agorot; ApplyPenalty bool; TaxRateBP int; ChargeTax bool }`.
- `type takeout.Result struct{ ProfitPart, Penalty, Tax, Cash money.Agorot }`.
- `takeout.Split(in Input) (Result, error)`; errors `ErrAmountNotPositive`, `ErrAmountExceedsBalance`.

**Algorithm (spec section 6, Early withdrawal and Tax):**
- `ProfitPart = round(Profit × Amount ÷ Balance)`.
- `Penalty = round(RecentInterestNet × Amount ÷ Balance)` when `ApplyPenalty`, else 0; never more than `ProfitPart`.
- `Tax = round((ProfitPart − Penalty) × TaxRateBP ÷ 10000)` when `ChargeTax`, else 0.
- `Cash = Amount − Penalty − Tax`.

**Tests (amounts in agorot):**
- `TestSplit_TaxOnly`: amount 50000, balance 100000, profit 20000, tax 2500 → profit part 10000, penalty 0, tax 2500, cash 47500.
- `TestSplit_PenaltyThenTax`: same with penalty on and recent interest 10000 → penalty 5000, tax 1250, cash 43750.
- `TestSplit_SecondWithdrawalNeverDoubleCharges`: amount 50000, balance 50000, profit 10000, recent interest 5000, penalty on, tax 2500 → penalty 5000, tax 1250, cash 43750.
- `TestSplit_TaxWaived`: `ChargeTax` false → tax 0, cash = amount − penalty.
- `TestSplit_ZeroTaxRate`: tax 0.
- `TestSplit_NoProfit`: profit 0 → all parts 0, cash = amount.
- `TestSplit_Rounding`: amount 333, balance 1000, profit 100, tax 2500 → profit part 33, tax 8, cash 325.
- `TestSplit_PenaltyClampedToProfitPart`: balance 1000, amount 1000, profit 50, recent interest 100, penalty on → penalty 50, tax 0, cash 950.
- `TestSplit_PartsAlwaysSumToAmount`: for a table of 20 varied inputs, `Cash + Penalty + Tax == Amount` and all parts ≥ 0.
- `TestSplit_Errors`: amount 0, amount −1, amount > balance.

**Steps:**
- [ ] Write the tests; run `go test ./internal/takeout/...`; expect failure (package missing).
- [ ] Implement `Split`.
- [ ] Run again; expect PASS.
- [ ] Commit: `feat: add penalty and tax split for money leaving a plan`.

---

### Task 6: Password policy and hashing

**Files:**
- Create: `api/internal/password/policy.go`, `api/internal/password/hash.go`
- Test: `api/internal/password/policy_test.go`, `api/internal/password/hash_test.go`

**Interfaces — produces:**
- `type password.Policy struct{ MinLength int; RequireLower, RequireUpper, RequireDigit, RequireSymbol, AllowUsername bool; ExpiryDays, MaxFailedAttempts, LockMinutes int }`.
- `type password.Rule string` with values `min_length`, `lower`, `upper`, `digit`, `symbol`, `contains_username`.
- `password.Check(p Policy, username, candidate string) []Rule`: every failed rule, empty when it passes. Length counts Unicode characters; Hebrew letters count as letters for neither `lower` nor `upper`.
- `password.ValidatePolicy(p Policy) error`: `MinLength` 4–128, `ExpiryDays` 0–3650, `MaxFailedAttempts` 1–100, `LockMinutes` 1–1440.
- `password.Expired(p Policy, setAt time.Time, now time.Time) bool`.
- `password.Hash(plain string) (string, error)` and `password.Verify(hash, plain string) bool`: argon2id, PHC string format, random 16-byte salt, constant-time compare.

**Tests:**
- `TestCheck_DefaultParentPolicy`: `Abcdefgh1!xy` passes; `abcdefgh1!xy` fails `upper`; `Short1!` fails `min_length`.
- `TestCheck_ReportsEveryFailedRule`: `aaaa` against the parent default returns `min_length`, `upper`, `digit`, `symbol`.
- `TestCheck_ContainsUsername`: username `noa`, candidate `xxNOAxx12345` fails `contains_username` (case-insensitive) unless `AllowUsername`.
- `TestCheck_CountsCharactersNotBytes`: an 8-character Hebrew-and-digit password meets `MinLength` 8.
- `TestValidatePolicy_Bounds`: each bound above, just inside and just outside.
- `TestExpired`: 0 days never expires; 30 days expires on day 31.
- `TestHashVerify_RoundTrip`, `TestHash_SaltedDifferentEachTime`, `TestVerify_RejectsWrongAndMalformed`.

**Steps:**
- [ ] Write the tests; run `go test ./internal/password/...`; expect failure (package missing).
- [ ] Implement.
- [ ] Run again; expect PASS.
- [ ] Commit: `feat: add configurable password policy and hashing`.

---

### Task 7: Sign-in, sessions, lockout and the first parent

**Files:**
- Create: `api/internal/store/users.go`, `api/internal/store/sessions.go`, `api/internal/store/policies.go`
- Create: `api/internal/service/auth.go`, `api/internal/httpapi/auth.go`, `api/internal/httpapi/middleware.go`
- Create: `api/internal/testutil/api.go`
- Modify: `api/cmd/bank/main.go` (`create-parent`), `api/internal/httpapi/router.go`
- Test: `api/internal/service/auth_test.go`, `api/internal/httpapi/auth_test.go`

**Interfaces — produces:**
- `type service.Principal struct{ UserID int64; Role string; PasswordChangeRequired bool }`.
- `service.Auth.Login(ctx, username, password string) (token string, p Principal, err error)`.
- `service.Auth.Authenticate(ctx, token string) (Principal, error)`; `service.Auth.Logout(ctx, token string) error`.
- `service.Auth.CreateFirstParent(ctx, username, displayName, password string) error`.
- Sentinel errors: `ErrInvalidCredentials`, `ErrAccountLocked`, `ErrUnauthenticated`, `ErrPolicy{Rules []password.Rule}`.
- Middleware: `httpapi.RequireAuth`, `httpapi.RequireParent`, and `httpapi.PrincipalFrom(ctx) service.Principal`.
- `testutil.NewAPI(t) *testutil.API` with `LoginAs(username, password) *Client`, `Client.Do(method, path string, body any) *Response`, and seeding helpers `SeedParent`, `SeedKid` that return ready-to-use clients.
- Routes: `POST /api/v1/auth/login`, `POST /api/v1/auth/logout`, `GET /api/v1/auth/me`.

**Behaviour:**
- Login looks the user up case-insensitively. An unknown user, a wrong password and an inactive user all give `invalid_credentials` and take the same time (a dummy hash is verified for unknown users).
- Each wrong password adds one to `failed_attempts`; at the policy's `MaxFailedAttempts` the account is locked for `LockMinutes` and attempts reset. While locked, even the right password gives `account_locked`. A successful login resets the count.
- The session token is 32 random bytes, base64url; only its SHA-256 is stored. The cookie is `bank_session`, `HttpOnly`, `SameSite=Strict`, `Path=/`, `Secure` when `CookieSecure`.
- A session is flagged `password_change_required` at login when `must_change_password` is set, the password is expired, or the password just typed fails the current policy.
- A flagged session may call only `GET /auth/me`, `POST /auth/logout` and `POST /me/password` (Task 8); everything else gives 403 `password_change_required`.
- Idle expiry: parents 24 hours, kids 30 days, measured from `last_seen_at`, which is refreshed on use.
- A session is invalid as soon as its user is inactive.
- Requests that change state must send `Content-Type: application/json`; otherwise 400 `invalid_input`.
- `bank create-parent --username U --display-name N` reads the password from standard input, checks it against the parent policy, and refuses to run when any parent already exists.

**Tests:**
- `TestLogin_Success_SetsCookieAndMe`.
- `TestLogin_UnknownWrongAndInactiveLookTheSame`: same status and code for all three.
- `TestLogin_LocksAfterMaxFailedAttempts`: sixth attempt with the right password gives `account_locked`; after advancing the clock 5 minutes it succeeds.
- `TestLogin_UsernameIsCaseInsensitive`.
- `TestLogin_FlagsPasswordChange_WhenMustChange`, `_WhenExpired`, `_WhenPolicyTightened`.
- `TestFlaggedSession_BlockedFromOtherRoutes`.
- `TestSession_IdleExpiry_ParentAndKid`: parent rejected after 24h01m idle; kid still valid after 29 days, rejected after 30 days and a minute.
- `TestSession_RevokedOnDeactivate`.
- `TestLogout_InvalidatesToken`.
- `TestRequireParent_KidGetsForbidden`.
- `TestWrite_RequiresJSONContentType`.
- `TestCreateFirstParent_RefusesWhenParentExists` and `_EnforcesPolicy`.

**Steps:**
- [ ] Write the tests; run `make test`; expect failure (service and routes missing).
- [ ] Implement.
- [ ] Run `make test`; expect PASS.
- [ ] Commit: `feat: add sign-in with sessions, lockout and policy checks`.

---

### Task 8: People, passwords, policy settings and the audit log

**Files:**
- Create: `api/internal/audit/audit.go`, `api/internal/store/audit.go`
- Create: `api/internal/service/people.go`, `api/internal/httpapi/people.go`, `api/internal/httpapi/security.go`
- Test: `api/internal/httpapi/people_test.go`, `api/internal/httpapi/security_test.go`

**Interfaces — produces:**
- `audit.Record(ctx context.Context, tx *sql.Tx, actorID int64, action, subjectType string, subjectID int64, detail any) error`. Every later task that changes data calls it in the same transaction.
- Routes (parent only unless marked):
  - `GET /api/v1/users`, `POST /api/v1/users`, `PATCH /api/v1/users/{id}` (display name, language, `pocket_money_agorot`, `min_saving_agorot`, `active`).
  - `POST /api/v1/users/{id}/password` — parent sets a temporary password.
  - `POST /api/v1/me/password` (any signed-in user) — body `current_password`, `new_password`.
  - `PATCH /api/v1/me` (any signed-in user) — `language` only.
  - `GET /api/v1/security/password-policies`, `PUT /api/v1/security/password-policies/{role}`.
  - `GET /api/v1/security/password-policy` (any signed-in user) — the policy for the caller's own role, so the form can show the rules.

**Behaviour:**
- Creating a user needs `role`, `username`, `display_name`, `password`. The password is checked against that role's policy and stored with `must_change_password = true`.
- A parent-set password is always temporary (`must_change_password = true`) and ends all of that user's sessions.
- Changing your own password needs the current one, is checked against the policy, clears `must_change_password`, ends your other sessions, and clears the flag on the current session.
- A failed policy check returns 422 `password_policy_failed` with `"rules":[...]` listing every failed rule.
- A parent cannot deactivate themself, and the last active parent cannot be deactivated.
- `min_saving_agorot` must be ≥ 0 and ≤ `pocket_money_agorot`.
- Saving a policy validates it with `password.ValidatePolicy`. It does not touch existing sessions; non-compliant passwords are caught at next sign-in (Task 7).
- Every change here writes an audit row; password values never appear in it.

**Tests:**
- `TestCreateKid_TemporaryPasswordForcesChange`.
- `TestCreateUser_DuplicateUsernameConflicts` (case-insensitive, 409 `conflict`).
- `TestCreateUser_PolicyFailureListsRules`.
- `TestResetPassword_RevokesSessions`.
- `TestChangeOwnPassword_WrongCurrentRejected`, `_PolicyEnforced`, `_ClearsFlagAndKeepsCurrentSession`.
- `TestKid_CanChangeOwnLanguageAndPassword_NothingElse`: `PATCH /me` with `display_name` is refused; every `/users` and `/security/password-policies` route gives 403.
- `TestDeactivate_LastParentRefused` and `_SelfRefused`.
- `TestKidSettings_MinSavingBounds`.
- `TestPolicy_UpdateValidatesBounds` and `_KidPolicyCanBeLighterThanParent`.
- `TestPolicy_TightenedForcesChangeAtNextLogin` (end to end with Task 7).
- `TestAudit_RecordsActorAndNeverPasswords`.

**Steps:**
- [ ] Write the tests; run `make test`; expect failure (routes missing).
- [ ] Implement.
- [ ] Run `make test`; expect PASS.
- [ ] Commit: `feat: add people management and in-app password policy`.

---

### Task 9: Plan types

**Files:**
- Create: `api/internal/store/plantypes.go`, `api/internal/service/plantypes.go`, `api/internal/httpapi/plantypes.go`
- Test: `api/internal/httpapi/plantypes_test.go`

**Interfaces — produces:**
- `type service.Terms struct` with the snapshot fields from Task 2 (`AcceptsPocketMoney` … `IsGoal`), JSON names in snake case matching the columns.
- `service.ValidateTerms(t Terms) error`.
- Routes (parent only): `GET /api/v1/plan-types`, `POST /api/v1/plan-types`, `GET /api/v1/plan-types/{id}`, `PATCH /api/v1/plan-types/{id}`.

**Behaviour (`ValidateTerms`):**
- Rates 0–100000 bp; `tax_rate_bp` 0–10000; `term_months` 1–240; `bonus_months` 0–`term_months`.
- At least one accepted source.
- Caps, when present, are > 0 and ≤ `money.MaxAmount`; a monthly cap may not exceed the total cap.
- `penalty_months` is 1–`term_months` when the rule is `penalty`, and must be 0 otherwise.
- There is no delete. `offered = false` hides a type from new plans. Editing a type never changes existing plans.

**Tests:**
- `TestPlanType_CreateAndGet`.
- `TestPlanType_Validation`: one table row per rule above, each expecting `invalid_input`.
- `TestPlanType_PatchDoesNotAffectExistingPlans` (written here, enabled in Task 10 once plans exist).
- `TestPlanType_KidForbidden`.
- `TestPlanType_ChangeIsAudited`.

**Steps:**
- [ ] Write the tests; run `make test`; expect failure.
- [ ] Implement.
- [ ] Run `make test`; expect PASS.
- [ ] Commit: `feat: add plan types`.

---

### Task 10: Plans

**Files:**
- Create: `api/internal/store/plans.go`, `api/internal/service/plans.go`, `api/internal/httpapi/plans.go`
- Test: `api/internal/httpapi/plans_test.go`

**Interfaces — produces:**
- `type service.Plan struct{ ID, KidID, PlanTypeID int64; Name string; GoalName *string; GoalAmount *money.Agorot; Terms service.Terms; OpenedOn, BonusUntil, MaturesOn calendar.Date; Status string }`.
- `service.Plans.Open(ctx, actor Principal, in OpenPlanInput) (Plan, error)` where `OpenPlanInput{ KidID, PlanTypeID int64; Name string; GoalName *string; GoalAmount *money.Agorot; TermOverrides *Terms }`.
- `service.Plans.Get(ctx, actor Principal, id int64) (Plan, error)` — returns `ErrNotFound` for a kid who does not own it.
- `service.Plans.LockForUpdate(ctx, tx *sql.Tx, id int64) (Plan, error)` — `SELECT … FOR UPDATE`; every money operation starts with it.
- Routes: `GET /api/v1/plans` (parent: all, optional `kid_id`; kid: own), `POST /api/v1/plans` (parent), `GET /api/v1/plans/{id}`, `PATCH /api/v1/plans/{id}` (parent; `name`, `goal_name`, `goal_amount_agorot` only).

**Behaviour:**
- `opened_on` is today. `bonus_until = AddMonthsClamped(opened_on, bonus_months)`; `matures_on = AddMonthsClamped(opened_on, term_months)`.
- Terms are copied from the plan type, or taken from `TermOverrides` when given (validated with `ValidateTerms`).
- Refused: a plan type that is not offered (`plan_type_not_offered`), a kid who is inactive or not a kid, goal fields on a non-goal plan, a goal plan without a positive goal amount.
- `PATCH` with any term field is `invalid_input`.

**Tests:**
- `TestOpenPlan_SnapshotsTermsAndDates`: opened 2026-12-04 with 6 bonus months and 12-month term gives `bonus_until` 2027-06-04 and `matures_on` 2027-12-04.
- `TestOpenPlan_EndOfMonthClamp`: opened 2027-01-31 with a 1-month term matures 2027-02-28.
- `TestOpenPlan_OverridesAreValidated`.
- `TestOpenPlan_NotOfferedTypeRefused`.
- `TestOpenPlan_GoalRules`.
- `TestPlan_TermsImmutable`.
- `TestPlan_KidSeesOnlyOwn`: list contains only own plans; another kid's plan id gives 404 `not_found`.
- `TestPlan_KidCannotOpenOrPatch`.
- `TestPlanType_PatchDoesNotAffectExistingPlans` (enable from Task 9).

**Steps:**
- [ ] Write the tests; run `make test`; expect failure.
- [ ] Implement.
- [ ] Run `make test`; expect PASS.
- [ ] Commit: `feat: add plans with terms frozen at opening`.

---

### Task 11: Ledger reads and deposits

**Files:**
- Create: `api/internal/store/ledger.go`, `api/internal/service/ledger.go`, `api/internal/service/ledger_rules.go`, `api/internal/httpapi/ledger.go`
- Test: `api/internal/service/ledger_rules_test.go`, `api/internal/httpapi/deposits_test.go`

**Interfaces — produces:**
- `type service.Entry struct` mirroring the `ledger_entries` columns, JSON in snake case, plus `Reversed bool`.
- `store.Ledger.Entries(ctx, q Querier, planID int64) ([]Entry, error)` ordered by effective date then id.
- `type service.PlanState struct{ Balance, Profit, DepositsTotal, InterestTotal money.Agorot; OpenMonthStart calendar.Date }`.
- `service.Ledger.State(ctx, q Querier, plan Plan) (PlanState, error)`:
  - `Balance` = sum of all entries.
  - `Profit` = live `interest` + live `bonus` − the `profit_part_agorot` of live `withdrawal` and `payout` entries.
  - `DepositsTotal` = live `deposit` entries.
  - `OpenMonthStart` = the month after the latest credited `interest_month`, or the month of `opened_on` when none.
- `service.CheckNoNegativeDay(entries []Entry, candidate ...Entry) error` — walks every distinct effective date from the earliest candidate to the last entry and returns `ErrNegativeBalance` if any closing balance is below zero.
- `service.Ledger.Deposit(ctx, actor Principal, in DepositInput) (DepositResult, error)` with `DepositInput{ PlanID int64; Amount money.Agorot; Source string; EffectiveDate *calendar.Date; Note string; DryRun bool }` and `DepositResult{ Entry *Entry; BalanceAfter money.Agorot; MonthlyCapRemaining, TotalCapRemaining *money.Agorot }`.
- Routes: `GET /api/v1/plans/{id}/entries` (parent, or the owning kid; a kid does not see zero-amount interest entries), `POST /api/v1/plans/{id}/deposits` (parent; `?dry_run=true` computes without writing).

**Behaviour (deposit; all inside one transaction after `LockForUpdate`):**
- Amount must be a positive whole number of agorot, ≤ `money.MaxAmount`.
- Source must be `pocket_money` or `external` here (`rollover` is created only by Task 12) and accepted by the plan; else `source_not_accepted`.
- Plan must be `active`; else `plan_not_active`.
- Effective date defaults to today and must be ≥ `OpenMonthStart`, ≥ `opened_on`, ≤ today, and before `matures_on`; else `date_out_of_window`.
- Monthly cap: live deposits whose effective date is in the same calendar month, plus this one, must not exceed it. Total cap: all live deposits plus this one. Else `cap_exceeded`.
- Writes an audit row.

**Tests:**
- `TestState_BalanceProfitAndOpenMonth` (table of small ledgers, including a reversed deposit).
- `TestCheckNoNegativeDay` (table: fine; negative in the middle but positive at the end; negative only on the candidate's date).
- `TestDeposit_Happy_UpdatesBalanceAndCaps`.
- `TestDeposit_DryRunWritesNothing`: same response body, no new entry.
- `TestDeposit_RejectsInvalidAmounts`: 0, −100, JSON `12.5`, JSON string, `MaxAmount + 1`.
- `TestDeposit_SourceNotAccepted`, `TestDeposit_PlanNotActive`.
- `TestDeposit_MonthlyCap`: cap 10000; 6000 then 4000 pass, then 1 fails. A deposit dated in the previous open month counts against that month's cap, not this one's.
- `TestDeposit_TotalCap`.
- `TestDeposit_BackdatingWindow`: inside the open month passes; before `opened_on` fails; in a month with credited interest fails; tomorrow fails.
- `TestDeposit_ConcurrentDepositsRespectCap`: two simultaneous 6000 deposits against a 10000 cap give exactly one success and one `cap_exceeded`.
- `TestEntries_KidOwnOnly_AndHidesZeroInterest`.
- `TestDeposit_KidForbidden`.

**Steps:**
- [ ] Write the tests; run `make test`; expect failure.
- [ ] Implement.
- [ ] Run `make test`; expect PASS. Run the concurrency test 20 times: `go test ./internal/httpapi/ -run ConcurrentDeposits -count=20`; expect PASS.
- [ ] Commit: `feat: add ledger reads and deposits with hard caps`.

---

### Task 12: Withdrawals, payouts and rollovers

**Files:**
- Create: `api/internal/service/takeouts.go`, `api/internal/httpapi/takeouts.go`
- Test: `api/internal/httpapi/takeouts_test.go`

**Interfaces — consumes:** `takeout.Split`, `service.Ledger.State`, `service.Plans.LockForUpdate`, `service.Ledger.Deposit` rules.

**Interfaces — produces:**
- `service.Ledger.RecentInterestNet(ctx, q Querier, plan Plan) (money.Agorot, error)`: the sum of the plan's last `penalty_months` live interest entries, less live penalty entries effective on or after the oldest of those entries' effective dates; never below 0.
- `type service.TakeOutResult struct{ Entries []Entry; ProfitPart, Penalty, Tax, Cash, BalanceAfter money.Agorot; PlanStatusAfter string; RolloverDeposit *Entry }`.
- `service.Ledger.Withdraw(ctx, actor, WithdrawInput{ PlanID int64; Amount money.Agorot; Note string; DryRun bool }) (TakeOutResult, error)`.
- `service.Ledger.PayOut(ctx, actor, PayOutInput{ PlanID int64; Amount money.Agorot; Note string; DryRun bool }) (TakeOutResult, error)`.
- `service.Ledger.RollOver(ctx, actor, RollOverInput{ PlanID, TargetPlanID int64; Amount money.Agorot; ChargeTax bool; Note string; DryRun bool }) (TakeOutResult, error)`.
- Routes (parent only, each with `?dry_run=true`): `POST /api/v1/plans/{id}/withdrawals`, `POST /api/v1/plans/{id}/payouts`, `POST /api/v1/plans/{id}/rollovers`.

**Behaviour:**
- All three are effective today, lock the plan row first, and write their entries with one shared `group_id`.
- **Withdraw** needs an `active` plan. Rule `locked` → `plan_locked`. Rule `free` → tax only. Rule `penalty` → penalty and tax. Entries: `withdrawal` (−Cash, carrying `profit_part_agorot` and `tax_rate_bp`), `penalty` (−Penalty, when > 0), `tax` (−Tax, when > 0).
- **PayOut** needs a `matured` plan. No penalty; tax always charged. Entries: `payout` (−Cash, with `profit_part_agorot`), `tax`.
- **RollOver** needs a `matured` source plan and an `active` target plan owned by the same kid and accepting `rollover`. Tax is charged or waived as asked; `tax_waived` is recorded on the `payout` entry. The target receives a `deposit` with source `rollover` of `Amount − Tax`, under the target's caps. If the target refuses, nothing is written anywhere. When locking two plans, lock the lower id first.
- A plan whose balance reaches 0 through a payout or rollover becomes `closed`.
- `DryRun` returns the same numbers and writes nothing.

**Tests (plan set up with deposits 80000, credited interest 20000, tax 2500 bp unless stated):**
- `TestWithdraw_Free_TaxOnProfitOnly`: take 50000 → cash 47500, tax 2500, balance after 50000, entries sum to −50000.
- `TestWithdraw_Penalty_ThenTax`: `penalty_months` covering 10000 of interest → penalty 5000, tax 1250, cash 43750.
- `TestWithdraw_Penalty_Twice_NeverExceedsInterest`: two withdrawals of half then all; total penalties equal 10000.
- `TestWithdraw_LockedPlanRefused`.
- `TestWithdraw_MoreThanBalanceRefused` → `invalid_input`.
- `TestWithdraw_ZeroTaxPlan_NoTaxEntry`.
- `TestWithdraw_DryRunWritesNothing`.
- `TestWithdraw_OnMaturedPlanRefused` and `TestPayOut_OnActivePlanRefused` → `plan_not_active`.
- `TestPayOut_Full_ClosesPlan`: cash 95000, tax 5000, status `closed`.
- `TestPayOut_Partial_KeepsMatured`.
- `TestRollOver_TaxCharged`: full amount; target receives 95000; source `closed`; payout has `tax_waived = false`.
- `TestRollOver_TaxWaived`: target receives 100000; no `tax` entry; `tax_waived = true`; the target plan's `Profit` is 0.
- `TestRollOver_TargetCapRefusal_WritesNothing`: neither plan changes.
- `TestRollOver_TargetOfAnotherKidRefused` → `invalid_input`.
- `TestTakeOuts_KidForbidden`.

**Steps:**
- [ ] Write the tests; run `make test`; expect failure.
- [ ] Implement.
- [ ] Run `make test`; expect PASS.
- [ ] Commit: `feat: add withdrawals, payouts and rollovers with penalty and tax`.

---

### Task 13: Reversals

**Files:**
- Create: `api/internal/service/reversals.go`, `api/internal/httpapi/reversals.go`
- Test: `api/internal/httpapi/reversals_test.go`

**Interfaces — produces:**
- `service.Ledger.Reverse(ctx, actor, ReverseInput{ EntryID int64; Note string; DryRun bool }) ([]Entry, error)`.
- Route (parent only): `POST /api/v1/entries/{id}/reversal` with `?dry_run=true`.

**Behaviour (spec section 6, Reversals):**
- Reversible kinds: `deposit`, `bonus`, `withdrawal`, `payout`. Anything else → `not_reversible`. An entry already reversed → `already_reversed`.
- A reversal of a `withdrawal` or `payout` reverses every entry of its group: its penalty, its tax, and a linked rollover deposit in the other plan. A `deposit` with source `rollover` cannot be reversed on its own; the payout must be reversed.
- Each reversal entry has kind `reversal`, the opposite amount, `reverses_entry_id` set, and effective date = the later of the original's effective date and the plan's `OpenMonthStart`.
- `CheckNoNegativeDay` runs for every affected plan; a failure writes nothing.
- Reversing a payout that had closed a plan sets it back to `matured`.
- Credited interest is never recalculated.

**Tests:**
- `TestReverse_Deposit_RestoresBalanceAndCapRoom`.
- `TestReverse_Deposit_WouldGoNegativeRefused`: deposit 10000, withdraw 10000, reverse the deposit → `negative_balance`.
- `TestReverse_Withdrawal_AlsoReversesPenaltyAndTax`: balance and `Profit` return to their earlier values.
- `TestReverse_Payout_ReopensPlanAsMatured`.
- `TestReverse_Rollover_ReversesTargetDeposit`.
- `TestReverse_Rollover_TargetWouldGoNegativeRefused`: the target has since been withdrawn from.
- `TestReverse_RolloverDepositDirectlyRefused` → `not_reversible`.
- `TestReverse_InterestRefused`, `TestReverse_ReversalRefused` → `not_reversible`.
- `TestReverse_TwiceRefused` → `already_reversed`.
- `TestReverse_EffectiveDateMovesToOpenMonth`: original dated in a month that has since had interest credited; the reversal is dated the first day of the open month and that old month's interest entry is unchanged.

**Steps:**
- [ ] Write the tests; run `make test`; expect failure.
- [ ] Implement.
- [ ] Run `make test`; expect PASS.
- [ ] Commit: `feat: add reversals as the only way to correct the ledger`.

---

### Task 14: Interest job and maturity

**Files:**
- Create: `api/internal/service/interestjob.go`
- Modify: `api/cmd/bank/main.go` (start the scheduler in `serve`)
- Test: `api/internal/service/interestjob_test.go`

**Interfaces — consumes:** `interest.ForMonth`, `service.Ledger.State`, `store.Ledger.Entries`.

**Interfaces — produces:**
- `service.InterestJob.Run(ctx context.Context) (RunSummary, error)` with `RunSummary{ PlansProcessed, EntriesWritten int; Errors []error }`.
- `service.InterestJob.Start(ctx context.Context)`: runs once immediately, then every day at 00:10 Jerusalem time, until the context ends. Logs each summary.
- Plan 3 hooks in here: `InterestJob.AfterMonthClosed func(ctx, tx *sql.Tx, plan Plan, month calendar.Date) error`, nil in this plan.

**Algorithm, per active plan, each month in its own transaction with the plan row locked:**
1. `M` = the plan's `OpenMonthStart`.
2. If `matures_on` falls inside `M` and `matures_on ≤ today`: write the final `interest` entry for `M`, effective on `matures_on`; set status `matured`, or `closed` if the balance is 0; stop.
3. Else if `M` has fully passed (`NextMonthStart(M) ≤ today`): write the `interest` entry for `M`, effective on `NextMonthStart(M)`, even when the amount is 0; set `M` to the next month; repeat from 2.
4. Else stop.

A unique-constraint failure on `(plan, interest_month)` means another run got there first: treat it as success and move on. An error on one plan is collected and does not stop the others.

**Tests (fixed clock; plan at 7959 bp throughout unless stated):**
- `TestRun_CreditsCompletedMonth`: 10000 deposited 2027-06-01, run on 2027-07-01 → one entry of 500 dated 2027-07-01, `interest_month` 2027-06-01.
- `TestRun_DoesNothingMidMonth`.
- `TestRun_IsIdempotent`: a second run on the same day writes nothing.
- `TestRun_CatchesUpMissedMonths`: run on 2027-09-15 after a deposit on 2027-06-01 → three entries (June, July, August), each computed on a balance that includes the earlier ones.
- `TestRun_WritesZeroEntryForEmptyMonth`, and afterwards a deposit backdated into that month is refused with `date_out_of_window`.
- `TestRun_MaturityMidMonth`: matures 2027-06-16 → final entry 250 dated 2027-06-16; status `matured`; a run a month later writes nothing more.
- `TestRun_MaturityWithZeroBalanceCloses`.
- `TestRun_BonusToBaseSwitch`: matches Task 4's 173 for the same month.
- `TestRun_ConcurrentRunsCreditOnce`: two `Run` calls in parallel → exactly one entry per plan and month, no error in either summary.
- `TestRun_OnePlanFailingDoesNotStopOthers`.
- `TestRun_SkipsMaturedAndClosedPlans`.
- `TestRun_DeactivatedKidStillEarns`.

**Steps:**
- [ ] Write the tests; run `make test`; expect failure.
- [ ] Implement.
- [ ] Run `make test`; expect PASS. Run the concurrency test 20 times with `-count=20`; expect PASS.
- [ ] Commit: `feat: credit interest monthly and mature plans automatically`.

---

### Task 15: Reports

**Files:**
- Create: `api/internal/projection/projection.go`, `api/internal/service/reports.go`, `api/internal/httpapi/reports.go`
- Test: `api/internal/projection/projection_test.go`, `api/internal/httpapi/reports_test.go`

**Interfaces — produces:**
- `type projection.Point struct{ Date calendar.Date; Balance money.Agorot }`.
- `projection.Project(from calendar.Date, balance money.Agorot, t interest.Terms, monthlyDeposit money.Agorot, monthlyCap, totalCapRemaining *money.Agorot) []Point`: one point per month start from `from` to `MaturesOn`, then one at `MaturesOn`, using `interest.ForMonth` for each month and adding the deposit on the first day of each month within the caps.
- Routes:
  - `GET /api/v1/home` (kid): `total_saved`, `total_interest_earned`, and per plan `balance`, `current_rate_bp`, `matures_on`, `status`, `tax_rate_bp`, `net_if_ended_today`, and for goal plans `goal_name`, `goal_amount`, `goal_remaining`, `goal_reached`.
  - `GET /api/v1/plans/{id}/series` (parent or owning kid): `history` (balance at each month end since opening, and today) and `projection` (from today to maturity with no further deposits).
  - `GET /api/v1/overview` (parent): per kid `total_saved`, this month's `pocket_money_deposited`, `min_saving`, `shortfall` (true when deposited < minimum), and the list of `matured` plans waiting to be collected.
  - `GET /api/v1/liability` (parent): per plan and in total `owed_now`, `owed_now_after_tax`, `at_maturity_no_deposits`, `at_maturity_with_deposits`, each also after tax, and `no_monthly_cap bool`.

**Behaviour:**
- `net_if_ended_today` and every after-tax figure use `takeout.Split` on the whole balance with no penalty.
- `current_rate_bp` is the bonus rate before `bonus_until`, else the base rate; 0 once matured.
- Liability's "with deposits" case assumes a monthly deposit of the plan's monthly cap, limited by the total cap remaining; with no monthly cap it assumes the kid's pocket money when the plan accepts pocket money and 0 otherwise, and sets `no_monthly_cap`.
- After-tax projections tax the projected profit at the plan's rate.

**Tests:**
- `TestProject_NoDeposits_MatchesTwelveMonthCompounding`: 10000 at 7959 for twelve 30-day-equivalent steps is covered in Task 4; here assert the point count, the first and last dates, and that balances never decrease.
- `TestProject_WithDeposits_StopsAtTotalCap`.
- `TestProject_StartsMidMonth_FirstMonthIsPartial`.
- `TestHome_TotalsAndGoalProgress`: goal 90000 with balance 31260 gives `goal_remaining` 58740 and `goal_reached` false; at 90000 it is true and 0.
- `TestHome_NetIfEndedToday_MatchesSplit`.
- `TestHome_ParentForbidden_KidOwnOnly`.
- `TestSeries_HistoryMatchesLedger_AndKidOwnOnly`.
- `TestOverview_ShortfallFlag`: 2000 deposited against a 2000 minimum is not a shortfall; 1999 is; `external` deposits do not count.
- `TestOverview_ListsMaturedPlans`.
- `TestLiability_TotalsEqualSumOfPlans`.
- `TestLiability_NoMonthlyCapUsesPocketMoneyAndFlags`.

**Steps:**
- [ ] Write the tests; run `make test`; expect failure.
- [ ] Implement.
- [ ] Run `make test`; expect PASS.
- [ ] Commit: `feat: add kid home, chart series, parent overview and liability`.

---

### Task 16: Backups, Compose hardening and the runbook

**Files:**
- Create: `backup/Dockerfile`, `backup/backup.sh`
- Modify: `compose.yaml`, `.env.example`, `README.md`

**Behaviour:**
- `backup.sh` starts with `set -euo pipefail`, has usage text for `--once` and `--help`, and exits non-zero with a clear message on failure. By default it loops: each night at 02:30 it writes `pg_dump --format=custom` to `/backups/bank-YYYY-MM-DD.dump`, then deletes dumps older than `BACKUP_KEEP_DAYS` (default 30). `--once` does one dump and exits.
- The backup image is the same pinned PostgreSQL image (so `pg_dump` matches the server), runs as non-root, and has a `HEALTHCHECK` that fails when the newest dump is older than 26 hours (and passes during the first 26 hours after start).
- `compose.yaml`: `backup` service with the host directory `./backups` mounted; `db` reachable only on the internal network; no service has `privileged` or extra capabilities; `read_only: true` for `api`; resource limits on all three; `restart: unless-stopped`.
- `README.md` covers: first start, creating the first parent, where backups are, how to restore one into a fresh database, how to upgrade, and the versions in use.

**Checks (shell scripts are checked by running them, not unit-tested):**
- [ ] `docker compose up -d --build --wait` → all three services healthy.
- [ ] `docker compose exec backup /backup.sh --once` → a non-empty `./backups/bank-<today>.dump` exists.
- [ ] Restore drill from the README: restore that dump into a scratch database and confirm `select count(*) from schema_migrations` matches the live one.
- [ ] `docker compose exec backup /backup.sh --help` prints usage and exits 0.
- [ ] `docker compose config` shows no published port for `db`.
- [ ] `echo 'correct-horse-Battery-9!' | docker compose exec -T api /bank create-parent --username admin --display-name Admin` succeeds, and signing in with it through `curl` returns 200. Use a throwaway password; do not record a real one anywhere.
- [ ] Commit: `feat: add nightly backups and harden the compose stack`.

---

### Task 17: A year in the life, and the access matrix

**Files:**
- Test: `api/internal/httpapi/scenario_test.go`, `api/internal/httpapi/access_matrix_test.go`

No new product code is expected. If a test here fails, fix the owning task's code and add the missing case there.

**`TestScenario_YearInTheLife`** (through the HTTP API with a fixed clock that the test advances, calling `InterestJob.Run` at each step):
1. A parent creates two kids and two plan types: "Pocket" (pocket money, bonus 7959 bp for 12 months, base 400 bp, term 12, monthly cap 10000, rule `penalty` with 3 months, tax 2500 bp) and "Gift" (external, 400 bp, term 24, rule `locked`, tax 0).
2. Opens a Pocket goal plan for kid A (goal 90000) and a Gift plan for kid B.
3. For twelve months deposits 2000 into A's plan on the 1st, advancing the clock and running the job each month.
4. Asserts after each month that the balance equals the sum of entries, that the month's interest equals `interest.ForMonth` for that month, and that a kid-A session sees exactly these entries and none of kid B's.
5. In month 7 withdraws 5000 early: asserts penalty, tax and cash against `takeout.Split`, and that the three entries sum to −5000.
6. At month 12 the plan is `matured`; rolls half into a new plan with tax waived and pays the rest out in cash; asserts the source is `closed` with balance 0 and the new plan's `Profit` is 0.
7. Asserts the liability total equals the sum of all plan balances at every step.
8. Asserts every `ledger_entries` row count only ever grows and the audit log has a row for each parent action.

**`TestAccessMatrix`** — a table of every route registered on the router against three callers (no session, kid A, parent), asserting:
- no session → 401 `unauthenticated` everywhere except `POST /auth/login` and `GET /health`;
- kid A → 403 `forbidden` on every parent-only route, 404 `not_found` on kid B's plan, entries and series, 200 on own;
- kid A has no successful state-changing route other than `PATCH /me`, `POST /me/password` and `POST /auth/logout`.
- The test reads the route list from the router, so a route added later without a row in the table fails the test.

**Steps:**
- [ ] Write both tests; run `make test`.
- [ ] Fix any failure in the owning task's code, with a focused test added there.
- [ ] Run `make test`, `go vet ./...`, `gofmt -l .`; expect PASS and no output.
- [ ] Commit: `test: add year-long scenario and route access matrix`.

**Plan 1 is done when:** `make test` passes from a clean checkout, `docker compose up -d --build --wait` brings up three healthy services, the first parent can be created and can sign in, and a backup can be taken and restored.
