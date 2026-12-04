# Family Bank — Design

Date: 2026-12-04
Status: draft, awaiting approval
Source: Wispr Flow meeting "Children's Savings Bank Concept" (2026-12-04) and the design conversation that followed.

Items marked **(call)** were decided by the designer, not by the owner, and are open to correction.

## 1. Intent

A small "real bank" for the kids' savings, run by the parents at home. Its purpose is teaching: the kids should see compound interest work on their own money, and see why one plan pays far more than another.

Today each kid gets 100 ₪ pocket money a month in cash and is expected to save at least 20 ₪ of it. Those savings earn a deliberately generous rate (about 5% a month). Money from outside, such as gifts from grandparents, can also be saved, but at a much lower rate.

The app is the bank's book: it records what each kid has in each savings plan, credits interest, and shows it all to the kid in a way that keeps them interested.

## 2. Goals, non-goals, anti-goals

### Goals

- Parents define savings plan types, open plans for kids, and record every movement of money.
- Kids sign in and see only their own plans: deposits, total, interest earned, and progress toward a goal.
- Interest is defined as an annual rate with compounding, and credited automatically.
- Each plan has a term, a period during which its bonus rate applies, and deposit caps, as in a real bank.
- Parents can set a tax on the profit a kid takes out, so the kids also learn what tax does to a return.
- Every balance can be explained line by line.
- Parents can see what the bank owes now and what it will owe when each plan ends.
- Screens work in Hebrew and English, chosen per user, with correct right-to-left and left-to-right layout.
- A precise, useful interface with exactly the same functions on desktop and on mobile.
- Runs entirely on the home server from one Docker Compose file.

### Non-goals

- A spending balance or pocket-money wallet. The app tracks savings only; cash is handed over outside the app.
- Any action by a kid that changes money or plans. Kids are view-only.
- Access from the internet, a native mobile app, notifications, or a link to the screen-time controller.
- More than one currency (ILS only) or more than one family.

### Anti-goals

- A balance that cannot be traced to its entries, or history that can be edited silently.
- A kid seeing another kid's plans or amounts, through the screens or through the API.
- The parents' bill growing without a limit they chose.

## 3. Constraints

- Home server only, reachable from the home network only. The app must not need outbound internet access at runtime: fonts, icons and scripts are bundled, not loaded from a CDN.
- Stack chosen by the owner: React web app, Go backend, PostgreSQL, deployed with Docker Compose.
- Owner's standing conventions apply: pinned image tags, multi-stage builds, a `HEALTHCHECK` in every image, conventional commits, test-first development for behaviour.
- Server time zone for all date logic is `Asia/Jerusalem`.

## 4. Approaches considered

1. **Standalone app on the home server (chosen).** Own service, database and sign-in. Money records stay isolated and the app can change without touching anything else. Costs a second list of kids and a second parent password.
2. **A section inside the screen-time controller.** One sign-in and one deployment, but that app models kids as devices to control, not people who sign in, and a fault in either part would affect the other.
3. **Standalone with server-rendered pages.** Less code, but the goal progress and growth charts, which are the part meant to hold the kids' interest, are harder to do well.

The owner chose a standalone app and set the stack: React, Go, PostgreSQL, Docker Compose, with Valkey available if caching is needed.

### Caching: no Valkey (call)

The app has under ten users and a few hundred ledger rows a year. PostgreSQL serves every read directly and also holds login sessions.

This was checked with TypeSafe Jev (`jev-1.14.0`):

| Question | Result |
|---|---|
| Would PostgreSQL alone be too slow for the dashboard reads? | 0.04 probability of yes |
| Does a cache in front of balances risk showing a stale balance? | 0.71 probability of yes |
| Best setup for the first version | no cache 0.49, Valkey for sessions only 0.50, Valkey as data cache 0.01 (confidence 0.25) |

A data cache is ruled out. Jev was split evenly between no cache and Valkey for sessions only; the designer chose no cache because sessions in PostgreSQL survive restarts just as well and it is one container fewer to run, back up and patch. Valkey can be added later without changing the design.

## 5. Users and access

