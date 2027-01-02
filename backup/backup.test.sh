#!/usr/bin/env bash
# Runs backup.sh with a fake clock and stub date, sleep and pg_dump on PATH.
# Passes if a dump is written. Meant to run inside the backup image (see the backup-test Makefile target).
set -euo pipefail

usage() {
  cat <<USAGE
Usage: backup.test.sh [--help]

  Runs backup.sh under timeout 5 with a fake clock that starts at 01:00 and
  jumps 12 h per long sleep, then checks that a bank-*.dump was written.
  Needs the real date, sleep and timeout on PATH (run inside the backup image).
  Exit codes: 0 pass, 1 no dump written, 2 bad usage.
USAGE
}

case "${1:-}" in
  --help | -h) usage; exit 0 ;;
  "") ;;
  *) usage >&2; exit 2 ;;
esac

SCRIPT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
REAL_DATE=$(command -v date)
REAL_SLEEP=$(command -v sleep)
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

export REAL_DATE REAL_SLEEP
export FAKE_NOW_FILE="$WORK/now"
export BACKUP_DIR="$WORK/backups"
export STARTED_MARKER="$WORK/started"
STUB_DIR="$WORK/stubs"
mkdir -p "$BACKUP_DIR" "$STUB_DIR"
# Start at 01:00 local: busybox date cannot parse "today 01:00", so count from local midnight.
IFS=: read -r hour minute second <<< "$("$REAL_DATE" +%H:%M:%S)"
seconds_since_midnight=$((10#$hour * 3600 + 10#$minute * 60 + 10#$second))
echo $(( $("$REAL_DATE" +%s) - seconds_since_midnight + 3600 )) > "$FAKE_NOW_FILE"

# date: reports the fake clock.
cat > "$STUB_DIR/date" <<'STUB'
#!/usr/bin/env bash
exec "$REAL_DATE" -d "@$(cat "$FAKE_NOW_FILE")" "$@"
STUB

# sleep: a long sleep is a suspended wait (really sleeps 600 s); short sleeps jump the clock 12 h.
cat > "$STUB_DIR/sleep" <<'STUB'
#!/usr/bin/env bash
if (( $1 > 60 )); then exec "$REAL_SLEEP" 600; fi
echo $(( $(cat "$FAKE_NOW_FILE") + 43200 )) > "$FAKE_NOW_FILE"
STUB

# pg_dump: writes a small file to the --file= path.
cat > "$STUB_DIR/pg_dump" <<'STUB'
#!/usr/bin/env bash
for arg in "$@"; do
  case "$arg" in
    --file=*) printf 'fake dump\n' > "${arg#--file=}" ;;
  esac
done
STUB

chmod 0755 "$STUB_DIR/date" "$STUB_DIR/sleep" "$STUB_DIR/pg_dump"

# Output goes to a file, not a pipe, so a lingering child cannot hold the test open.
PATH="$STUB_DIR:$PATH" timeout 5 bash "$SCRIPT_DIR/backup.sh" > "$WORK/out.log" 2>&1 || true

if compgen -G "$BACKUP_DIR/bank-*.dump" > /dev/null; then
  echo "PASS: dump written"
  exit 0
fi
echo "FAIL: no bank-*.dump written; backup.sh output:" >&2
cat "$WORK/out.log" >&2
exit 1
