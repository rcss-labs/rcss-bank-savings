-- Deposit requests: a kid asks a parent to put money into a plan. Amounts are agorot.
-- A request is decided once: deposited (linked to the ledger deposit it produced), declined (with an optional reason)
-- or cancelled by the kid. The checks below keep each status consistent with its decision columns.

CREATE TABLE deposit_requests (
    id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    kid_id           bigint NOT NULL REFERENCES users (id),
    plan_id          bigint NOT NULL REFERENCES plans (id),
    amount_agorot    bigint NOT NULL CHECK (amount_agorot > 0),
    source           text NOT NULL CHECK (source IN ('pocket_money', 'external')),
    note             text NOT NULL DEFAULT '' CHECK (char_length(note) <= 200),
    status           text NOT NULL DEFAULT 'pending'
                     CHECK (status IN ('pending', 'deposited', 'declined', 'cancelled', 'expired')),
    created_at       timestamptz NOT NULL DEFAULT now(),
    decided_at       timestamptz,
    decided_by       bigint REFERENCES users (id),
    decline_reason   text NOT NULL DEFAULT '' CHECK (char_length(decline_reason) <= 200),
    ledger_entry_id  bigint UNIQUE REFERENCES ledger_entries (id),
    CONSTRAINT deposit_requests_deposited_ledger_check CHECK ((status = 'deposited') = (ledger_entry_id IS NOT NULL)),
    CONSTRAINT deposit_requests_decided_check CHECK ((status = 'pending') = (decided_at IS NULL)),
    CONSTRAINT deposit_requests_decider_check CHECK (decided_by IS NULL OR status IN ('deposited', 'declined')),
    CONSTRAINT deposit_requests_reason_check CHECK (decline_reason = '' OR status = 'declined')
);
CREATE INDEX deposit_requests_plan_status_idx ON deposit_requests (plan_id, status);
CREATE INDEX deposit_requests_kid_created_idx ON deposit_requests (kid_id, created_at);

-- Requests can be switched off bank-wide or per kid. The reminder start day is a bank-wide setting only.
ALTER TABLE reward_settings
    ADD COLUMN requests_enabled boolean NOT NULL DEFAULT true,
    ADD COLUMN reminder_start_day integer CHECK (reminder_start_day BETWEEN 1 AND 28);
UPDATE reward_settings SET reminder_start_day = 15 WHERE kid_id IS NULL;
ALTER TABLE reward_settings
    ADD CONSTRAINT reward_settings_start_day_bank_only CHECK ((kid_id IS NULL) = (reminder_start_day IS NOT NULL));

-- New achievement kinds for on-time and deposited requests, and a day of the month for requests_on_time.
ALTER TABLE achievements DROP CONSTRAINT achievements_kind_check;
ALTER TABLE achievements
    ADD CONSTRAINT achievements_kind_check CHECK (kind IN
        ('interest_total', 'balance_multiple', 'plans_held_to_end', 'goals_reached',
         'streak_completed', 'challenges_completed', 'parent_awarded', 'requests_deposited', 'requests_on_time')),
    ADD COLUMN day_of_month integer CHECK (day_of_month IS NULL OR day_of_month BETWEEN 1 AND 28);

-- A monthly challenge for requests, with the same day of the month option.
ALTER TABLE challenges DROP CONSTRAINT challenges_kind_check;
ALTER TABLE challenges
    ADD CONSTRAINT challenges_kind_check CHECK (kind IN
        ('deposit_total', 'no_withdrawals', 'goal_reached', 'balance_at_least', 'parent_decides', 'requests_every_month')),
    ADD COLUMN day_of_month integer CHECK (day_of_month IS NULL OR day_of_month BETWEEN 1 AND 28);
