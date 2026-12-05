package db_test

import (
	"database/sql"
	"errors"

	"github.com/jackc/pgx/v5/pgconn"
	"testing"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/testutil"
)

// requireConstraint fails unless err is a PostgreSQL error with the SQLSTATE raised by the named constraint,
// so a case cannot pass because some other constraint fired.
func requireConstraint(t *testing.T, err error, code, constraint string) {
	t.Helper()
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) {
		t.Fatalf("expected constraint %s, got %v", constraint, err)
	}
	if pgErr.Code != code || pgErr.ConstraintName != constraint {
		t.Fatalf("got %s on %q (%s), want %s on %q", pgErr.Code, pgErr.ConstraintName, pgErr.Message, code, constraint)
	}
}

// kidOf returns the kid owning the plan created by seedPlan.
func kidOf(t *testing.T, d *sql.DB, planID int64) int64 {
	t.Helper()
	var kid int64
	if err := d.QueryRow(`SELECT kid_id FROM plans WHERE id = $1`, planID).Scan(&kid); err != nil {
		t.Fatal(err)
	}
	return kid
}

func TestMigrate_NumberingGapIsAccepted(t *testing.T) {
	d := testutil.NewDB(t) // fails if the migrator rejects the 0003 gap
	var recorded bool
	if err := d.QueryRow(`SELECT EXISTS (SELECT 1 FROM schema_migrations WHERE version = '0004_rewards.sql')`).Scan(&recorded); err != nil {
		t.Fatal(err)
	}
	if !recorded {
		t.Fatal("0004_rewards.sql was not applied")
	}
}

func TestRewardsSchema_BankSettingsSeeded(t *testing.T) {
	d := testutil.NewDB(t)
	var rows int
	if err := d.QueryRow(`SELECT count(*) FROM reward_settings`).Scan(&rows); err != nil {
		t.Fatal(err)
	}
	if rows != 1 {
		t.Fatalf("reward_settings rows = %d, want 1", rows)
	}
	var allOn bool
	var limit int64
	var window, extra int
	err := d.QueryRow(`SELECT streaks_enabled AND challenges_enabled AND achievements_enabled AND forecast_enabled
		AND simulator_enabled AND earnings_enabled AND recap_enabled,
		monthly_bonus_limit_agorot, forecast_window_months, forecast_extra_agorot
		FROM reward_settings WHERE kid_id IS NULL`).Scan(&allOn, &limit, &window, &extra)
	if err != nil {
		t.Fatal(err)
	}
	if !allOn || limit != 0 || window != 3 || extra != 2000 {
		t.Fatalf("bank row = allOn %v limit %d window %d extra %d", allOn, limit, window, extra)
	}
}

func TestRewardsSchema_OneSettingsRowPerKid(t *testing.T) {
	d := testutil.NewDB(t)
	kid := kidOf(t, d, seedPlan(t, d))
	if _, err := d.Exec(`INSERT INTO reward_settings (kid_id) VALUES ($1)`, kid); err != nil {
		t.Fatalf("first kid row: %v", err)
	}
	_, err := d.Exec(`INSERT INTO reward_settings (kid_id) VALUES ($1)`, kid)
	requireSQLState(t, err, sqlstateUnique)
	_, err = d.Exec(`INSERT INTO reward_settings (kid_id, forecast_window_months, forecast_extra_agorot, reminder_start_day) VALUES (NULL, 3, 2000, 15)`)
	requireSQLState(t, err, sqlstateUnique)
}

