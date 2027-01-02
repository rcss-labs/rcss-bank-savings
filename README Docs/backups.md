# Backups and restore

## What runs

The `backup` service (`backup/backup.sh`, in the `-backup` image) is a small loop on the same PostgreSQL version as
the database. It connects to `db` over the internal `data` network and:

- writes `pg_dump --format=custom` of the whole database to `./backups/bank-YYYY-MM-DD.dump` every night at 02:30
  (time zone `Asia/Jerusalem`);
- runs a backup that was missed while the computer slept within about a minute of wake-up;
- writes to a temporary `.partial` file first, so a failed dump never leaves a truncated `bank-*.dump`;
- then deletes dumps older than `BACKUP_KEEP_DAYS` days (default 30, a whole number of at least 1);
- reports unhealthy if the newest dump is more than 26 hours old (it is given 26 hours of grace after it starts),
  so `docker compose ps` shows a night that failed.

One dump per day: running it twice on the same day overwrites that day's file.

The `./backups` folder must be writable by uid 70 (see [Self-hosting](self-hosting.md)). It is in your project
folder, so it is on the host's disk next to the database volume. A backup on the same disk as the database does not
protect you from losing the disk: copy the folder somewhere else on a schedule (another machine, a cloud bucket, an
external drive).

## Take a backup now

```sh
docker compose -f compose.images.yaml exec backup /backup.sh --once
```

This writes today's dump and prunes old ones. `docker compose -f compose.images.yaml exec backup /backup.sh --help` prints the options.

## Check a backup without touching live data

Restore into a scratch database and compare it with the live one:

```sh
docker compose -f compose.images.yaml exec -T db sh -c 'createdb -U "$POSTGRES_USER" restore_check'
docker compose -f compose.images.yaml exec -T backup sh -c 'pg_restore --no-owner -d restore_check /backups/bank-2026-12-06.dump'
docker compose -f compose.images.yaml exec -T db sh -c 'psql -U "$POSTGRES_USER" -d restore_check -Atc "select count(*) from schema_migrations"'
docker compose -f compose.images.yaml exec -T db sh -c 'dropdb -U "$POSTGRES_USER" restore_check'
```

The count should match the same query against the live database (`-d "$POSTGRES_DB"`).

## Restore

A restore replaces the current data. Try it on a spare machine first so you know it works before you need it.

1. Stop everything that writes to the database, keep the database up:

   ```sh
   docker compose -f compose.images.yaml stop web api backup
   ```

2. Restore the dump you want into the running `db` container. `--clean --if-exists` drops the existing objects first:

   ```sh
   docker compose -f compose.images.yaml exec -T db sh -c \
     'pg_restore --clean --if-exists --no-owner -U "$POSTGRES_USER" -d "$POSTGRES_DB"' \
     < backups/bank-2026-12-06.dump
   ```

   Replace the file name with the one you want. It reads the dump from standard input, so the file only needs to
   exist on the host.

3. Start the stack again and check it:

   ```sh
   docker compose -f compose.images.yaml up -d --wait
   ```

   Sign in and look at a kid's plan entries and balance. The api checks and applies any missing migrations when it
   starts.

### Restoring onto a brand-new machine

Start the stack as in [Self-hosting](self-hosting.md) with the same `POSTGRES_USER` and `POSTGRES_DB` (the password
may differ), run step 1, restore as in step 2, then start the rest. You do not need to create a parent first: the
users are in the dump.

## Good habits

- Check that the newest file in `backups/` is from last night.
- Keep copies off the machine.
- Take a manual backup before an upgrade.
