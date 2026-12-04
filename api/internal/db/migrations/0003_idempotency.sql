-- Idempotency-Key support for money POSTs. A row is claimed (status_code and response_body NULL)
-- before the handler runs and completed after it succeeds; the primary key makes the claim atomic.
CREATE TABLE idempotency_keys (
    user_id       bigint      NOT NULL REFERENCES users (id),
    key           text        NOT NULL,
    request_hash  bytea       NOT NULL,
    status_code   int,
    response_body bytea,
    created_at    timestamptz NOT NULL,
    PRIMARY KEY (user_id, key)
);

-- The daily clean-up deletes by age.
CREATE INDEX idempotency_keys_created_at_idx ON idempotency_keys (created_at);