func TestRewardsSchema_AwardUniqueKeys(t *testing.T) {
	d := testutil.NewDB(t)
	kid := kidOf(t, d, seedPlan(t, d))
	var rule, challenge, achievement int64
	if err := d.QueryRow(`INSERT INTO streak_rules (name, applies_to_all, amount_agorot, months, bonus_agorot, repeats, active, counts_from)
		VALUES ('r', true, 1000, 3, 500, false, true, '2026-01-01') RETURNING id`).Scan(&rule); err != nil {
		t.Fatal(err)
	}
	if err := d.QueryRow(`INSERT INTO challenges (name, description, applies_to_all, starts_on, ends_on, kind, bonus_agorot, active, created_by)
		VALUES ('c', '', true, '2026-01-01', '2026-02-01', 'parent_decides', 0, true, $1) RETURNING id`, kid).Scan(&challenge); err != nil {
		t.Fatal(err)
	}
	if err := d.QueryRow(`INSERT INTO achievements (name, description, icon, kind, bonus_agorot, hidden, active)
		VALUES ('a', '', 'star', 'parent_awarded', 0, false, true) RETURNING id`).Scan(&achievement); err != nil {
		t.Fatal(err)
	}

	const base = `INSERT INTO awards (kid_id, source_kind, streak_rule_id, challenge_id, achievement_id, title,
		period_month, recap_month, earned_on, bonus_agorot, status) VALUES ($1, $2, $3, $4, $5, 't', $6, '2026-03-01', '2026-03-05', 0, 'no_bonus')`
	cases := []struct {
		name string
		args []any
	}{
		{"streak", []any{kid, "streak", rule, nil, nil, "2026-03-01"}},
		{"challenge", []any{kid, "challenge", nil, challenge, nil, nil}},
		{"achievement", []any{kid, "achievement", nil, nil, achievement, nil}},
	}
	for _, c := range cases {
		if _, err := d.Exec(base, c.args...); err != nil {
			t.Fatalf("%s first insert: %v", c.name, err)
		}
		_, err := d.Exec(base, c.args...)
		t.Run(c.name, func(t *testing.T) { requireSQLState(t, err, sqlstateUnique) })
	}
	manual := []any{kid, "manual", nil, nil, nil, nil}
	for i := 0; i < 2; i++ {
		if _, err := d.Exec(base, manual...); err != nil {
			t.Fatalf("manual award %d: %v", i+1, err)
		}
	}
}

func TestRewardsSchema_AwardStatusChecks(t *testing.T) {
	d := testutil.NewDB(t)
	kid := kidOf(t, d, seedPlan(t, d))
	var rule, achievement int64
	if err := d.QueryRow(`INSERT INTO streak_rules (name, applies_to_all, amount_agorot, months, bonus_agorot, repeats, active, counts_from)
		VALUES ('r', true, 1000, 3, 500, false, true, '2026-01-01') RETURNING id`).Scan(&rule); err != nil {
		t.Fatal(err)
	}
	if err := d.QueryRow(`INSERT INTO achievements (name, description, icon, kind, bonus_agorot, hidden, active)
		VALUES ('a', '', 'star', 'parent_awarded', 0, false, true) RETURNING id`).Scan(&achievement); err != nil {
		t.Fatal(err)
	}
	const insert = `INSERT INTO awards (kid_id, source_kind, streak_rule_id, achievement_id, title, period_month, recap_month,
		earned_on, bonus_agorot, status, waiting_reason, placement_from, placement_to, decided_by, decided_at)
		VALUES ($1, $2, $3, $4, 't', $5, '2026-03-01', '2026-03-05', $6, $7, $8, $9, $10, $11, $12)`
	cases := []struct {
		name       string
		kind       string
		rule       any
		achieve    any
		period     any
		bonus      int64
		status     string
		reason     any
		pFrom, pTo any
		by, at     any
		constraint string
	}{
		{name: "paid without ledger entry", kind: "manual", bonus: 100, status: "paid", constraint: "awards_paid_ledger_check"},
		{name: "waiting without reason", kind: "manual", bonus: 100, status: "waiting", constraint: "awards_waiting_iff_reason_check"},
		{name: "no_bonus with a bonus", kind: "manual", bonus: 100, status: "no_bonus", constraint: "awards_no_bonus_check"},
		{name: "streak without rule", kind: "streak", period: "2026-03-01", status: "no_bonus", constraint: "awards_source_reference_check"},
		{name: "streak without period month", kind: "streak", rule: rule, status: "no_bonus", constraint: "awards_period_only_streak_check"},
		{name: "manual with an achievement", kind: "manual", achieve: achievement, status: "no_bonus", constraint: "awards_source_reference_check"},
		{name: "challenge with a streak rule", kind: "challenge", rule: rule, status: "no_bonus", constraint: "awards_source_reference_check"},
		{name: "placement from without to", kind: "manual", status: "no_bonus", pFrom: "2026-03-01", constraint: "awards_placement_pair_check"},
		{name: "placement from after to", kind: "manual", status: "no_bonus", pFrom: "2026-04-01", pTo: "2026-03-01", constraint: "awards_placement_order_check"},
		{name: "decided_by without decided_at", kind: "manual", status: "no_bonus", by: kid, constraint: "awards_decision_pair_check"},
	}
	for _, c := range cases {
		_, err := d.Exec(insert, kid, c.kind, c.rule, c.achieve, c.period, c.bonus, c.status, c.reason, c.pFrom, c.pTo, c.by, c.at)
		t.Run(c.name, func(t *testing.T) { requireConstraint(t, err, sqlstateCheck, c.constraint) })
	}
}

