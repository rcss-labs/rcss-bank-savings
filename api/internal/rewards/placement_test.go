package rewards_test

import (
	"testing"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/rewards"
)

func TestPlacementPlan(t *testing.T) {
	from, to, today := day(t, "2026-06-01"), day(t, "2026-06-30"), day(t, "2026-07-01")
	plan := func(id int64, matures string, amount money.Agorot, source string) rewards.Plan {
		return rewards.Plan{ID: id, Status: "active", MaturesOn: day(t, matures), Entries: []rewards.Entry{deposit(t, "2026-06-10", source, amount)}}
	}
	tests := []struct {
		name   string
		plans  []rewards.Plan
		wantID int64
		wantOK bool
	}{
		{"most pocket money wins", []rewards.Plan{plan(1, "2027-01-01", 1000, "pocket_money"), plan(2, "2027-01-01", 2000, "pocket_money")}, 2, true},
		{"a tie goes to the lower id", []rewards.Plan{plan(5, "2027-01-01", 1000, "pocket_money"), plan(3, "2027-01-01", 1000, "pocket_money")}, 3, true},
		{"a matured plan is skipped", []rewards.Plan{plan(1, "2026-06-20", 9000, "pocket_money"), plan(2, "2027-01-01", 100, "pocket_money")}, 2, true},
		{"today equal to matures-on is skipped", []rewards.Plan{plan(1, "2026-07-01", 9000, "pocket_money"), plan(2, "2027-01-01", 100, "pocket_money")}, 2, true},
		{"external-only deposits give no placement", []rewards.Plan{plan(1, "2027-01-01", 5000, "external")}, 0, false},
		{"no plans", nil, 0, false},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			id, ok := rewards.PlacementPlan(tc.plans, from, to, today)
			if id != tc.wantID || ok != tc.wantOK {
				t.Fatalf("got (%d, %v), want (%d, %v)", id, ok, tc.wantID, tc.wantOK)
			}
		})
	}
}

func TestPlacementPlan_SkipsInactivePlans(t *testing.T) {
	p := rewards.Plan{ID: 1, Status: "closed", MaturesOn: day(t, "2027-01-01"), Entries: []rewards.Entry{deposit(t, "2026-06-10", "pocket_money", 1000)}}
	if id, ok := rewards.PlacementPlan([]rewards.Plan{p}, day(t, "2026-06-01"), day(t, "2026-06-30"), day(t, "2026-07-01")); ok {
		t.Fatalf("got plan %d, want none", id)
	}
}
