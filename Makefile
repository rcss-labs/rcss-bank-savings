TEST_DATABASE_URL ?= postgres://bank:bank-test-only@127.0.0.1:55442/bank_test?sslmode=disable

.PHONY: test-db-up test test-db-down fmt vet up down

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
