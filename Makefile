TEST_DATABASE_URL ?= postgres://bank:bank-test-only@127.0.0.1:55442/bank_test?sslmode=disable

.PHONY: test-db-up test test-db-down fmt vet up down dev-api web-install web-image-test web-lint web-test web-build e2e test-all backup-test

# Idempotent; waits until the shared test database is healthy.
test-db-up:
	docker compose -f compose.test.yaml up -d --wait

test: test-db-up
	cd api && TEST_DATABASE_URL='$(TEST_DATABASE_URL)' go test ./...

test-db-down:
	docker compose -f compose.test.yaml down

fmt:
	cd api && gofmt -w .

vet:
	cd api && go vet ./...

up:
	docker compose up -d --build --wait

down:
	docker compose down

# api and db for `npm run dev`; api is published on 127.0.0.1:8080 only.
dev-api:
	docker compose -f compose.yaml -f compose.dev.yaml up -d --build --wait db api

web-install:
	cd web && npm ci

web-lint:
	cd web && npm run lint

web-test:
	cd web && npm test

web-build:
	cd web && npm run build

# Checks the running stack's web service on WEB_PORT (default 8080, as in compose.yaml).
# Set WEB_COMPOSE_PROJECT to also check that web cannot reach db.
web-image-test:
	web/nginx.test.sh http://127.0.0.1:$(or $(WEB_PORT),8080)

# Backup loop test: runs backup.sh in the backup image with a fake clock and stub date, sleep and pg_dump.
backup-test:
	docker build -t bank-backup-test ./backup
	docker run --rm --init --network none -v "$(CURDIR)/backup:/test:ro" --entrypoint /bin/bash bank-backup-test /test/backup.test.sh

# End-to-end: the real stack (compose.e2e.yaml) plus Playwright. E2E_PROJECT and E2E_PORT let two worktrees
# run at once. The stack is always brought down with its volumes; the exit code is Playwright's.
E2E_PROJECT ?= bank-e2e
E2E_PORT ?= 58080
E2E_COMPOSE = docker compose -p $(E2E_PROJECT) -f compose.yaml -f compose.e2e.yaml

e2e:
	@[ -d web/node_modules ] || (cd web && npm ci)
	@cd web && npx playwright install chromium webkit
	@export POSTGRES_PASSWORD=e2e-throwaway-password E2E_PORT=$(E2E_PORT) E2E_PROJECT=$(E2E_PROJECT); \
	trap '$(E2E_COMPOSE) down --volumes --remove-orphans' EXIT INT TERM; \
	$(E2E_COMPOSE) down --volumes --remove-orphans; \
	$(E2E_COMPOSE) up -d --build --wait db api web && \
	(cd web && npx playwright test -c e2e/playwright.config.ts)

test-all: test web-lint web-test web-build e2e
