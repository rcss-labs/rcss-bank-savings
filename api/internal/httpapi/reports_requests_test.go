package httpapi_test

import (
	"testing"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/testutil"
)

// hasntAskedOverview is the part of the parent overview these tests read.
type hasntAskedOverview struct {
	Kids []struct {
		KidID      int64 `json:"kid_id"`
		HasntAsked bool  `json:"hasnt_asked"`
	} `json:"kids"`
}

// hasntAskedFor reads one kid's hasnt_asked flag from the parent overview. A kid missing from the overview fails the test.
func hasntAskedFor(t *testing.T, parent *testutil.Client, kidID int64) bool {
	t.Helper()
	var overview hasntAskedOverview
	get(t, parent, "/api/v1/overview", &overview)
	for _, k := range overview.Kids {
		if k.KidID == kidID {
			return k.HasntAsked
		}
	}
	t.Fatalf("kid %d missing from the overview", kidID)
	return false
}

// insertRequest writes a deposit request row directly. A deposited request also gets the ledger deposit it produced,
// dated depositedOn.
func (w reportsWorld) insertRequest(kidID, planID int64, status, depositedOn string) {
	w.api.T.Helper()
	var ledgerEntryID any
	if status == "deposited" {
		var id int64
		if err := w.api.DB.QueryRow(`INSERT INTO ledger_entries (plan_id, kind, amount_agorot, source, effective_date)
			VALUES ($1, 'deposit', 1000, 'external', $2) RETURNING id`, planID, depositedOn).Scan(&id); err != nil {
			w.api.T.Fatalf("ledger deposit: %v", err)
		}
		ledgerEntryID = id
	}
	var decidedAt any
	if status != "pending" {
		decidedAt = time.Now()
	}
	w.sql(`INSERT INTO deposit_requests (kid_id, plan_id, amount_agorot, source, status, decided_at, ledger_entry_id)
		VALUES ($1, $2, 1000, 'external', $3, $4, $5)`, kidID, planID, status, decidedAt, ledgerEntryID)
}

func TestOverview_HasntAsked(t *testing.T) {
	cases := []struct {
		name     string
		status   string // empty means no request at all
		on       string // deposit date for a deposited request
		reversed bool   // a reversal cancels the deposit
		minMet   bool   // a parent's direct pocket-money deposit covers the kid's minimum
		want     bool
	}{
		{name: "no requests", want: true},
		{name: "pending", status: "pending", want: false},
		{name: "deposited this month", status: "deposited", on: "2026-06-10", want: false},
		{name: "deposited this month, then reversed", status: "deposited", on: "2026-06-10", reversed: true, want: true},
		{name: "declined only", status: "declined", want: true},
		{name: "cancelled only", status: "cancelled", want: true},
		{name: "deposited in May", status: "deposited", on: "2026-05-20", want: true},
		{name: "minimum met by a direct parent deposit", minMet: true, want: false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			w := newReportsWorld(t)
			kid := w.api.SeedKid("lev", kidPassword)
			plan := w.plan(kid, nil, nil)
			if tc.status != "" {
				w.insertRequest(kid.UserID, planID(plan), tc.status, tc.on)
			}
			if tc.minMet {
				w.sql(`UPDATE users SET min_saving_agorot = 1000 WHERE id = $1`, kid.UserID)
				w.sql(`INSERT INTO ledger_entries (plan_id, kind, amount_agorot, source, effective_date)
					VALUES ($1, 'deposit', 1000, 'pocket_money', '2026-06-10')`, planID(plan))
			}
			if tc.reversed {
				w.sql(`INSERT INTO ledger_entries (plan_id, kind, amount_agorot, effective_date, reverses_entry_id)
					VALUES ($1, 'reversal', -1000, $2,
					(SELECT id FROM ledger_entries WHERE plan_id = $1 AND kind = 'deposit' ORDER BY id DESC LIMIT 1))`,
					planID(plan), tc.on)
			}
			if got := hasntAskedFor(t, w.dad, kid.UserID); got != tc.want {
				t.Fatalf("hasnt_asked = %v, want %v", got, tc.want)
			}
		})
	}
}