| | Parent | Kid |
|---|---|---|
| Sees | everything | own plans and entries only |
| Changes | kids, plan types, plans, all money movements, PINs | own display language only |
| Signs in with | username and password | picks own name, enters a PIN **(call)** |

- There can be more than one parent account. All parents have the same rights.
- Kid PINs are set and reset by a parent. **(call)**
- Passwords and PINs are stored only as salted slow hashes (argon2id or equivalent).
- After 5 failed sign-in attempts for one account, that account is locked for 5 minutes. **(call)**
- Sessions are server-side rows in PostgreSQL, referenced by a random token in an `HttpOnly`, `SameSite=Strict` cookie. Parent sessions expire after 24 hours idle, kid sessions after 30 days. **(call)**
- Access is enforced in the backend, not the screens: every kid request is scoped to the kid in the session, and the kid role has no write endpoint other than changing language. A kid requesting another kid's plan gets "not found".
- The first parent account is created by a one-off command of the backend binary, not through the web app. **(call)**
- Every ledger entry and every administrative change records which parent made it and when.

## 6. Money model

### The ledger

- Amounts are whole agorot, stored as integers. No floating point amounts anywhere.
- A plan's balance is the sum of its ledger entries. No balance is stored separately as the source of truth.
- Entries are never edited or deleted. The database rejects updates and deletes on the ledger table. A mistake is fixed by a reversing entry that points at the original.
- Only parents create entries. The interest job is the only automatic writer.

Entry kinds:

| Kind | Sign | Notes |
|---|---|---|
| deposit | + | has a source: `pocket_money`, `external`, or `rollover` |
| interest | + | one per plan per month, created by the interest job |
| withdrawal | − | cash paid out before the plan ends |
| penalty | − | interest forfeited on an early withdrawal |
| tax | − | tax on the profit part of money leaving the plan |
| payout | − | cash paid out, or moved to a new plan, when a plan ends |
| reversal | ± | cancels one earlier entry in full |

Each entry has an effective date (the day it counts from), an optional note, the parent who recorded it, and the time it was recorded.

A parent may set the effective date in the past, but not earlier than the first day of the plan's oldest month that has not yet had interest credited (the "open month"), and not before the plan's opening date. This keeps credited interest final. **(call)**

**No negative balances.** An entry is refused if it would make the plan's closing balance negative on its effective date or on any later day. The check covers every day from the effective date to today, not only today's balance. **(call)**

**Reversals.** **(call)**

- A parent can reverse a deposit, a withdrawal, or a payout. Interest entries cannot be reversed by hand, and a reversal cannot itself be reversed.
- Reversing a withdrawal or payout also reverses its penalty and tax. Reversing a payout that was a rollover also reverses the linked deposit in the new plan; if that would break the no-negative rule in the new plan, the reversal is refused.
- A reversal takes effect on the original entry's effective date when that date is still in the open month, otherwise on the first day of the open month. Interest already credited is not recalculated.
- An entry can be reversed once.

### Plan types

A plan type is a template that parents define. Fields:

- name and description
- accepted deposit sources (pocket money, external money, rollover)
- bonus annual rate, and how many months from opening it applies (the "benefits validity")
- base annual rate that applies after the bonus period
- term in months (the plan's validity); when it ends the plan matures
- monthly deposit cap and total deposit cap, each optional **(call: the meeting said "deposit cap" without saying which; both are offered)**
- early withdrawal rule: `locked`, `penalty` (with a number of months of interest forfeited), or `free`
- tax rate on profit, as a percentage; 0 means no tax (see Tax)
- whether it is a goal plan (shows progress toward a target) or a long-term plan
- whether it is currently offered

### Plans

- A parent opens a plan for one kid from a plan type, and gives it a name and, for goal plans, a goal name and target amount.
- The opening date is the day the parent opens the plan; it cannot be set in the past. **(call)** The bonus period and the term are counted in calendar months from the opening date. If the target month is shorter, the last day of that month is used (a plan opened on 31 January with a 1-month term matures on 28 or 29 February).
- A goal is for display only. Reaching the target shows "goal reached" and changes nothing else: the plan keeps earning and its withdrawal rule still applies. **(call; to confirm with the owner)**
- The app starts from the day it goes live. Savings a kid already holds are entered as ordinary deposits on or after that day, with no interest for the time before. **(call; to confirm with the owner)**
- The plan type's terms are copied into the plan when it is opened. The parent may adjust them for that kid at that moment. Later changes to the plan type do not change existing plans. **(call)**
- After opening, a plan's rates, term, caps, withdrawal rule and tax rate cannot be changed. Its name and goal can. **(call)**
- Statuses: `active`, `matured` (ended, waiting to be collected), `closed` (balance paid out).

### Deposits and caps

- A deposit is rejected if its source is not accepted by the plan, if the plan is not active, or if it would exceed the monthly or total cap. Caps are hard limits because they are what limits the parents' bill.
- Caps count deposits only (net of reversals), not interest.

### Interest

- Rates are entered and shown as annual effective rates. Interest compounds monthly.
- The monthly rate is `(1 + annual)^(1/12) − 1`. An annual rate of about 79.6% is 5% a month.
- Interest for a calendar month is the sum, over each day of the month, of that day's closing balance × the monthly rate ÷ the number of days in the month. A balance held all month therefore earns exactly the monthly rate, and a mid-month deposit earns for the days it was there. **(call)**
- Each day uses the bonus rate if it falls inside the bonus period, otherwise the base rate.
- The month's interest is rounded half-up to the agora and written as one `interest` entry dated the first day of the next month. Fractions are not carried forward.
- A plan earns nothing from its maturity date onward. Interest for the part of the final month before maturity is credited on the maturity date.
- The job runs inside the backend at startup and once a day. It credits every completed month that has no interest entry yet, oldest first, so a server that was off catches up. A unique constraint on (plan, month) makes a double credit impossible.
- An interest entry is written for every completed month of an active plan, even when the amount is zero. This is what closes a month to backdating. Kids' screens do not list zero-amount interest lines.
- The calculation is deterministic: the same entries always give the same interest to the agora.

### Early withdrawal

Decided per plan type by the owner. Behaviour **(call for the details)**:

- `locked`: withdrawals are refused until maturity.
- `free`: any amount up to the balance, no penalty.
- `penalty`: the parent enters the amount to take out of the plan, up to the balance. The penalty is taken out of that amount, not added on top, so the balance never goes below zero.
  - Penalty = recent interest × (amount taken out ÷ balance before), rounded half-up to the agora.
  - Recent interest = the sum of the plan's last N interest entries, less any penalties already charged since the oldest of those entries. Interest is therefore never forfeited twice, and total penalties never exceed the interest earned.
  - Two entries are written: a `withdrawal` for the cash the kid receives (amount taken out − penalty, and less tax where the plan has one) and a `penalty`, so the kid sees what leaving early cost.
  - Example: balance 1,000 ₪, recent interest 100 ₪. Taking out 500 ₪ gives a 50 ₪ penalty and 450 ₪ in cash, leaving 500 ₪. Taking out the remaining 500 ₪ gives a penalty of (100 − 50) × 500 ÷ 500 = 50 ₪ and 450 ₪ in cash, leaving 0.

### Tax

Decided by the owner: parents set a tax percentage per plan; it is charged on profit only, never on the saved amount, as in real life; and when a finished plan is moved into a new one, the parents decide whether to charge it. The calculation details below are the designer's. **(call)**

- The tax rate is set on the plan type, copied into the plan when it is opened, and frozen like the other terms. A plan type with 0% is tax-free, so parents can offer taxed and tax-free plans side by side.
- Tax is charged on profit only, never on the money the kid put in. This mirrors how tax on savings works in a real bank.
- A plan's balance is made of deposits and profit (interest earned, less penalties, less profit already taken out). Money taken out is treated as taking both in the same proportion as the balance holds them.
- When an amount is taken out of a balance:
  - profit part = the plan's profit × (amount taken out ÷ balance before)
  - the early-withdrawal penalty, if any, comes out of the profit part first
  - tax = tax rate × (profit part − penalty), rounded half-up to the agora
  - cash to the kid = amount taken out − penalty − tax
- A `tax` entry is written next to the `withdrawal` or `payout`, recording the taxable profit and the rate, so the kid sees the line. The three entries always add up to the amount taken out, so tax can never push a balance below zero.
- Tax is always charged when cash leaves a plan: an early withdrawal or a payout at the end.
- When a finished plan is moved into a new plan, the parent chooses on the rollover form whether to charge tax or waive it. The form shows both outcomes. The choice is recorded on the payout entry, and the kid sees either the tax line or "tax waived".
  - Charged: the new plan receives the after-tax amount.
  - Waived: the new plan receives the full amount, and the tax on that profit is forgiven for good. The amount enters the new plan as a deposit, so it is not taxed later as profit. **(call)**
- The tax stays with the bank: it simply lowers what the parents owe.
- Example, tax 25%, no penalty: balance 1,000 ₪, of which 800 ₪ deposits and 200 ₪ profit. Taking out 500 ₪ has a profit part of 100 ₪, tax of 25 ₪, and 475 ₪ in cash. The plan keeps 500 ₪, of which 100 ₪ is profit.
- Example with a penalty: same plan, recent interest 100 ₪. Taking out 500 ₪ gives a 50 ₪ penalty, tax of 25% × (100 − 50) = 12.50 ₪, and 437.50 ₪ in cash.

### When a plan ends

- On its maturity date the plan becomes `matured`, stops earning, and shows as "ready to collect".
- A parent then either pays it out in cash, or moves all or part into a new plan (a `payout` here and a `rollover` deposit there, linked to each other). Nothing rolls over on its own.
- The new plan's caps and accepted sources apply to a rollover like any other deposit. **(call)**

### The monthly minimum

- Each kid has two settings: monthly pocket money (default 100 ₪) and minimum monthly saving (default 20 ₪).
- For each month the parent overview shows, per kid, the total of `pocket_money` deposits against the minimum, and flags a shortfall. Nothing is enforced. **(call)**

## 7. Screens

### Kid

- **Home:** total saved, total interest earned so far, and a card per plan with its balance, rate and end date. Goal plans show a progress bar with the amount left.
- **Plan:** the plan's terms in plain words (including its tax rate, and what the kid would receive after tax if the plan ended today), a growth chart of balance over time with a projection to the end date at the current balance, the amount of interest earned, and the full list of entries.

```
  My savings                         [עברית | English]
  Total saved   412.60 ₪      Earned in interest   52.60 ₪

  ┌ Bike ───────────────────────┐  ┌ Grandma's gift ──────────┐
  │ 312.60 ₪ of 900 ₪           │  │ 100.00 ₪                 │
  │ ████████░░░░░░░░  587.40 left│  │ 4% a year · until 12/2028│
  │ 79.6% a year · until 06/2027│  │ Locked                   │
  └─────────────────────────────┘  └──────────────────────────┘
```

### Parent

- **Overview:** per kid totals, this month's minimum-saving status, plans ready to collect.
- **Kid:** that kid's plans, settings and PIN reset.
- **Plan:** entries, and actions to record a deposit, withdrawal, payout, rollover or reversal. Each action shows its effect (new balance, penalty, tax, cash to hand over, cap remaining) before it is confirmed.
- **Plan types:** create, edit, stop offering.
- **Open a plan:** pick kid and type, adjust terms, name it.
- **Liability:** what the bank owes today, before and after tax, and the projected amount owed at each plan's maturity in two cases: no further deposits, and deposits continuing every month. The monthly amount assumed is the plan's monthly cap, limited by its total cap. A plan with no monthly cap assumes the kid's monthly pocket money if it accepts pocket money and nothing otherwise, and is marked "no monthly cap" so the parent sees the bill is not bounded by the plan. **(call)**
- **People:** parents and kids, add and deactivate.

### Language and direction

- Hebrew and English. Each user has a saved language; the sign-in screen also has a switch. Default is Hebrew. **(call)**
- The page direction follows the language. Layout uses logical CSS properties so one stylesheet serves both directions.
- Amounts, dates and percentages are formatted for the chosen language. Amounts always show ₪.
- Text typed by parents (plan names, goals, notes) is stored once, as typed, and is not translated. It is displayed with automatic direction.

### Desktop and mobile

Decided by the owner: both desktop and mobile will be used heavily, and both must offer exactly the same functions.

- One responsive web app, not two. Every screen, action and piece of data available at one size is available at every size. Nothing is hidden, disabled or "desktop only" on a phone, and nothing is "mobile only".
- Each screen is designed deliberately for both a phone width and a desktop width, not designed for one and left to shrink or stretch. A desktop uses the extra width (for example a table of entries beside the chart); a phone presents the same content stacked, with tables becoming lists that still show every column's data.
- Every action works with touch, and with mouse and keyboard. Nothing depends on hover. Touch targets are large enough for a kid's finger.
- Money forms (deposit, withdrawal, payout, rollover, reversal) are fully usable on a phone, including the preview of their effect, since a parent will often record a deposit on the spot.
- Charts are readable and inspectable at phone width, by tap as well as by pointer.
- Supported widths: from 360 px up to wide desktop. Tablet sizes fall between the two designs and must work without a separate design. **(call)**
- "Works" is checked, not assumed: the end-to-end tests run every main path at a phone size and a desktop size, in both Hebrew and English (four combinations).

## 8. Architecture

One Compose project with these services:

| Service | What it is | Reachable from |
|---|---|---|
| `web` | nginx serving the built React app and forwarding `/api` to the backend | the home network, one published port |
| `api` | the Go backend: REST JSON API, sign-in, ledger rules, interest job, database migrations | `web` only |
| `db` | PostgreSQL with a named volume | `api` and `backup` only |
| `backup` | nightly `pg_dump` to a host directory, keeping 30 days **(call)** | nothing |

- Only `web` publishes a port. The database is not published to the host.
- The app is served over plain HTTP on the home network by default. A setting marks cookies `Secure` for when it is placed behind an HTTPS reverse proxy. **(call; the owner may prefer HTTPS from day one)**
- Secrets (database password, session key) come from an env file that is not committed.
- All images are pinned, built multi-stage, run as a non-root user, and have a healthcheck. Each service has CPU and memory limits. The backend's healthcheck is a subcommand of its own binary, so the final image needs no shell.
- Migrations are embedded in the backend and applied at startup.

### Backend shape

- Layers: HTTP handlers → services (auth, plans, ledger, interest, reporting) → store (SQL).
- All money rules (caps, sources, withdrawal rules, effective-date limit) live in the service layer and are checked inside one database transaction with the insert.
- The API is versioned under `/api/v1`. Amounts are integers of agorot; dates are ISO dates.
- The interest job and the request handlers share the same service code.

### Data

Main tables: `users`, `sessions`, `plan_types`, `plans`, `ledger_entries`, `audit_log`. `ledger_entries` carries plan, kind, signed amount, source, effective date, interest month, the profit part and tax rate for money leaving a plan, the entry it reverses or is linked to, note, author and creation time.

## 9. Testing

- Test-first for all behaviour.
- The interest calculation and the ledger rules are covered by table-driven tests with hand-checked values, including mid-month deposits, the change from bonus to base rate inside a month, maturity mid-month, catch-up after downtime, reversals, and tax with and without a penalty.
- Access rules are tested through the API: a kid session cannot read another kid's data or call any write endpoint.
- Store and migration tests run against a real PostgreSQL.
- The web app has component tests for both directions, and an end-to-end run of the main parent and kid paths at phone and desktop sizes in both languages.

## 10. Left to the builder

- Libraries for routing, database access, migrations, i18n and charts. Prefer the standard library and few dependencies; weigh maintenance, security and supply-chain risk for each addition.
- Exact image versions, pinned at build time to current stable releases.
- The numeric method for the interest calculation, provided it is deterministic and passes the hand-checked tests.
- Table columns, API routes and component structure beyond what is stated here.
- Visual design of the screens, to be agreed with the owner through mockups before the web app is built.
