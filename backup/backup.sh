#!/usr/bin/env bash
# Nightly pg_dump of the bank database with retention.
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/backups}"
BACKUP_KEEP_DAYS="${BACKUP_KEEP_DAYS:-30}"
MAX_AGE_SECONDS=$((26 * 3600))
STARTED_MARKER="${STARTED_MARKER:-/tmp/backup-started}"

usage() {
  cat <<USAGE
Usage: backup.sh [--once | --help]

  (no arguments)  Loop forever: dump every night at 02:30 (TZ), then prune.
  --once          Write one dump now, prune, and exit.
  --healthcheck   Exit 1 if the newest dump is older than 26 hours
                  (passes during the first 26 hours after start).
  --help          Show this text.

Environment: PGHOST, PGUSER, PGPASSWORD, PGDATABASE (libpq),
BACKUP_DIR (default /backups), BACKUP_KEEP_DAYS (default 30; a whole number
of days, 1 or more).
Output: \$BACKUP_DIR/bank-YYYY-MM-DD.dump (pg_dump --format=custom).
Exit codes: 0 ok, 1 backup failed, 2 bad usage or bad BACKUP_KEEP_DAYS.
USAGE
}

require_valid_keep_days() {
  [[ "$BACKUP_KEEP_DAYS" =~ ^[1-9][0-9]*$ ]] || {
    echo "backup: BACKUP_KEEP_DAYS must be a whole number of days, 1 or more" >&2
    exit 2
  }
}

log() { echo "$(date '+%Y-%m-%dT%H:%M:%S%z') backup: $*"; }

dump_once() {
  local target tmp
  target="${BACKUP_DIR}/bank-$(date +%F).dump"
  tmp="${target}.partial"
  # Write to a temp name so a failed dump never leaves a truncated bank-*.dump.
  if ! pg_dump --format=custom --file="$tmp"; then
    rm -f "$tmp"
    log "ERROR: pg_dump failed" >&2
    return 1
  fi
  mv "$tmp" "$target"
  log "wrote $target ($(wc -c <"$target") bytes)"
  find "$BACKUP_DIR" -maxdepth 1 -name 'bank-*.dump' -type f -mtime "+$((BACKUP_KEEP_DAYS - 1))" -print -delete \
    | sed 's/^/backup: pruned /'
}

seconds_until_next_run() {
  local now target
  now=$((10#$(date +%H) * 3600 + 10#$(date +%M) * 60 + 10#$(date +%S)))
  target=$((2 * 3600 + 30 * 60))
  if ((now >= target)); then target=$((target + 86400)); fi
  echo $((target - now))
}

healthcheck() {
  local newest now mtime marker_mtime
  [[ -f "$STARTED_MARKER" ]] || { echo "no start marker" >&2; return 1; }
  marker_mtime=$(stat -c %Y "$STARTED_MARKER")
  mtime=$marker_mtime
  newest=$(find "$BACKUP_DIR" -maxdepth 1 -name 'bank-*.dump' -type f -print 2>/dev/null | sort | tail -n 1)
  # Use the newer of the newest dump and container start, so an old dump
  # after a long outage does not fail the first probe.
  if [[ -n "$newest" ]]; then
    local dump_mtime
    dump_mtime=$(stat -c %Y "$newest")
    ((dump_mtime > mtime)) && mtime=$dump_mtime
  fi
  now=$(date +%s)
  if ((now - mtime > MAX_AGE_SECONDS)); then
    echo "newest backup is older than 26 hours" >&2
    return 1
  fi
}

case "${1:-}" in
  --help | -h) usage; exit 0 ;;
  --once) require_valid_keep_days; dump_once; exit $? ;;
  --healthcheck) healthcheck; exit $? ;;
  "") ;;
  *) usage >&2; exit 2 ;;
esac

require_valid_keep_days
[[ -d "$BACKUP_DIR" && -w "$BACKUP_DIR" ]] || { echo "backup: $BACKUP_DIR is not a writable directory" >&2; exit 1; }
touch "$STARTED_MARKER"
# bash as PID 1 ignores SIGTERM by default; exit promptly on stop.
trap 'exit 0' TERM INT
log "started; keeping ${BACKUP_KEEP_DAYS} days"
while true; do
  target=$(($(date +%s) + $(seconds_until_next_run)))
  # Sleep in 60 s steps: one long sleep is paused by system sleep, so a wake-up past the due time must still dump.
  while (($(date +%s) < target)); do
    sleep 60 &
    wait $!
  done
  # A failed night is logged and retried the next night; the healthcheck flags it after 26h.
  dump_once || true
done