func TestOverview_HasntAsked_OnlyFromTheStartDay(t *testing.T) {
	w := newReportsWorld(t)
	w.plan(w.kid, nil, nil)
	kidID := w.kid.UserID

	setToday(t, w.api, 2026, time.June, 14)
	dad := w.api.LoginAs("dad", parentPassword)
	if hasntAskedFor(t, dad, kidID) {
		t.Fatal("hasnt_asked is true on the 14th, before the reminder start day")
	}

	setToday(t, w.api, 2026, time.June, 15)
	dad = w.api.LoginAs("dad", parentPassword)
	if !hasntAskedFor(t, dad, kidID) {
		t.Fatal("hasnt_asked is false on the 15th, the reminder start day")
	}
}

func TestOverview_HasntAsked_OnlyWhenTheFeatureIsOnForThatKid(t *testing.T) {
	w := newReportsWorld(t)
	off := w.api.SeedKid("lev", kidPassword)
	on := w.api.SeedKid("eli", kidPassword)
	w.plan(off, nil, nil)
	w.plan(on, nil, nil)
	w.sql(`INSERT INTO reward_settings (kid_id, requests_enabled) VALUES ($1, false)`, off.UserID)

	if hasntAskedFor(t, w.dad, off.UserID) {
		t.Fatal("hasnt_asked is true for a kid whose requests are switched off")
	}
	if !hasntAskedFor(t, w.dad, on.UserID) {
		t.Fatal("hasnt_asked is false for a kid whose requests are on")
	}

	w.sql(`UPDATE reward_settings SET requests_enabled = false WHERE kid_id IS NULL`)
	if hasntAskedFor(t, w.dad, on.UserID) {
		t.Fatal("hasnt_asked is true while requests are switched off for the bank")
	}
}

func TestOverview_HasntAsked_NotForAKidWhoCannotAsk(t *testing.T) {
	w := newReportsWorld(t)

	noPlan := w.api.SeedKid("lev", kidPassword)

	matured := w.api.SeedKid("eli", kidPassword)
	maturedPlan := w.plan(matured, nil, nil)
	w.sql(`UPDATE plans SET status = 'matured' WHERE id = $1`, planID(maturedPlan))

	rolloverOnly := w.api.SeedKid("tal", kidPassword)
	w.plan(rolloverOnly, map[string]any{"accepts_pocket_money": false, "accepts_external": false, "accepts_rollover": true}, nil)

	inactive := w.api.SeedKid("ori", kidPassword)
	w.plan(inactive, nil, nil)
	w.sql(`UPDATE users SET active = false WHERE id = $1`, inactive.UserID)

	for name, kid := range map[string]int64{
		"no plan": noPlan.UserID, "matured plan": matured.UserID,
		"rollover-only plan": rolloverOnly.UserID, "inactive kid": inactive.UserID,
	} {
		if hasntAskedFor(t, w.dad, kid) {
			t.Fatalf("hasnt_asked is true for a kid who cannot ask (%s)", name)
		}
	}
}

// A pending request on a plan that has ended does not count as asking, so the kid is still listed as not asking.
// The kid keeps a second, active plan, so the only thing that could make the flag false is that request.
func TestOverview_HasntAsked_PendingOnEndedPlanDoesNotCount(t *testing.T) {
	cases := map[string]string{
		"matured status":         `UPDATE plans SET status = 'matured' WHERE id = $1`,
		"maturity date has come": `UPDATE plans SET matures_on = '2026-06-15' WHERE id = $1`,
	}
	for name, endSQL := range cases {
		t.Run(name, func(t *testing.T) {
			w := newReportsWorld(t)
			kid := w.api.SeedKid("lev", kidPassword)
			w.plan(kid, nil, nil)
			ended := w.plan(kid, nil, nil)
			w.insertRequest(kid.UserID, planID(ended), "pending", "")
			w.sql(endSQL, planID(ended))
			if !hasntAskedFor(t, w.dad, kid.UserID) {
				t.Fatal("hasnt_asked is false although the only pending request is on an ended plan")
			}
		})
	}
}
