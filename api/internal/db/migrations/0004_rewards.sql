-- Reward tables. Months are dates on the first of the month. Amounts are agorot.
-- Numbered 0004 on purpose: 0003 belongs to a parallel branch; the migrator sorts by name and skips applied versions.

CREATE TABLE reward_settings (
    id                         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    kid_id                     bigint REFERENCES users (id),
    streaks_enabled            boolean NOT NULL DEFAULT true,
    challenges_enabled         boolean NOT NULL DEFAULT true,
    achievements_enabled       boolean NOT NULL DEFAULT true,
    forecast_enabled           boolean NOT NULL DEFAULT true,
    simulator_enabled          boolean NOT NULL DEFAULT true,
    earnings_enabled           boolean NOT NULL DEFAULT true,
    recap_enabled              boolean NOT NULL DEFAULT true,
    monthly_bonus_limit_agorot bigint NOT NULL DEFAULT 0 CHECK (monthly_bonus_limit_agorot >= 0),
    forecast_window_months     integer CHECK (forecast_window_months BETWEEN 1 AND 12),
    forecast_extra_agorot      bigint CHECK (forecast_extra_agorot > 0),
    -- The forecast knobs live on the bank-wide row only.
    CONSTRAINT reward_settings_window_bank_only CHECK ((kid_id IS NULL) = (forecast_window_months IS NOT NULL)),
    CONSTRAINT reward_settings_extra_bank_only CHECK ((kid_id IS NULL) = (forecast_extra_agorot IS NOT NULL))
);
-- One row per kid and exactly one bank-wide row (kid_id NULL maps to 0).
CREATE UNIQUE INDEX reward_settings_kid_key ON reward_settings ((coalesce(kid_id, 0)));
INSERT INTO reward_settings (kid_id, forecast_window_months, forecast_extra_agorot) VALUES (NULL, 3, 2000);

CREATE TABLE streak_rules (
    id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name           text NOT NULL,
    applies_to_all boolean NOT NULL,
    amount_agorot  bigint NOT NULL CHECK (amount_agorot > 0),
    months         integer NOT NULL CHECK (months BETWEEN 1 AND 36),
    bonus_agorot   bigint NOT NULL CHECK (bonus_agorot >= 0),
    repeats        boolean NOT NULL,
    active         boolean NOT NULL,
    counts_from    date NOT NULL CHECK (extract(day from counts_from) = 1),
    created_by     bigint REFERENCES users (id),
    created_at     timestamptz NOT NULL DEFAULT now(),
    deleted_at     timestamptz
);

CREATE TABLE streak_rule_kids (
    rule_id bigint NOT NULL REFERENCES streak_rules (id),
    kid_id  bigint NOT NULL REFERENCES users (id),
    PRIMARY KEY (rule_id, kid_id)
);

CREATE TABLE streak_progress (
    rule_id     bigint NOT NULL REFERENCES streak_rules (id),
    kid_id      bigint NOT NULL REFERENCES users (id),
    run_count   integer NOT NULL DEFAULT 0 CHECK (run_count >= 0),
    completions integer NOT NULL DEFAULT 0 CHECK (completions >= 0),
    PRIMARY KEY (rule_id, kid_id)
);

CREATE TABLE challenges (
    id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name              text NOT NULL,
    description       text NOT NULL,
    applies_to_all    boolean NOT NULL,
    starts_on         date NOT NULL,
    ends_on           date NOT NULL,
    kind              text NOT NULL CHECK (kind IN
                      ('deposit_total', 'no_withdrawals', 'goal_reached', 'balance_at_least', 'parent_decides')),
    amount_agorot     bigint CHECK (amount_agorot IS NULL OR amount_agorot > 0),
    source            text CHECK (source IS NULL OR source IN ('pocket_money', 'external')),
    condition_plan_id bigint REFERENCES plans (id),
    bonus_agorot      bigint NOT NULL CHECK (bonus_agorot >= 0),
    bonus_plan_id     bigint REFERENCES plans (id),
    active            boolean NOT NULL,
    created_by        bigint NOT NULL REFERENCES users (id),
    created_at        timestamptz NOT NULL DEFAULT now(),
    deleted_at        timestamptz,
    CONSTRAINT challenges_dates_check CHECK (ends_on >= starts_on)
);

CREATE TABLE challenge_kids (
    challenge_id bigint NOT NULL REFERENCES challenges (id),
    kid_id       bigint NOT NULL REFERENCES users (id),
    PRIMARY KEY (challenge_id, kid_id)
);

