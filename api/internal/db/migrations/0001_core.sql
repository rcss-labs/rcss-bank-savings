CREATE TABLE users (
    id                   bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    role                 text NOT NULL CHECK (role IN ('parent', 'kid')),
    username             text NOT NULL,
    display_name         text NOT NULL,
    password_hash        text NOT NULL,
    password_set_at      timestamptz NOT NULL,
    must_change_password boolean NOT NULL DEFAULT false,
    language             text NOT NULL DEFAULT 'he' CHECK (language IN ('he', 'en')),
    pocket_money_agorot  bigint NOT NULL DEFAULT 10000 CHECK (pocket_money_agorot >= 0),
    min_saving_agorot    bigint NOT NULL DEFAULT 2000 CHECK (min_saving_agorot >= 0),
    active               boolean NOT NULL DEFAULT true,
    failed_attempts      integer NOT NULL DEFAULT 0,
    locked_until         timestamptz,
    created_at           timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_username_lower_key ON users (lower(username));

CREATE TABLE password_policies (
    role                text PRIMARY KEY CHECK (role IN ('parent', 'kid')),
    min_length          integer NOT NULL,
    require_lower       boolean NOT NULL,
    require_upper       boolean NOT NULL,
    require_digit       boolean NOT NULL,
    require_symbol      boolean NOT NULL,
    allow_username      boolean NOT NULL,
    expiry_days         integer NOT NULL,
    max_failed_attempts integer NOT NULL,
    lock_minutes        integer NOT NULL
);
INSERT INTO password_policies VALUES
    ('parent', 12, true, true, true, true, false, 0, 5, 5),
    ('kid', 8, true, false, true, false, false, 0, 5, 5);

CREATE TABLE sessions (
    token_hash               bytea PRIMARY KEY,
    user_id                  bigint NOT NULL REFERENCES users (id),
    created_at               timestamptz NOT NULL DEFAULT now(),
    last_seen_at             timestamptz NOT NULL DEFAULT now(),
    password_change_required boolean NOT NULL DEFAULT false
);
CREATE INDEX sessions_user_id_idx ON sessions (user_id);

CREATE TABLE plan_types (
    id                   bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name                 text NOT NULL,
    description          text NOT NULL DEFAULT '',
    accepts_pocket_money boolean NOT NULL,
    accepts_external     boolean NOT NULL,
    accepts_rollover     boolean NOT NULL,
    bonus_rate_bp        integer NOT NULL CHECK (bonus_rate_bp >= 0),
    bonus_months         integer NOT NULL CHECK (bonus_months >= 0),
    base_rate_bp         integer NOT NULL CHECK (base_rate_bp >= 0),
    term_months          integer NOT NULL CHECK (term_months > 0),
    monthly_cap_agorot   bigint CHECK (monthly_cap_agorot IS NULL OR monthly_cap_agorot >= 0),
    total_cap_agorot     bigint CHECK (total_cap_agorot IS NULL OR total_cap_agorot >= 0),
    withdrawal_rule      text NOT NULL CHECK (withdrawal_rule IN ('locked', 'penalty', 'free')),
    penalty_months       integer NOT NULL CHECK (penalty_months >= 0),
    tax_rate_bp          integer NOT NULL CHECK (tax_rate_bp >= 0),
    is_goal              boolean NOT NULL,
    offered              boolean NOT NULL DEFAULT true
);

CREATE TABLE plans (
    id                   bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    kid_id               bigint NOT NULL REFERENCES users (id),
    plan_type_id         bigint NOT NULL REFERENCES plan_types (id),
    name                 text NOT NULL,
    goal_name            text,
    goal_amount_agorot   bigint CHECK (goal_amount_agorot IS NULL OR goal_amount_agorot > 0),
    accepts_pocket_money boolean NOT NULL,
    accepts_external     boolean NOT NULL,
    accepts_rollover     boolean NOT NULL,
    bonus_rate_bp        integer NOT NULL CHECK (bonus_rate_bp >= 0),
    bonus_months         integer NOT NULL CHECK (bonus_months >= 0),
    base_rate_bp         integer NOT NULL CHECK (base_rate_bp >= 0),
    term_months          integer NOT NULL CHECK (term_months > 0),
    monthly_cap_agorot   bigint CHECK (monthly_cap_agorot IS NULL OR monthly_cap_agorot >= 0),
    total_cap_agorot     bigint CHECK (total_cap_agorot IS NULL OR total_cap_agorot >= 0),
    withdrawal_rule      text NOT NULL CHECK (withdrawal_rule IN ('locked', 'penalty', 'free')),
    penalty_months       integer NOT NULL CHECK (penalty_months >= 0),
    tax_rate_bp          integer NOT NULL CHECK (tax_rate_bp >= 0),
    is_goal              boolean NOT NULL,
    opened_on            date NOT NULL,
    bonus_until          date NOT NULL,
    matures_on           date NOT NULL,
    status               text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'matured', 'closed')),
    created_by           bigint NOT NULL REFERENCES users (id),
    created_at           timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX plans_kid_id_idx ON plans (kid_id);

