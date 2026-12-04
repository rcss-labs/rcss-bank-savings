#!/usr/bin/env bash
# Checks the web image (nginx) against a running compose stack.
set -euo pipefail

usage() {
  cat <<USAGE
Usage: $(basename "$0") [BASE_URL]

Checks routing, caching and security headers of the web service.
BASE_URL defaults to http://127.0.0.1:8080 (the stack's published web port).
Set WEB_COMPOSE_PROJECT to a compose project name to also check that the web
container cannot resolve or reach the database.
Exit code: 0 when every check passes, otherwise the number of failed checks
(capped at 100); 101 for bad usage or when the stack is unreachable.
USAGE
}

case "${1:-}" in
  -h | --help)
    usage
    exit 0
    ;;
esac
if [ "$#" -gt 1 ]; then
  usage >&2
  exit 101
fi

base_url="${1:-http://127.0.0.1:8080}"
base_url="${base_url%/}"
failures=0

pass() { printf 'ok   %s\n' "$1"; }
fail() {
  printf 'FAIL %s\n' "$1" >&2
  failures=$((failures + 1))
}

# Fetches a URL; sets status, headers (lower-cased header block) and body.
fetch() {
  local header_file body_file
  header_file="$(mktemp)"
  body_file="$(mktemp)"
  if ! status="$(curl -s --max-time 10 -D "$header_file" -o "$body_file" -w '%{http_code}' "$@")"; then
    rm -f "$header_file" "$body_file"
    echo "cannot reach $base_url (is the stack up?)" >&2
    exit 101
  fi
  headers="$(tr -d '\r' <"$header_file" | tr '[:upper:]' '[:lower:]')"
  body="$(cat "$body_file")"
  rm -f "$header_file" "$body_file"
}

expect_status() { # label expected
  if [ "$status" = "$2" ]; then pass "$1: status $2"; else fail "$1: status $status, expected $2"; fi
}

expect_header() { # label "name: value" (compared case-insensitively, exact line)
  local wanted
  wanted="$(printf '%s' "$2" | tr '[:upper:]' '[:lower:]')"
  if printf '%s\n' "$headers" | grep -qxF -- "$wanted"; then
    pass "$1: header $2"
  else
    fail "$1: missing header $2"
  fi
}

expect_security_headers() { # label
  expect_header "$1" "Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
  expect_header "$1" "X-Content-Type-Options: nosniff"
  expect_header "$1" "X-Frame-Options: DENY"
  expect_header "$1" "Referrer-Policy: no-referrer"
  expect_header "$1" "Cross-Origin-Opener-Policy: same-origin"
  expect_header "$1" "Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()"
  if printf '%s\n' "$headers" | grep -q '^strict-transport-security:'; then
    fail "$1: Strict-Transport-Security must not be set"
  else
    pass "$1: no Strict-Transport-Security"
  fi
}

fetch "$base_url/healthz"
expect_status "/healthz" 200

fetch "$base_url/"
expect_status "/" 200
if printf '%s\n' "$headers" | grep -q '^content-type: text/html'; then pass "/: html content type"; else fail "/: content type is not text/html"; fi
expect_header "/" "Cache-Control: no-cache"
expect_security_headers "/"
index_body="$body"
if printf '%s' "$index_body" | grep -qi '<html'; then pass "/: body is html"; else fail "/: body is not html"; fi
if printf '%s\n' "$headers" | grep -Eq '^server: .*[0-9]'; then fail "/: Server header carries a version"; else pass "/: no Server version"; fi

fetch "$base_url/parent/plans/5"
expect_status "/parent/plans/5" 200
expect_header "/parent/plans/5" "Cache-Control: no-cache"
expect_security_headers "/parent/plans/5"
if [ "$body" = "$index_body" ]; then pass "/parent/plans/5: serves index.html"; else fail "/parent/plans/5: body differs from index.html"; fi

asset_path="$(printf '%s' "$index_body" | grep -oE '/assets/[^"]+\.(js|css)' | head -n 1 || true)"
if [ -z "$asset_path" ]; then
  fail "index.html names no /assets/ file"
else
  fetch "$base_url$asset_path"
  expect_status "$asset_path" 200
  expect_header "$asset_path" "Cache-Control: public, max-age=31536000, immutable"
  expect_security_headers "$asset_path"
fi

fetch "$base_url/api/v1/health"
expect_status "/api/v1/health" 200
expect_security_headers "/api/v1/health"
if [ "$body" = '{"status":"ok"}' ]; then pass "/api/v1/health: body"; else fail "/api/v1/health: body '$body'"; fi

# TODO(backend Task 8): once the api answers unknown routes with its JSON error
# shape, also assert a JSON content type and body here.
# An unknown api path must reach the api (its own 404), never the SPA fallback.
fetch "$base_url/api/v1/nope"
expect_status "/api/v1/nope" 404
if printf '%s\n' "$headers" | grep -q '^content-type: text/html' || printf '%s' "$body" | grep -qi '<html'; then
  fail "/api/v1/nope: got HTML (index.html fallback?)"
else
  pass "/api/v1/nope: not HTML"
fi

fetch -X POST -H 'Content-Type: application/json' \
  -d '{"username":"no-such-user","password":"wrong-password"}' "$base_url/api/v1/auth/login"
expect_status "POST /api/v1/auth/login" 401
if printf '%s\n' "$headers" | grep -q '^content-type: application/json'; then pass "login: json content type"; else fail "login: content type is not application/json"; fi
if printf '%s' "$body" | grep -q '"code":"invalid_credentials"'; then pass "login: json error shape"; else fail "login: body '$body' lacks the invalid_credentials error"; fi

# Network isolation: web shares a network with api only, never with db.
if [ -n "${WEB_COMPOSE_PROJECT:-}" ]; then
  if docker compose -p "$WEB_COMPOSE_PROJECT" exec -T web getent hosts db >/dev/null 2>&1; then
    fail "web can resolve db"
  else
    pass "web cannot resolve db"
  fi
  if docker compose -p "$WEB_COMPOSE_PROJECT" exec -T web getent hosts api >/dev/null 2>&1; then
    pass "web resolves api"
  else
    fail "web cannot resolve api"
  fi
fi

if [ "$failures" -gt 0 ]; then
  printf '%d check(s) failed\n' "$failures" >&2
  exit $((failures > 100 ? 100 : failures))
fi
echo "all checks passed"
