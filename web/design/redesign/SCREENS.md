# Screens

Every route of the app, the screen id it is registered under, the file that owns it and its status. All routes are registered in `screens/placeholders.js`; a real screen registered with the same id replaces the placeholder. The owner is TBD until a builder takes the group; the suggested file already exists as an empty stub and is listed in `screens/manifest.js`.

| Route | Screen id | Owner file | Suggested file | Status |
|---|---|---|---|---|
| `/sign-in` | `sign-in` | TBD | `kid-auth.js` | placeholder |
| `/change-password` | `change-password` | TBD | `kid-auth.js` | placeholder |
| `/account` | `account` | TBD | `kid-auth.js` | placeholder (kid and parent: `?as=kid`, `?as=parent`) |
| `/` | `kid-home` | `reference.js` | | done |
| `/plans/:planId` | `kid-plan` | `reference.js` | | done |
| `/plans/:planId/ask` | `kid-ask` | TBD | `kid-auth.js` | placeholder (form page) |
| `/rewards` | `kid-rewards` | TBD | `kid-auth.js` | placeholder |
| `/parent` | `parent-overview` | `reference.js` | | done |
| `/parent/kids/:kidId` | `parent-kid` | TBD | `parent-plans.js` | placeholder |
| `/parent/liability` | `parent-liability` | TBD | `parent-admin.js` | placeholder |
| `/parent/open-plan` | `parent-open-plan` | TBD | `parent-plans.js` | placeholder |
| `/parent/people` | `parent-people` | TBD | `parent-admin.js` | placeholder |
| `/parent/plan-types` | `parent-plan-types` | TBD | `parent-plans.js` | placeholder |
| `/parent/plan-types/new` | `parent-plan-type-new` | TBD | `parent-plans.js` | placeholder |
| `/parent/plan-types/:planTypeId` | `parent-plan-type` | TBD | `parent-plans.js` | placeholder |
| `/parent/plans/:planId` | `parent-plan` | `reference.js` | | done |
| `/parent/plans/:planId/deposit` | `parent-deposit` | `reference.js` | | done (form page) |
| `/parent/plans/:planId/withdraw` | `parent-withdraw` | TBD | `parent-money.js` | placeholder (form page) |
| `/parent/plans/:planId/pay-out` | `parent-pay-out` | TBD | `parent-money.js` | placeholder (form page) |
| `/parent/plans/:planId/roll-over` | `parent-roll-over` | TBD | `parent-money.js` | placeholder (form page) |
| `/parent/plans/:planId/bonus` | `parent-bonus` | TBD | `parent-money.js` | placeholder (form page) |
| `/parent/plans/:planId/entries/:entryId/reverse` | `parent-reverse` | TBD | `parent-money.js` | placeholder (form page) |
| `/parent/requests/:requestId/approve` | `parent-request-approve` | TBD | `parent-money.js` | placeholder (form page) |
| `/parent/rewards` | `parent-rewards` | TBD | `parent-rewards.js` | placeholder |
| `/parent/security` | `parent-security` | TBD | `parent-admin.js` | placeholder |
| anything else | `not-found` | `placeholders.js` | | done |

Notes for builders:

- The placeholder titles of `sign-in`, `change-password` and `parent-plan-type-new` are stand-ins; take the real titles from the feature's `messages.ts`.
- Screens that the reference screens link to and that need their sample data: `kid-ask` (plan 3), `parent-request-approve` (requests 1 and 2, with `?back=`), `parent-kid` (kids 3 and 4), `parent-pay-out` and `parent-roll-over` (plan 4, matured), `parent-reverse` (plan 1, entry 17).
- After a money form confirms, go back to the plan with a success notice: `ctx.go(paths.parentPlan(id), { flash })`, as `parent-deposit` does.