CREATE TABLE ledger_entries (
    id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    plan_id            bigint NOT NULL REFERENCES plans (id),
    kind               text NOT NULL CHECK (kind IN
                       ('deposit', 'interest', 'bonus', 'withdrawal', 'penalty', 'tax', 'payout', 'reversal')),
    amount_agorot      bigint NOT NULL,
    source             text CHECK (source IS NULL OR source IN ('pocket_money', 'external', 'rollover')),
    effective_date     date NOT NULL,
    interest_month     date CHECK (interest_month IS NULL OR extract(day from interest_month) = 1),
    reverses_entry_id  bigint UNIQUE REFERENCES ledger_entries (id),
    group_id           uuid,
    profit_part_agorot bigint,
    tax_rate_bp        integer,
    tax_waived         boolean NOT NULL DEFAULT false,
    note               text NOT NULL DEFAULT '',
    created_by         bigint REFERENCES users (id),
    created_at         timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ledger_entries_sign_check CHECK (
        (kind IN ('deposit', 'interest', 'bonus') AND amount_agorot >= 0)
        OR (kind IN ('withdrawal', 'penalty', 'tax', 'payout') AND amount_agorot <= 0)
        OR kind = 'reversal'),
    -- Zero is meaningful only for interest (a month that earned nothing).
    CONSTRAINT ledger_entries_nonzero_check CHECK (amount_agorot <> 0 OR kind = 'interest'),
    -- Interest rows must name their month so the unique index below cannot be bypassed with NULL.
    CONSTRAINT ledger_entries_interest_requires_month_check CHECK ((kind = 'interest') = (interest_month IS NOT NULL)),
    CONSTRAINT ledger_entries_deposit_source_check CHECK ((kind = 'deposit') = (source IS NOT NULL)),
    CONSTRAINT ledger_entries_reversal_link_check CHECK ((kind = 'reversal') = (reverses_entry_id IS NOT NULL))
);
CREATE INDEX ledger_entries_plan_id_idx ON ledger_entries (plan_id, effective_date);
CREATE UNIQUE INDEX ledger_entries_interest_month_key ON ledger_entries (plan_id, interest_month)
    WHERE kind = 'interest';

CREATE FUNCTION ledger_entries_reject_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'ledger_entries is append-only: % is not allowed', TG_OP
        USING ERRCODE = 'restrict_violation';
END;
$$;

CREATE TRIGGER ledger_entries_append_only
    BEFORE UPDATE OR DELETE ON ledger_entries
    FOR EACH ROW EXECUTE FUNCTION ledger_entries_reject_change();

CREATE TRIGGER ledger_entries_no_truncate
    BEFORE TRUNCATE ON ledger_entries
    FOR EACH STATEMENT EXECUTE FUNCTION ledger_entries_reject_change();

-- NOTE: `SELECT e.*` is expanded when the view is created. If ledger_entries gains
-- columns, the view must be dropped and recreated to expose them.
-- Entries that still count: not a reversal, and not cancelled by one.
CREATE VIEW ledger_entries_live AS
SELECT e.*
FROM ledger_entries e
WHERE e.kind <> 'reversal'
  AND NOT EXISTS (SELECT 1 FROM ledger_entries r WHERE r.reverses_entry_id = e.id);

CREATE TABLE audit_log (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    actor_id     bigint REFERENCES users (id),
    action       text NOT NULL,
    subject_type text NOT NULL,
    subject_id   bigint,
    detail       jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at   timestamptz NOT NULL DEFAULT now()
);
