TEST_DATABASE_URL ?= postgres://bank:bank-test-only@127.0.0.1:55442/bank_test?sslmode=disable

.PHONY: test-db-up test test-db-down fmt vet up down dev-api web-install web-image-test web-lint web-test web-build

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

# Checks the running stack's web service; WEB_URL defaults to the published port.
web-image-test:
	web/nginx.test.sh $(WEB_URL)
