package db_test

import (
	"context"
	"database/sql"
	"errors"
	"testing"

	"github.com/jackc/pgx/v5/pgconn"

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
	var source any
	if kind == "deposit" {
		source = "pocket_money"
	}
	return insertEntryWithSource(d, planID, kind, amount, interestMonth, source)
}

func insertEntryWithSource(d *sql.DB, planID int64, kind string, amount int64, interestMonth, source any) (int64, error) {
	var id int64
	err := d.QueryRow(`INSERT INTO ledger_entries (plan_id, kind, amount_agorot, source, effective_date, interest_month, created_by)
		VALUES ($1, $2, $3, $4, '2026-02-01', $5, NULL) RETURNING id`, planID, kind, amount, source, interestMonth).Scan(&id)
	return id, err
}

// requireSQLState fails unless err is a PostgreSQL error with the given SQLSTATE.
func requireSQLState(t *testing.T, err error, code string) {
	t.Helper()
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) {
		t.Fatalf("expected PostgreSQL error %s, got %v", code, err)
	}
	if pgErr.Code != code {
		t.Fatalf("SQLSTATE = %s (%s), want %s", pgErr.Code, pgErr.Message, code)
	}
}

const (
	sqlstateUnique     = "23505"
	sqlstateCheck      = "23514"
	sqlstateAppendOnly = "23001" // restrict_violation, raised by the append-only trigger
)

func TestSchema_LedgerUpdateRejected(t *testing.T) {
	d := testutil.NewDB(t)
	plan := seedPlan(t, d)
	id, err := insertEntry(d, plan, "deposit", 1000, nil)
	if err != nil {
		t.Fatal(err)
	}
	_, err = d.Exec(`UPDATE ledger_entries SET amount_agorot = 1 WHERE id = $1`, id)
	requireSQLState(t, err, sqlstateAppendOnly)
}

func TestSchema_LedgerDeleteRejected(t *testing.T) {
	d := testutil.NewDB(t)
	plan := seedPlan(t, d)
	id, err := insertEntry(d, plan, "deposit", 1000, nil)
	if err != nil {
		t.Fatal(err)
	}
	_, err = d.Exec(`DELETE FROM ledger_entries WHERE id = $1`, id)
	requireSQLState(t, err, sqlstateAppendOnly)
}

func TestSchema_InterestUniquePerPlanMonth(t *testing.T) {
	d := testutil.NewDB(t)
	plan := seedPlan(t, d)
	if _, err := insertEntry(d, plan, "interest", 50, "2026-01-01"); err != nil {
		t.Fatal(err)
	}
	_, err := insertEntry(d, plan, "interest", 50, "2026-01-01")
	requireSQLState(t, err, sqlstateUnique)
	if _, err := insertEntry(d, plan, "deposit", 50, nil); err != nil {
		t.Fatalf("a deposit in the same plan must be allowed: %v", err)
	}
	if _, err := insertEntry(d, plan, "interest", 50, "2026-02-01"); err != nil {
		t.Fatalf("interest for another month must be allowed: %v", err)
	}
}

func TestSchema_SignChecks(t *testing.T) {
	d := testutil.NewDB(t)
	plan := seedPlan(t, d)
	_, err := insertEntry(d, plan, "deposit", -100, nil)
	requireSQLState(t, err, sqlstateCheck)
	_, err = insertEntry(d, plan, "withdrawal", 100, nil)
	requireSQLState(t, err, sqlstateCheck)
	_, err = insertEntry(d, plan, "deposit", 0, nil)
	requireSQLState(t, err, sqlstateCheck)
	if _, err := insertEntry(d, plan, "interest", 0, "2026-01-01"); err != nil {
		t.Fatalf("zero interest is allowed: %v", err)
	}
}

func TestSchema_InterestMonthRules(t *testing.T) {
	d := testutil.NewDB(t)
	plan := seedPlan(t, d)
	_, err := insertEntry(d, plan, "interest", 50, nil)
	requireSQLState(t, err, sqlstateCheck)
	_, err = insertEntry(d, plan, "deposit", 50, "2026-01-01")
	requireSQLState(t, err, sqlstateCheck)
	_, err = insertEntry(d, plan, "interest", 50, "2026-01-15")
	requireSQLState(t, err, sqlstateCheck)
}

func TestSchema_DepositSourceAndReversalLink(t *testing.T) {
	d := testutil.NewDB(t)
	plan := seedPlan(t, d)
	_, err := insertEntryWithSource(d, plan, "deposit", 100, nil, nil)
	requireSQLState(t, err, sqlstateCheck)
	_, err = insertEntryWithSource(d, plan, "withdrawal", -100, nil, "external")
	requireSQLState(t, err, sqlstateCheck)
	_, err = d.Exec(`INSERT INTO ledger_entries (plan_id, kind, amount_agorot, effective_date)
		VALUES ($1, 'reversal', -100, '2026-02-01')`, plan)
	requireSQLState(t, err, sqlstateCheck)
	id, err := insertEntry(d, plan, "deposit", 100, nil)
	if err != nil {
		t.Fatal(err)
	}
	_, err = d.Exec(`INSERT INTO ledger_entries (plan_id, kind, amount_agorot, effective_date, reverses_entry_id)
		VALUES ($1, 'deposit', 100, '2026-02-01', $2)`, plan, id)
	requireSQLState(t, err, sqlstateCheck)
}