CREATE TABLE achievements (
    id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name             text NOT NULL,
    description      text NOT NULL,
    icon             text NOT NULL,
    kind             text NOT NULL CHECK (kind IN
                     ('interest_total', 'balance_multiple', 'plans_held_to_end', 'goals_reached',
                      'streak_completed', 'challenges_completed', 'parent_awarded')),
    threshold_agorot bigint  CHECK (threshold_agorot IS NULL OR threshold_agorot > 0),
    multiple_percent integer CHECK (multiple_percent IS NULL OR multiple_percent > 0),
    target_count     integer CHECK (target_count IS NULL OR target_count > 0),
    streak_rule_id   bigint REFERENCES streak_rules (id),
    bonus_agorot     bigint NOT NULL CHECK (bonus_agorot >= 0),
    hidden           boolean NOT NULL,
    active           boolean NOT NULL,
    created_by       bigint REFERENCES users (id),
    created_at       timestamptz NOT NULL DEFAULT now(),
    deleted_at       timestamptz
);

CREATE TABLE awards (
    id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    kid_id           bigint NOT NULL REFERENCES users (id),
    source_kind      text NOT NULL CHECK (source_kind IN ('streak', 'challenge', 'achievement', 'manual')),
    streak_rule_id   bigint REFERENCES streak_rules (id),
    challenge_id     bigint REFERENCES challenges (id),
    achievement_id   bigint REFERENCES achievements (id),
    title            text NOT NULL,
    period_month     date CHECK (period_month IS NULL OR extract(day from period_month) = 1),
    recap_month      date NOT NULL CHECK (extract(day from recap_month) = 1),
    earned_on        date NOT NULL,
    bonus_agorot     bigint NOT NULL CHECK (bonus_agorot >= 0),
    status           text NOT NULL CHECK (status IN ('no_bonus', 'due', 'waiting', 'paid', 'declined')),
    waiting_reason   text CHECK (waiting_reason IS NULL OR waiting_reason IN ('monthly_limit', 'no_plan')),
    target_plan_id   bigint REFERENCES plans (id),
    placement_from   date,
    placement_to     date,
    ledger_entry_id  bigint UNIQUE REFERENCES ledger_entries (id),
    decided_by       bigint REFERENCES users (id),
    decided_at       timestamptz,
    created_by       bigint REFERENCES users (id),
    created_at       timestamptz NOT NULL DEFAULT now(),
    -- Exactly the reference matching source_kind is set; manual awards reference none.
    CONSTRAINT awards_source_reference_check CHECK (
        (source_kind = 'streak'      AND streak_rule_id IS NOT NULL AND challenge_id IS NULL AND achievement_id IS NULL)
        OR (source_kind = 'challenge'   AND challenge_id IS NOT NULL AND streak_rule_id IS NULL AND achievement_id IS NULL)
        OR (source_kind = 'achievement' AND achievement_id IS NOT NULL AND streak_rule_id IS NULL AND challenge_id IS NULL)
        OR (source_kind = 'manual'      AND streak_rule_id IS NULL AND challenge_id IS NULL AND achievement_id IS NULL)),
    CONSTRAINT awards_period_only_streak_check CHECK ((source_kind = 'streak') = (period_month IS NOT NULL)),
    CONSTRAINT awards_waiting_iff_reason_check CHECK ((status = 'waiting') = (waiting_reason IS NOT NULL)),
    CONSTRAINT awards_paid_ledger_check CHECK ((status = 'paid') = (ledger_entry_id IS NOT NULL)),
    CONSTRAINT awards_placement_pair_check CHECK ((placement_from IS NULL) = (placement_to IS NULL)),
    CONSTRAINT awards_placement_order_check CHECK (placement_from IS NULL OR placement_from <= placement_to),
    CONSTRAINT awards_decision_pair_check CHECK ((decided_by IS NULL) = (decided_at IS NULL)),
    CONSTRAINT awards_no_bonus_check CHECK ((bonus_agorot = 0) = (status = 'no_bonus'))
);
CREATE UNIQUE INDEX awards_streak_key ON awards (streak_rule_id, kid_id, period_month) WHERE source_kind = 'streak';
CREATE UNIQUE INDEX awards_challenge_key ON awards (challenge_id, kid_id) WHERE source_kind = 'challenge';
CREATE UNIQUE INDEX awards_achievement_key ON awards (achievement_id, kid_id) WHERE source_kind = 'achievement';
CREATE INDEX awards_kid_status_idx ON awards (kid_id, status);

CREATE TABLE kid_months (
    kid_id              bigint NOT NULL REFERENCES users (id),
    month               date NOT NULL CHECK (extract(day from month) = 1),
    pocket_money_agorot bigint NOT NULL CHECK (pocket_money_agorot >= 0),
    closed_at           timestamptz,
    PRIMARY KEY (kid_id, month)
);

CREATE TABLE monthly_recaps (
    kid_id     bigint NOT NULL REFERENCES users (id),
    month      date NOT NULL CHECK (extract(day from month) = 1),
    data       jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    seen_at    timestamptz,
    PRIMARY KEY (kid_id, month)
);
