# Self-hosting

Family Bank is four containers (database, api, web and backup) started with Docker Compose. You need Docker with the
Compose plugin and a machine that stays on, such as a home server or a small VPS.

## 1. Get the files

The published images are built from this repository for every version tag. Clone the repository at the tag you want
so that the compose file, `.env.example` and the version you run match:

```sh
git clone https://github.com/rcss-labs/rcss-bank-savings.git
cd rcss-bank-savings
git checkout v1.0.0
```

`compose.images.yaml` pulls `ghcr.io/rcss-labs/rcss-bank-savings-api:1.0.0`, `-web:1.0.0` and `-backup:1.0.0`. There
is deliberately no `latest` tag, so a deployment only changes when you change the version in that file. The images
are built for `linux/amd64` and `linux/arm64`.

## 2. Settings (`.env`)

Compose reads a `.env` file next to the compose file. Copy the example and fill it in:

```sh
cp .env.example .env
```

| Variable | Default | What it does |
|---|---|---|
| `POSTGRES_DB` | `bank` | Name of the database. |
| `POSTGRES_USER` | `bank` | Database user. |
| `POSTGRES_PASSWORD` | none, required | Database password. The stack refuses to start without it. It is placed inside the api's `DATABASE_URL`, so use letters, digits and `- . _ ~`, or URL-encode it. Avoid `@ : / ? # %`. |
| `COOKIE_SECURE` | `false` | Whether the sign-in cookie is marked `Secure`. Set to `true` when the app is reached over HTTPS (see below). |
| `BACKUP_KEEP_DAYS` | `30` | How many days of nightly backups to keep. A whole number, 1 or more. |
| `WEB_PORT` | `8080` | The host port the web container is published on. |

`.env` is git-ignored. Never commit it.

Two more settings are read only by the api and are not in `.env`: `LISTEN_ADDR` (default `:8080`, inside the
container) and `TIMEZONE` (default `Asia/Jerusalem`). Compose does not set them; add them to the `api` service in an
override file if you need to change them.

All containers use the time zone `Asia/Jerusalem`. The api uses it to decide which calendar month a deposit belongs
to and when a month closes. To use another zone, add an override file that sets `TZ` for every service and
`TIMEZONE` for `api`.

## 3. Start it

```sh
docker compose -f compose.images.yaml up -d --wait
```

The database migrations run automatically when the api starts. The app is then at `http://localhost:8080`, and
`http://localhost:8080/api/v1/health` answers through the web container.

The backup service writes into `./backups` next to the compose file and runs as the database image's `postgres` user
(uid 70). If Docker creates that folder as root, the backup container cannot write to it and reports that it is not
a writable directory. Create it first and give it to that user:

```sh
mkdir -p backups && sudo chown 70 backups
```

## 4. Create the first parent account

A fresh database has no users, and there is no sign-up page. The first parent is created from the command line with
the api's `bank create-parent` command (`api/cmd/bank/main.go`). The password is read from standard input, so it is
not in the process list or your shell history. It must satisfy the parent password policy (at least 12 characters
with a lowercase letter, an uppercase letter, a digit and a symbol, and not containing the username).

```sh
printf 'Password: '; stty -echo; read -r BANK_PW; stty echo; echo
printf '%s\n' "$BANK_PW" | docker compose -f compose.images.yaml exec -T api \
  bank create-parent --username dana --display-name "Dana"
unset BANK_PW
```

Exit codes: `0` created, `3` the password does not meet the policy, `4` a parent already exists (the command only
creates the first one), `2` bad arguments, `1` any other failure.

Sign in at the web address with that username and password. From the People screen that parent adds the second
parent and the kids. Everyone added there gets a temporary password and chooses their own the first time they sign
in.

## HTTPS and reverse proxies

The web container speaks plain HTTP on port 8080. On a home network that is fine for trying it out. If the app is
reachable from outside your home, or you want to use it on phones away from home, put it behind a reverse proxy
(Caddy, Traefik, nginx, a Cloudflare tunnel, and so on) that terminates HTTPS, and then:

1. Set `COOKIE_SECURE=true` in `.env` and restart the api (`docker compose -f compose.images.yaml up -d`). Browsers
   only send a `Secure` cookie over HTTPS, so with `true` and plain HTTP nobody can stay signed in. With
   `false` the cookie also travels over plain HTTP.
2. Point the proxy at the web container's port and pass the original `Host` header. The web container forwards
   `/api/` to the api. It does not send a `Strict-Transport-Security` header (it serves plain HTTP), so add HSTS at
   the proxy if you want it.
3. If the proxy runs on the same machine, publish the port on the loopback interface only, so that nobody can bypass
   the proxy. A small override file does it:

   ```yaml
   # compose.local-only.yaml
   services:
     web:
       ports: !override
         - "127.0.0.1:8080:8080"
   ```

   and you start the stack with `-f compose.images.yaml -f compose.local-only.yaml`.

The web container already sends a strict Content-Security-Policy, `X-Frame-Options: DENY` and related headers. The
session cookie is `HttpOnly` and `SameSite=Strict`.

## Upgrading

1. Take a backup (see [Backups and restore](backups.md)): `docker compose -f compose.images.yaml exec backup /backup.sh --once`.
2. Check out the new tag, or change the version in the three `image:` lines.
3. `docker compose -f compose.images.yaml pull && docker compose -f compose.images.yaml up -d --wait`.

Migrations are applied by the api when it starts. Going back to an older version after a migration is not supported;
restore the backup instead.

## Stopping and removing

`docker compose -f compose.images.yaml down` stops the stack and keeps the data (the `db-data` volume and the
`backups` folder). Adding `--volumes` deletes the database volume. Do that only when you mean to.

## Building from source instead

`compose.yaml` is the same stack with `build:` instead of `image:`. `make up` builds and starts it from a checkout.
