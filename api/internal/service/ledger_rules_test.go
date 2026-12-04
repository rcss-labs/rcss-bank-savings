package service_test

import (
	"errors"
	"net/http"
	"testing"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/service"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/testutil"
)

const kidPassword = "kidpass123"

func date(y int, m int, d int) calendar.Date {
	return calendar.Date{Year: y, Month: time.Month(m), Day: d}
}

func TestState_BalanceProfitAndOpenMonth(t *testing.T) {
	type row struct {
		kind, effective string
		amount          int64
		profitPart      *int64
		interestMonth   string
		reversesIndex   int // 1-based index of the row this reverses, 0 for none
	}
	p := func(v int64) *int64 { return &v }
	tests := []struct {
		name                                   string
		rows                                   []row
		balance, profit, deposits, interestTot int64
		openMonth                              string
	}{
		{name: "empty ledger opens the opening month", openMonth: "2026-06-01"},
		{
			name: "deposit then interest",
			rows: []row{
				{kind: "deposit", effective: "2026-06-15", amount: 10000},
				{kind: "interest", effective: "2026-07-01", amount: 50, interestMonth: "2026-06-01"},
			},
			balance: 10050, profit: 50, deposits: 10000, interestTot: 50, openMonth: "2026-07-01",
		},
		{
			name: "reversed deposit stops counting everywhere",
			rows: []row{
				{kind: "deposit", effective: "2026-06-15", amount: 10000},
				{kind: "deposit", effective: "2026-06-15", amount: 3000},
				{kind: "reversal", effective: "2026-06-15", amount: -3000, reversesIndex: 2},
			},
			balance: 10000, deposits: 10000, openMonth: "2026-06-01",
		},
		{
			name: "withdrawal takes its profit part off the profit",
			rows: []row{
				{kind: "deposit", effective: "2026-06-15", amount: 10000},
				{kind: "interest", effective: "2026-07-01", amount: 100, interestMonth: "2026-06-01"},
				{kind: "bonus", effective: "2026-07-01", amount: 20},
				{kind: "withdrawal", effective: "2026-07-02", amount: -5000, profitPart: p(60)},
			},
			balance: 5120, profit: 60, deposits: 10000, interestTot: 100, openMonth: "2026-07-01",
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			api := testutil.NewAPI(t)
			plan := newPlanViaAPI(t, api)
			ids := make([]int64, len(tt.rows)+1)
			for i, r := range tt.rows {
				var reverses any
				if r.reversesIndex > 0 {
					reverses = ids[r.reversesIndex]
				}
				var source any
				if r.kind == "deposit" {
					source = "external"
				}
				var month any
				if r.interestMonth != "" {
					month = r.interestMonth
				}
				var profit any
				if r.profitPart != nil {
					profit = *r.profitPart
				}
				err := api.DB.QueryRow(`INSERT INTO ledger_entries
					(plan_id, kind, amount_agorot, source, effective_date, interest_month, reverses_entry_id, profit_part_agorot)
					VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
					plan.ID, r.kind, r.amount, source, r.effective, month, reverses, profit).Scan(&ids[i+1])
				if err != nil {
					t.Fatalf("insert row %d: %v", i+1, err)
				}
			}
			got, err := api.Ledger.State(t.Context(), api.DB, plan)
			if err != nil {
				t.Fatal(err)
			}
			want := service.PlanState{
				Balance: money.Agorot(tt.balance), Profit: money.Agorot(tt.profit),
				DepositsTotal: money.Agorot(tt.deposits), InterestTotal: money.Agorot(tt.interestTot),
			}
			want.OpenMonthStart, _ = calendar.Parse(tt.openMonth)
			if got != want {
				t.Errorf("State = %+v, want %+v", got, want)
			}
		})
	}
}

func TestCheckNoNegativeDay(t *testing.T) {
	e := func(day int, amount int64) service.Entry {
		return service.Entry{AmountAgorot: money.Agorot(amount), EffectiveDate: date(2026, 6, day)}
	}
	tests := []struct {
		name      string
		entries   []service.Entry
		candidate service.Entry
		wantErr   bool
	}{
		{"fine", []service.Entry{e(1, 100), e(5, 50)}, e(3, -80), false},
		{"negative in the middle but positive at the end", []service.Entry{e(1, 100), e(10, 100)}, e(2, -150), true},
		{"negative only on the candidate's date", []service.Entry{e(1, 100), e(3, 200)}, e(2, -150), true},
		{"later withdrawal pushed negative by an earlier one", []service.Entry{e(1, 100), e(5, -90)}, e(3, -20), true},
		{"exactly zero is allowed", []service.Entry{e(1, 100)}, e(2, -100), false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			err := service.CheckNoNegativeDay(tt.entries, tt.candidate)
			if tt.wantErr && !errors.Is(err, service.ErrNegativeBalance) {
				t.Fatalf("err = %v, want ErrNegativeBalance", err)
			}
			if !tt.wantErr && err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
		})
	}
}

// newPlanViaAPI opens a plan for a new kid on the API's current date.
func newPlanViaAPI(t *testing.T, api *testutil.API) service.Plan {
	t.Helper()
	dad := api.SeedParent("dad", parentPassword)
	kid := api.SeedKid("noa", kidPassword)
	res := dad.Do("POST", "/api/v1/plan-types", map[string]any{
		"name": "Piggy", "description": "x",
		"accepts_pocket_money": true, "accepts_external": true, "accepts_rollover": false,
		"bonus_rate_bp": 3000, "bonus_months": 3, "base_rate_bp": 1000, "term_months": 12,
		"withdrawal_rule": "free", "penalty_months": 0, "tax_rate_bp": 0, "is_goal": false,
	})
	if res.Status != http.StatusCreated {
		t.Fatalf("plan type: %d %s", res.Status, res.Body)
	}
	var pt struct{ ID int64 }
	res.JSON(&pt)
	res = dad.Do("POST", "/api/v1/plans", map[string]any{"kid_id": kid.UserID, "plan_type_id": pt.ID, "name": "Bike"})
	if res.Status != http.StatusCreated {
		t.Fatalf("plan: %d %s", res.Status, res.Body)
	}
	var plan service.Plan
	res.JSON(&plan)
	return plan
}