func TestRewardsSchema_OptionalNumbersArePositive(t *testing.T) {
	d := testutil.NewDB(t)
	kid := kidOf(t, d, seedPlan(t, d))
	_, err := d.Exec(`INSERT INTO challenges (name, description, applies_to_all, starts_on, ends_on, kind, amount_agorot, bonus_agorot, active, created_by)
		VALUES ('c', '', true, '2026-01-01', '2026-02-01', 'deposit_total', 0, 0, true, $1)`, kid)
	requireConstraint(t, err, sqlstateCheck, "challenges_amount_agorot_check")
	for _, col := range []string{"threshold_agorot", "multiple_percent", "target_count"} {
		_, err := d.Exec(`INSERT INTO achievements (name, description, icon, kind, ` + col + `, bonus_agorot, hidden, active)
			VALUES ('a', '', 'star', 'parent_awarded', 0, 0, false, true)`)
		requireConstraint(t, err, sqlstateCheck, "achievements_"+col+"_check")
	}
}

func TestRewardsSchema_StreakProgressDefaultsToZero(t *testing.T) {
	d := testutil.NewDB(t)
	kid := kidOf(t, d, seedPlan(t, d))
	var rule int64
	if err := d.QueryRow(`INSERT INTO streak_rules (name, applies_to_all, amount_agorot, months, bonus_agorot, repeats, active, counts_from)
		VALUES ('r', true, 1000, 3, 500, false, true, '2026-01-01') RETURNING id`).Scan(&rule); err != nil {
		t.Fatal(err)
	}
	var run, done int
	if err := d.QueryRow(`INSERT INTO streak_progress (rule_id, kid_id) VALUES ($1, $2) RETURNING run_count, completions`, rule, kid).Scan(&run, &done); err != nil {
		t.Fatal(err)
	}
	if run != 0 || done != 0 {
		t.Fatalf("defaults = %d, %d", run, done)
	}
}

func TestRewardsSchema_ChallengeRequiresCreator(t *testing.T) {
	d := testutil.NewDB(t)
	_, err := d.Exec(`INSERT INTO challenges (name, description, applies_to_all, starts_on, ends_on, kind, bonus_agorot, active)
		VALUES ('c', '', true, '2026-01-01', '2026-02-01', 'parent_decides', 0, true)`)
	requireSQLState(t, err, "23502")
}

func TestRewardsSchema_KidMonthOncePerMonth(t *testing.T) {
	d := testutil.NewDB(t)
	kid := kidOf(t, d, seedPlan(t, d))
	const insert = `INSERT INTO kid_months (kid_id, month, pocket_money_agorot) VALUES ($1, $2, 10000)`
	if _, err := d.Exec(insert, kid, "2026-03-01"); err != nil {
		t.Fatal(err)
	}
	_, err := d.Exec(insert, kid, "2026-03-01")
	requireSQLState(t, err, sqlstateUnique)
	_, err = d.Exec(insert, kid, "2026-03-15")
	requireSQLState(t, err, sqlstateCheck)
}
