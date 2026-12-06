# Security policy

Family Bank handles a family's savings records and passwords, so please report problems privately.

## Reporting a vulnerability

Use GitHub's **private vulnerability reporting** on this repository: open the repository's **Security** tab, choose
**Report a vulnerability** and describe the problem. Only the maintainers can see the report.

Please include what you found, how to reproduce it, which version or tag you ran, and what an attacker could do.
Please do not open a public issue or pull request for a vulnerability, and do not test against someone else's
installation.

We will acknowledge a report, keep you informed and credit you in the fix if you wish. Family Bank is maintained by
volunteers, so please allow a reasonable time for a fix.

## What is supported

The latest released version (see the tags and the published images). Fixes are released as a new tag; there is no
`latest` image, so update the version in your compose file.

## Hardening you control

See [Self-hosting](self-hosting.md) and [Architecture](architecture.md): use a strong `POSTGRES_PASSWORD`, put the
app behind HTTPS with `COOKIE_SECURE=true` if it is reachable from outside your home, keep the `db` and `api`
containers off public networks, set the password policy under Security, keep off-machine backups, and update when a
new version is released.
