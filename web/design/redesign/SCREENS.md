# Screens

Every route of the app, the screen id it is registered under, the file that owns it and its status. `screens/placeholders.js` still registers every route first; the owning file registers the real screen under the same id and replaces it. All 26 screens are built.

| Route | Screen id | Owner file | Status |
|---|---|---|---|
| `/sign-in` | `sign-in` | `kid-auth.js` | done |
| `/change-password` | `change-password` | `kid-auth.js` | done |
| `/account` | `account` | `kid-auth.js` | done (kid and parent: `?as=kid`, `?as=parent`) |
| `/` | `kid-home` | `reference.js` | done |
| `/plans/:planId` | `kid-plan` | `reference.js` | done |
| `/plans/:planId/ask` | `kid-ask` | `kid-auth.js` | done (form page) |
| `/rewards` | `kid-rewards` | `kid-auth.js` | done |
| `/parent` | `parent-overview` | `reference.js` | done |
| `/parent/kids/:kidId` | `parent-kid` | `parent-plans.js` | done |
| `/parent/liability` | `parent-liability` | `parent-admin.js` | done |
| `/parent/open-plan` | `parent-open-plan` | `parent-plans.js` | done |
| `/parent/people` | `parent-people` | `parent-admin.js` | done |
| `/parent/plan-types` | `parent-plan-types` | `parent-plans.js` | done |
| `/parent/plan-types/new` | `parent-plan-type-new` | `parent-plans.js` | done |
| `/parent/plan-types/:planTypeId` | `parent-plan-type` | `parent-plans.js` | done |
| `/parent/plans/:planId` | `parent-plan` | `reference.js` | done |
| `/parent/plans/:planId/deposit` | `parent-deposit` | `reference.js` | done (form page) |
| `/parent/plans/:planId/withdraw` | `parent-withdraw` | `parent-money.js` | done (form page) |
| `/parent/plans/:planId/pay-out` | `parent-pay-out` | `parent-money.js` | done (form page) |
| `/parent/plans/:planId/roll-over` | `parent-roll-over` | `parent-money.js` | done (form page) |
| `/parent/plans/:planId/bonus` | `parent-bonus` | `parent-money.js` | done (form page) |
| `/parent/plans/:planId/entries/:entryId/reverse` | `parent-reverse` | `parent-money.js` | done (form page) |
| `/parent/requests/:requestId/approve` | `parent-request-approve` | `parent-money.js` | done (form page) |
| `/parent/rewards` | `parent-rewards` | `parent-rewards.js` | done |
| `/parent/security` | `parent-security` | `parent-admin.js` | done |
| anything else | `not-found` | `placeholders.js` | done |

Shared by all screens: `redesign.css` (tokens and components), `app.js` (runtime, `FB.ui` builders, shared catalogs `FB.cat`), `widgets.js` (`FB.widgets`), `data.js` (`FB.data`: people, plans, policies, today). The rules are in `DIRECTION.md`.

Sample data kept in screen files (each adds to `FB.data` at the top of its file): `FB.data.liability`, `FB.data.people` (parent-admin), `FB.data.planTypes` (parent-plans), `FB.data.rewardsAdmin` (parent-rewards), `FB.data.awards`, `FB.data.recaps` (kid-auth). People, plans, policies and today's date come only from `data.js`.