// awards.ledger_entry_id references ledger_entries, so a plain TRUNCATE is refused by Postgres (0A000) before
// the trigger runs; CASCADE reaches the append-only trigger (23001). Neither may remove a paid award or its entry.
func TestSchema_LedgerTruncateRejected(t *testing.T) {
	d := testutil.NewDB(t)
	plan := seedPlan(t, d)
	entry, err := insertEntry(d, plan, "bonus", 500, nil)
	if err != nil {
		t.Fatal(err)
	}
	var kid int64
	if err := d.QueryRow(`SELECT kid_id FROM plans WHERE id = $1`, plan).Scan(&kid); err != nil {
		t.Fatal(err)
	}
	if _, err := d.Exec(`INSERT INTO awards (kid_id, source_kind, title, recap_month, earned_on, bonus_agorot, status, ledger_entry_id)
		VALUES ($1, 'manual', 't', '2026-03-01', '2026-03-05', 500, 'paid', $2)`, kid, entry); err != nil {
		t.Fatal(err)
	}

	_, err = d.Exec(`TRUNCATE ledger_entries`)
	requireSQLState(t, err, "0A000")
	_, err = d.Exec(`TRUNCATE ledger_entries CASCADE`)
	requireSQLState(t, err, sqlstateAppendOnly)

	var entries, awards int
	if err := d.QueryRow(`SELECT (SELECT count(*) FROM ledger_entries), (SELECT count(*) FROM awards)`).Scan(&entries, &awards); err != nil {
		t.Fatal(err)
	}
	if entries != 1 || awards != 1 {
		t.Fatalf("after refused truncates: %d ledger entries, %d awards; want 1 and 1", entries, awards)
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

func TestSchema_ZeroCashTakeOutAllowedAndTaxRateRangeEnforced(t *testing.T) {
	d := testutil.NewDB(t)
	plan := seedPlan(t, d)
	for _, kind := range []string{"withdrawal", "payout"} {
		if _, err := insertEntry(d, plan, kind, 0, nil); err != nil {
			t.Fatalf("zero %s is allowed: %v", kind, err)
		}
	}
	_, err := insertEntry(d, plan, "tax", 0, nil)
	requireSQLState(t, err, sqlstateCheck)
	_, err = d.Exec(`UPDATE plans SET tax_rate_bp = 10001 WHERE id = $1`, plan)
	requireSQLState(t, err, sqlstateCheck)
	_, err = d.Exec(`UPDATE plan_types SET tax_rate_bp = -1`)
	requireSQLState(t, err, sqlstateCheck)
}

func TestMigrate_0003Applies(t *testing.T) {
	d := testutil.NewDB(t)
	var columns int
	if err := d.QueryRow(`SELECT count(*) FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'idempotency_keys'
		AND column_name IN ('user_id', 'key', 'request_hash', 'status_code', 'response_body', 'created_at')`).Scan(&columns); err != nil {
		t.Fatal(err)
	}
	if columns != 6 {
		t.Fatalf("idempotency_keys has %d of the 6 expected columns", columns)
	}
	var pk string
	if err := d.QueryRow(`SELECT string_agg(a.attname, ',' ORDER BY a.attnum) FROM pg_index i
		JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey)
		WHERE i.indrelid = 'idempotency_keys'::regclass AND i.indisprimary`).Scan(&pk); err != nil {
		t.Fatal(err)
	}
	if pk != "user_id,key" {
		t.Fatalf("primary key = %q, want user_id,key", pk)
	}
}

func TestSchema_PlanEmblem(t *testing.T) {
	d := testutil.NewDB(t)
	plan := seedPlan(t, d)
	if _, err := d.Exec(`UPDATE plans SET emblem = NULL WHERE id = $1`, plan); err != nil {
		t.Fatalf("null emblem is allowed: %v", err)
	}
	for _, name := range []string{"sprout", "bike", "coins", "tent", "target", "plane", "car", "scooter", "ball", "gamepad",
		"phone", "laptop", "headphones", "camera", "guitar", "book", "palette", "paw", "gift", "rocket"} {
		if _, err := d.Exec(`UPDATE plans SET emblem = $2 WHERE id = $1`, plan, name); err != nil {
			t.Fatalf("emblem %q is allowed: %v", name, err)
		}
	}
	for _, name := range []string{"dragon", ""} {
		_, err := d.Exec(`UPDATE plans SET emblem = $2 WHERE id = $1`, plan, name)
		requireSQLState(t, err, sqlstateCheck)
	}
}
