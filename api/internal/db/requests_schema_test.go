package db_test

import (
	"database/sql"
	"strings"
	"testing"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/testutil"
)

// insertParent adds a parent user, who decides deposit requests.
func insertParent(t *testing.T, d *sql.DB) int64 {
	t.Helper()
	var parent int64
	if err := d.QueryRow(`INSERT INTO users (role, username, display_name, password_hash, password_set_at)
		VALUES ('parent', 'mum', 'Mum', 'x', now()) RETURNING id`).Scan(&parent); err != nil {
		t.Fatal(err)
	}
	return parent
}

// insertDepositRequest inserts one deposit request with every column given explicitly.
// nil arguments become SQL NULL.
func insertDepositRequest(d *sql.DB, kid, plan int64, amount int64, source, note, status string,
	ledger, decidedAt, decidedBy any, reason string) error {
	_, err := d.Exec(`INSERT INTO deposit_requests (kid_id, plan_id, amount_agorot, source, note, status,
		ledger_entry_id, decided_at, decided_by, decline_reason)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
		kid, plan, amount, source, note, status, ledger, decidedAt, decidedBy, reason)
	return err
}

func TestRequestsSchema_DefaultsAndBankRow(t *testing.T) {
	d := testutil.NewDB(t)
	var bankEnabled bool
	var bankStartDay int
	if err := d.QueryRow(`SELECT requests_enabled, reminder_start_day FROM reward_settings WHERE kid_id IS NULL`).
		Scan(&bankEnabled, &bankStartDay); err != nil {
		t.Fatal(err)
	}
	if !bankEnabled || bankStartDay != 15 {
		t.Fatalf("bank row = enabled %v start day %d, want true and 15", bankEnabled, bankStartDay)
	}

	kid := kidOf(t, d, seedPlan(t, d))
	if _, err := d.Exec(`INSERT INTO reward_settings (kid_id) VALUES ($1)`, kid); err != nil {
		t.Fatal(err)
	}
	var kidEnabled bool
	var kidStartDay sql.NullInt64
	if err := d.QueryRow(`SELECT requests_enabled, reminder_start_day FROM reward_settings WHERE kid_id = $1`, kid).
		Scan(&kidEnabled, &kidStartDay); err != nil {
		t.Fatal(err)
	}
	if !kidEnabled || kidStartDay.Valid {
		t.Fatalf("kid row = enabled %v start day %v, want true and null", kidEnabled, kidStartDay)
	}
}

func TestRequestsSchema_StartDayBankOnlyAndInRange(t *testing.T) {
	d := testutil.NewDB(t)
	kid := kidOf(t, d, seedPlan(t, d))

	_, err := d.Exec(`INSERT INTO reward_settings (kid_id, reminder_start_day) VALUES ($1, 10)`, kid)
	requireConstraint(t, err, sqlstateCheck, "reward_settings_start_day_bank_only")

	_, err = d.Exec(`UPDATE reward_settings SET reminder_start_day = NULL WHERE kid_id IS NULL`)
	requireConstraint(t, err, sqlstateCheck, "reward_settings_start_day_bank_only")

	for _, day := range []int{0, 29} {
		_, err := d.Exec(`UPDATE reward_settings SET reminder_start_day = $1 WHERE kid_id IS NULL`, day)
		requireConstraint(t, err, sqlstateCheck, "reward_settings_reminder_start_day_check")
	}
}

func TestRequestsSchema_StatusAndLedgerChecks(t *testing.T) {
	d := testutil.NewDB(t)
	planID := seedPlan(t, d)
	kid := kidOf(t, d, planID)
	parent := insertParent(t, d)
	entry, err := insertEntryWithSource(d, planID, "deposit", 1000, nil, "pocket_money")
	if err != nil {
		t.Fatal(err)
	}
	now := time.Now()
	long := strings.Repeat("a", 201)

	// Each case differs from a valid pending request by exactly one violated rule.
	cases := []struct {
		name       string
		amount     int64
		source     string
		note       string
		status     string
		ledger     any
		decidedAt  any
		decidedBy  any
		reason     string
		constraint string
	}{
		{name: "deposited without ledger entry", amount: 1000, source: "pocket_money", status: "deposited",
			decidedAt: now, decidedBy: parent, constraint: "deposit_requests_deposited_ledger_check"},
		{name: "pending with ledger entry", amount: 1000, source: "pocket_money", status: "pending",
			ledger: entry, constraint: "deposit_requests_deposited_ledger_check"},
		{name: "pending with decided_at", amount: 1000, source: "pocket_money", status: "pending",
			decidedAt: now, constraint: "deposit_requests_decided_check"},
		{name: "declined without decided_at", amount: 1000, source: "pocket_money", status: "declined",
			constraint: "deposit_requests_decided_check"},
		{name: "cancelled with decided_by", amount: 1000, source: "pocket_money", status: "cancelled",
			decidedAt: now, decidedBy: parent, constraint: "deposit_requests_decider_check"},
		{name: "pending with decline reason", amount: 1000, source: "pocket_money", status: "pending",
			reason: "no", constraint: "deposit_requests_reason_check"},
		{name: "amount zero", amount: 0, source: "pocket_money", status: "pending",
			constraint: "deposit_requests_amount_agorot_check"},
		{name: "source rollover", amount: 1000, source: "rollover", status: "pending",
			constraint: "deposit_requests_source_check"},
		{name: "note of 201 characters", amount: 1000, source: "pocket_money", note: long, status: "pending",
			constraint: "deposit_requests_note_check"},
	}
	for _, c := range cases {
		err := insertDepositRequest(d, kid, planID, c.amount, c.source, c.note, c.status,
			c.ledger, c.decidedAt, c.decidedBy, c.reason)
		t.Run(c.name, func(t *testing.T) { requireConstraint(t, err, sqlstateCheck, c.constraint) })
	}
}

func TestRequestsSchema_OneRequestPerLedgerEntry(t *testing.T) {
	d := testutil.NewDB(t)
	planID := seedPlan(t, d)
	kid := kidOf(t, d, planID)
	parent := insertParent(t, d)
	entry, err := insertEntryWithSource(d, planID, "deposit", 1000, nil, "pocket_money")
	if err != nil {
		t.Fatal(err)
	}
	now := time.Now()
	if err := insertDepositRequest(d, kid, planID, 1000, "pocket_money", "", "deposited", entry, now, parent, ""); err != nil {
		t.Fatalf("first request: %v", err)
	}
	err = insertDepositRequest(d, kid, planID, 1000, "pocket_money", "", "deposited", entry, now, parent, "")
	requireConstraint(t, err, sqlstateUnique, "deposit_requests_ledger_entry_id_key")
}

func TestRequestsSchema_SeveralPendingForOnePlanAllowed(t *testing.T) {
	d := testutil.NewDB(t)
	planID := seedPlan(t, d)
	kid := kidOf(t, d, planID)
	for i := 0; i < 2; i++ {
		if err := insertDepositRequest(d, kid, planID, 1000, "pocket_money", "", "pending", nil, nil, nil, ""); err != nil {
			t.Fatalf("pending request %d: %v", i+1, err)
		}
	}
}

func TestRequestsSchema_NewKindsAndDayOfMonth(t *testing.T) {
	d := testutil.NewDB(t)
	kid := kidOf(t, d, seedPlan(t, d))

	for _, kind := range []string{"requests_deposited", "requests_on_time"} {
		if _, err := d.Exec(`INSERT INTO achievements (name, description, icon, kind, bonus_agorot, hidden, active)
			VALUES ($1, '', 'star', $1, 0, false, true)`, kind); err != nil {
			t.Fatalf("achievement kind %s: %v", kind, err)
		}
	}
	if _, err := d.Exec(`INSERT INTO challenges (name, description, applies_to_all, starts_on, ends_on, kind, bonus_agorot, active, created_by)
		VALUES ('c', '', true, '2026-01-01', '2026-02-01', 'requests_every_month', 0, true, $1)`, kid); err != nil {
		t.Fatalf("challenge kind requests_every_month: %v", err)
	}

	for _, day := range []int{0, 29} {
		_, err := d.Exec(`INSERT INTO achievements (name, description, icon, kind, day_of_month, bonus_agorot, hidden, active)
			VALUES ('a', '', 'star', 'requests_on_time', $1, 0, false, true)`, day)
		requireConstraint(t, err, sqlstateCheck, "achievements_day_of_month_check")
		_, err = d.Exec(`INSERT INTO challenges (name, description, applies_to_all, starts_on, ends_on, kind, day_of_month, bonus_agorot, active, created_by)
			VALUES ('c', '', true, '2026-01-01', '2026-02-01', 'requests_every_month', $1, 0, true, $2)`, day, kid)
		requireConstraint(t, err, sqlstateCheck, "challenges_day_of_month_check")
	}

	for _, day := range []int{1, 28} {
		if _, err := d.Exec(`INSERT INTO achievements (name, description, icon, kind, day_of_month, bonus_agorot, hidden, active)
			VALUES ('a', '', 'star', 'requests_on_time', $1, 0, false, true)`, day); err != nil {
			t.Fatalf("achievement day_of_month %d: %v", day, err)
		}
		if _, err := d.Exec(`INSERT INTO challenges (name, description, applies_to_all, starts_on, ends_on, kind, day_of_month, bonus_agorot, active, created_by)
			VALUES ('c', '', true, '2026-01-01', '2026-02-01', 'requests_every_month', $1, 0, true, $2)`, day, kid); err != nil {
			t.Fatalf("challenge day_of_month %d: %v", day, err)
		}
	}

	_, err := d.Exec(`INSERT INTO achievements (name, description, icon, kind, bonus_agorot, hidden, active)
		VALUES ('a', '', 'star', 'not_a_kind', 0, false, true)`)
	requireConstraint(t, err, sqlstateCheck, "achievements_kind_check")
	_, err = d.Exec(`INSERT INTO challenges (name, description, applies_to_all, starts_on, ends_on, kind, bonus_agorot, active, created_by)
		VALUES ('c', '', true, '2026-01-01', '2026-02-01', 'not_a_kind', 0, true, $1)`, kid)
	requireConstraint(t, err, sqlstateCheck, "challenges_kind_check")
}

func TestRequestsSchema_SafeOnExistingRows(t *testing.T) {
	d := testutil.NewDB(t)
	kid := kidOf(t, d, seedPlan(t, d))
	if _, err := d.Exec(`INSERT INTO reward_settings (kid_id) VALUES ($1)`, kid); err != nil {
		t.Fatalf("settings kid row: %v", err)
	}
	if _, err := d.Exec(`INSERT INTO achievements (name, description, icon, kind, bonus_agorot, hidden, active)
		VALUES ('a', '', 'star', 'parent_awarded', 0, false, true)`); err != nil {
		t.Fatalf("achievement: %v", err)
	}
	if _, err := d.Exec(`INSERT INTO challenges (name, description, applies_to_all, starts_on, ends_on, kind, bonus_agorot, active, created_by)
		VALUES ('c', '', true, '2026-01-01', '2026-02-01', 'parent_decides', 0, true, $1)`, kid); err != nil {
		t.Fatalf("challenge: %v", err)
	}
}
