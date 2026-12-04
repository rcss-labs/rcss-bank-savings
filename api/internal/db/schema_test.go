package db_test

import (
	"context"
	"database/sql"
	"strings"
	"testing"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/testutil"
)

// seedPlan inserts a kid, a plan type and a plan, returning the plan id.
func seedPlan(t *testing.T, d *sql.DB) int64 {
	t.Helper()
	ctx := context.Background()
	var kidID, typeID, planID int64
	if err := d.QueryRowContext(ctx, `INSERT INTO users (role, username, display_name, password_hash, password_set_at)
		VALUES ('kid', 'dana', 'Dana', 'x', now()) RETURNING id`).Scan(&kidID); err != nil {
		t.Fatalf("insert user: %v", err)
	}
	if err := d.QueryRowContext(ctx, `INSERT INTO plan_types (name, description, accepts_pocket_money, accepts_external,
		accepts_rollover, bonus_rate_bp, bonus_months, base_rate_bp, term_months, withdrawal_rule, penalty_months,
		tax_rate_bp, is_goal, offered)
		VALUES ('Saver', '', true, true, true, 0, 0, 500, 12, 'penalty', 1, 0, false, true) RETURNING id`).Scan(&typeID); err != nil {
		t.Fatalf("insert plan type: %v", err)
	}
	if err := d.QueryRowContext(ctx, `INSERT INTO plans (kid_id, plan_type_id, name, accepts_pocket_money, accepts_external,
		accepts_rollover, bonus_rate_bp, bonus_months, base_rate_bp, term_months, withdrawal_rule, penalty_months,
		tax_rate_bp, is_goal, opened_on, bonus_until, matures_on, status, created_by)
		VALUES ($1, $2, 'Plan', true, true, true, 0, 0, 500, 12, 'penalty', 1, 0, false,
		'2026-01-01', '2026-01-01', '2027-01-01', 'active', $1) RETURNING id`, kidID, typeID).Scan(&planID); err != nil {
		t.Fatalf("insert plan: %v", err)
	}
	return planID
}

func insertEntry(d *sql.DB, planID int64, kind string, amount int64, interestMonth any) (int64, error) {
	var id int64
	err := d.QueryRow(`INSERT INTO ledger_entries (plan_id, kind, amount_agorot, effective_date, interest_month, created_by)
		VALUES ($1, $2, $3, '2026-02-01', $4, NULL) RETURNING id`, planID, kind, amount, interestMonth).Scan(&id)
	return id, err
}

func TestSchema_LedgerUpdateRejected(t *testing.T) {
	d := testutil.NewDB(t)
	plan := seedPlan(t, d)
	id, err := insertEntry(d, plan, "deposit", 1000, nil)
	if err != nil {
		t.Fatal(err)
	}
	_, err = d.Exec(`UPDATE ledger_entries SET amount_agorot = 1 WHERE id = $1`, id)
	if err == nil || !strings.Contains(err.Error(), "append-only") {
		t.Fatalf("expected append-only trigger error, got %v", err)
	}
}

func TestSchema_LedgerDeleteRejected(t *testing.T) {
	d := testutil.NewDB(t)
	plan := seedPlan(t, d)
	id, err := insertEntry(d, plan, "deposit", 1000, nil)
	if err != nil {
		t.Fatal(err)
	}
	_, err = d.Exec(`DELETE FROM ledger_entries WHERE id = $1`, id)
	if err == nil || !strings.Contains(err.Error(), "append-only") {
		t.Fatalf("expected append-only trigger error, got %v", err)
	}
}

func TestSchema_InterestUniquePerPlanMonth(t *testing.T) {
	d := testutil.NewDB(t)
	plan := seedPlan(t, d)
	if _, err := insertEntry(d, plan, "interest", 50, "2026-01-01"); err != nil {
		t.Fatal(err)
	}
	if _, err := insertEntry(d, plan, "interest", 50, "2026-01-01"); err == nil {
		t.Fatal("second interest entry for the same plan and month must fail")
	}
	if _, err := insertEntry(d, plan, "deposit", 50, "2026-01-01"); err != nil {
		t.Fatalf("a deposit with the same values must be allowed: %v", err)
	}
}

func TestSchema_SignChecks(t *testing.T) {
	d := testutil.NewDB(t)
	plan := seedPlan(t, d)
	if _, err := insertEntry(d, plan, "deposit", -100, nil); err == nil {
		t.Fatal("negative deposit must be refused")
	}
	if _, err := insertEntry(d, plan, "withdrawal", 100, nil); err == nil {
		t.Fatal("positive withdrawal must be refused")
	}
	if _, err := insertEntry(d, plan, "deposit", 0, nil); err == nil {
		t.Fatal("zero deposit must be refused")
	}
	if _, err := insertEntry(d, plan, "interest", 0, "2026-01-01"); err != nil {
		t.Fatalf("zero interest is allowed: %v", err)
	}
}

func TestSchema_LiveViewExcludesReversedPairs(t *testing.T) {
	d := testutil.NewDB(t)
	plan := seedPlan(t, d)
	keep, err := insertEntry(d, plan, "deposit", 700, nil)
	if err != nil {
		t.Fatal(err)
	}
	orig, err := insertEntry(d, plan, "deposit", 1000, nil)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := d.Exec(`INSERT INTO ledger_entries (plan_id, kind, amount_agorot, effective_date, reverses_entry_id)
		VALUES ($1, 'reversal', -1000, '2026-02-01', $2)`, plan, orig); err != nil {
		t.Fatal(err)
	}
	rows, err := d.Query(`SELECT id FROM ledger_entries_live WHERE plan_id = $1`, plan)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var ids []int64
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			t.Fatal(err)
		}
		ids = append(ids, id)
	}
	if len(ids) != 1 || ids[0] != keep {
		t.Fatalf("live view = %v, want only %d", ids, keep)
	}
}

func TestSchema_PolicyDefaultsSeeded(t *testing.T) {
	d := testutil.NewDB(t)
	type policy struct {
		minLength                          int
		lower, upper, digit, symbol, allow bool
		expiry, maxFailed, lockMinutes     int
	}
	want := map[string]policy{
		"parent": {12, true, true, true, true, false, 0, 5, 5},
		"kid":    {8, true, false, true, false, false, 0, 5, 5},
	}
	for role, w := range want {
		var g policy
		err := d.QueryRow(`SELECT min_length, require_lower, require_upper, require_digit, require_symbol, allow_username,
			expiry_days, max_failed_attempts, lock_minutes FROM password_policies WHERE role = $1`, role).
			Scan(&g.minLength, &g.lower, &g.upper, &g.digit, &g.symbol, &g.allow, &g.expiry, &g.maxFailed, &g.lockMinutes)
		if err != nil {
			t.Fatalf("%s: %v", role, err)
		}
		if g != w {
			t.Fatalf("%s policy = %+v, want %+v", role, g, w)
		}
	}
}
