# Family Bank

[![License: AGPL v3](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE)

Family Bank is a small bank that your family runs for itself. You open savings plans for your kids, record the
money they put in, and the app pays them interest, shows them their balance grow and lets them see exactly what
a plan will be worth later. It is a way to teach children how money works with numbers they can watch, instead of
a lecture about it.

It runs on your own computer or home server, keeps its data in your own database, and has no accounts anywhere
else. The interface is in Hebrew and English, in both directions (right to left and left to right), and works on
phones as well as on a desktop.

| Plan types, in Hebrew (right to left) | A plan, as the parent sees it |
|---|---|
| ![Plan types screen in Hebrew](README%20Docs/images/plan-types-he.png) | ![A goal plan with its balance, growth chart, actions, statement and terms](README%20Docs/images/parent-plan-en.png) |

## Why it helps kids learn about money

The bank is play money in the sense that parents hold the real cash, but every rule in it is real arithmetic that
the child can see and test.

- **Saving.** A kid has pocket money and a monthly minimum to save. The parent's overview shows who met the
  minimum, and the kid sees a reminder when the month is running out.
- **Interest and compounding.** Plans pay a yearly rate, credited every month. Interest is added to the balance, so
  next month it earns interest too. A kid's plan screen shows how much of the interest was "interest on earlier
  interest", and a growth chart draws the balance so far and where it is heading.
- **Goals and waiting.** A plan can have a goal ("A new bike, 900") with a progress bar. The goal forecast says when
  the kid will get there at the current pace and how much sooner a little more each month would help, and a
  what-if slider lets them try other amounts without moving any money.
- **The cost of leaving early.** A plan can be locked until it ends, can charge a penalty of the last few months of
  interest for an early withdrawal, or can be free. The kid sees, in plain words, what taking the money out today
  would leave them.
- **Taxes.** A plan can take a share of the profit as tax when money is paid out. The kid sees "If the plan ended
  today: balance, tax on the profit, you would receive", so they learn that tax applies to the profit, not to what
  they put in.
- **Effort and rewards.** Streaks (save enough several months in a row), challenges, achievements and bonuses
  reward steady habits rather than one big deposit. Nothing is paid out until parents set a monthly limit.
- **Asking.** A kid can ask to deposit; a parent approves or declines with a reason. It is a small lesson in
  planning ahead.

More on how each feature maps to a lesson, with routines to try, in
[Teaching money with Family Bank](README%20Docs/teaching-money.md).

## A week in the life of a family

1. **Once.** A parent creates plan types (for example "Pocket money savings: 12 months, a higher rate for the first
   few months, a penalty for early withdrawal") and adds each kid. The kid signs in and chooses their own password.
2. **When pocket money is paid.** The parent records a deposit in the kid's plan, choosing the source (pocket money,
   or gift money). The app shows the new balance on a review step before anything is saved.
3. **During the month.** The kid opens the app, sees how much they have and what the interest added, and can send
   a request ("Ask to deposit") that a parent will see on the overview.
4. **At month end.** Interest is credited automatically. The kid gets a monthly recap, and streaks and challenges
   are settled.
5. **When a plan ends.** The parent pays it out in cash, or moves the money into another plan.

## Features

- Parents: kids and parent accounts, plan types with rates, terms, caps, early-withdrawal rule and tax, plans per kid
  with an optional goal, deposits (with the date and source), early withdrawals, payouts, moving money to another
  plan, reversal of a mistaken entry, an overview of who is ready to collect, and a liability report (what the bank
  owes today and when every plan ends).
- Kids: their own sign-in, balances and plans, a growth chart, the terms in plain words, a goal forecast and a
  what-if simulator, deposit requests with a reminder, and a rewards screen with monthly recaps.
- Rewards: streak rules, challenges, achievements (with icons) and bonuses, a monthly bonus limit per bank and per
  kid, and a queue of bonuses waiting for a parent's decision.
- Security: password rules for parents and kids set inside the app, a lock after repeated failed sign-ins, forced
  password choice after a reset, sessions in HttpOnly cookies.
- Operations: a nightly database backup service with retention, health checks, and containers that run as
  non-root users with read-only filesystems.

## Quick start

You need Docker with Compose. This runs the published images, so nothing is built on your machine.

```sh
git clone https://github.com/rcss-labs/rcss-bank-savings.git
cd rcss-bank-savings
git checkout v1.1.1
cp .env.example .env
# edit .env and set POSTGRES_PASSWORD (letters and digits are the safest)
docker compose -f compose.images.yaml up -d --wait
```

Create the first parent account (the password is read from the terminal and is not stored in your shell history):

```sh
printf 'Password: '; stty -echo; read -r BANK_PW; stty echo; echo
printf '%s\n' "$BANK_PW" | docker compose -f compose.images.yaml exec -T api \
  bank create-parent --username dana --display-name "Dana"
unset BANK_PW
```

Then open <http://localhost:8080> and sign in. The first parent can add the other parent and the kids from the
People screen. Reaching the app from other devices, HTTPS, and backups are covered in
[Self-hosting](README%20Docs/self-hosting.md).

## Documentation

All of it is in [`README Docs/`](README%20Docs/index.md):

- [Self-hosting](README%20Docs/self-hosting.md): running it, settings, HTTPS and the first account.
- [Backups and restore](README%20Docs/backups.md)
- [Using Family Bank](README%20Docs/using-family-bank.md): a guide for parents and kids.
- [Teaching money with Family Bank](README%20Docs/teaching-money.md)
- [Architecture](README%20Docs/architecture.md)
- [Development](README%20Docs/development.md), [Contributing](README%20Docs/contributing.md) and
  [Security policy](README%20Docs/security.md)

## License

Family Bank is free software under the [GNU Affero General Public License v3.0](LICENSE) (AGPL-3.0-only). You can
run, study, change and share it; if you offer a modified version to others over a network, you must offer them the
source of your version too.
