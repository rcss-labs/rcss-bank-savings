package db_test

import (
	"database/sql"
	"testing"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/testutil"
)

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
	_, err = d.Exec(`INSERT INTO reward_settings (kid_id, forecast_window_months, forecast_extra_agorot) VALUES (NULL, 3, 2000)`)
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
	if err := d.QueryRow(`INSERT INTO challenges (name, description, applies_to_all, starts_on, ends_on, kind, bonus_agorot, active)
		VALUES ('c', '', true, '2026-01-01', '2026-02-01', 'parent_decides', 0, true) RETURNING id`).Scan(&challenge); err != nil {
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
	const insert = `INSERT INTO awards (kid_id, source_kind, streak_rule_id, title, period_month, recap_month, earned_on,
		bonus_agorot, status, waiting_reason) VALUES ($1, $2, NULL, 't', NULL, '2026-03-01', '2026-03-05', $3, $4, $5)`
	cases := []struct {
		name   string
		kind   string
		bonus  int64
		status string
		reason any
	}{
		{"paid without ledger entry", "manual", 100, "paid", nil},
		{"waiting without reason", "manual", 100, "waiting", nil},
		{"no_bonus with a bonus", "manual", 100, "no_bonus", nil},
		{"streak without rule", "streak", 0, "no_bonus", nil},
	}
	for _, c := range cases {
		_, err := d.Exec(insert, kid, c.kind, c.bonus, c.status, c.reason)
		t.Run(c.name, func(t *testing.T) { requireSQLState(t, err, sqlstateCheck) })
	}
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
