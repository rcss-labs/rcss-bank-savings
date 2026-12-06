# Contributing

Thank you for looking. Family Bank is a small project built for families, so changes that keep it simple, safe with
money and easy to self-host are the most welcome.

## Before you start

- For anything larger than a fix, open an issue first and describe the problem you want to solve.
- Security problems go through the [security policy](security.md), not a public issue.
- By contributing you agree that your work is released under the project's license, the
  [AGPL-3.0-only](../LICENSE).

## Set up

Everything you need is in [Development](development.md): the pinned versions, `make test` for the Go tests,
`make web-lint`, `make web-test` and `make web-build` for the web app, and `make e2e` for the end-to-end suite.

## Making a change

1. Fork the repository and create a branch.
2. Write a test that fails for the right reason, then the change. Tests should check behaviour a user or the API
   can observe, not implementation details. A bug fix needs a test that would have caught it.
3. Run the checks that your change touches (`make test`, `make web-lint`, `make web-test`, and `make e2e` for
   anything that changes a screen or the stack). Run the full `make test-all` for a broad change.
4. Keep both languages in step: every user-visible string lives in a feature's `messages.ts` with a Hebrew and an
   English version, and the tests check that none is missing. Check that a new screen works right to left and left
   to right, and at phone width.
5. Format: `make fmt` for Go, `npm run format` in `web/`.
6. Commit with a conventional message (`feat:`, `fix:`, `docs:`, `refactor:`, `chore:`) that says why, not only what.
7. Open a pull request describing the problem, the change and how you checked it.

## Ground rules

- Money rules are tested. Do not change interest, penalty, tax or ledger behaviour without tests that show the new
  numbers, and do not weaken the append-only ledger.
- Do not commit secrets, `.env` files, database dumps or anything with real family data.
- Examples and test data use made-up names (for example Noa, Omer, Itai and Dana).
- Keep the container hardening (read-only filesystems, dropped capabilities, resource limits, labels) when you
  change the compose files.
