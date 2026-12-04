package httpapi_test

import (
	"fmt"
	"net/http"
	"net/url"
	"testing"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/httpapi"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/insight"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/interest"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/testutil"
)

type insightWorld struct {
	api          *testutil.API
	dad          *testutil.Client
	ann, ben     *testutil.Client
	annID, benID int64
	typeID       int64
}

// newInsightWorld has a parent, two kids and a goal plan type (monthly cap 50000, total cap 500000, 25% tax).
func newInsightWorld(t *testing.T) *insightWorld {
	t.Helper()
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	ann, ben := api.SeedKid("ann", kidPassword), api.SeedKid("ben", kidPassword)
	body := validPlanType()
	body["name"], body["is_goal"] = "Goal saver", true
	planType := createPlanType(t, dad, body)
	return &insightWorld{api: api, dad: dad, ann: ann, ben: ben, annID: ann.UserID, benID: ben.UserID,
		typeID: int64(planType["id"].(float64))}
}

// openGoalPlan opens a goal plan for the kid on the clock's current day.
func (w *insightWorld) openGoalPlan(kidID, goal int64) int64 {
	w.api.T.Helper()
	plan := openPlan(w.api.T, w.dad, map[string]any{"kid_id": kidID, "plan_type_id": w.typeID, "name": "Bike",
		"goal_name": "Bike", "goal_amount_agorot": goal})
	return int64(plan["id"].(float64))
}

func (w *insightWorld) deposit(planID, amount int64, source string) {
	w.api.T.Helper()
	res := w.dad.Do("POST", fmt.Sprintf("/api/v1/plans/%d/deposits", planID), map[string]any{"amount_agorot": amount, "source": source})
	if res.Status != http.StatusCreated {
		w.api.T.Fatalf("deposit: %d %s", res.Status, res.Body)
	}
}

// at moves the clock and signs everyone in again, because sessions expire as the days pass.
func (w *insightWorld) at(year int, month time.Month, day int) {
	setToday(w.api.T, w.api, year, month, day)
	w.dad = w.api.LoginAs("dad", parentPassword)
	w.ann = w.api.LoginAs("ann", kidPassword)
	w.ben = w.api.LoginAs("ben", kidPassword)
}

func (w *insightWorld) get(c *testutil.Client, path string) map[string]any {
	w.api.T.Helper()
	res := c.Do("GET", path, nil)
	if res.Status != http.StatusOK {
		w.api.T.Fatalf("GET %s: %d %s", path, res.Status, res.Body)
	}
	var out map[string]any
	res.JSON(&out)
	return out
}

func (w *insightWorld) setForecastKnobs(window int, extra int64) {
	w.api.T.Helper()
	bank := validRewardBank()
	bank.ForecastWindowMonths, bank.ForecastExtraAgorot = window, extra
	if res := w.dad.Do("PUT", rewardSettingsPath, bank); res.Status != http.StatusOK {
		w.api.T.Fatalf("PUT settings: %d %s", res.Status, res.Body)
	}
}

func forecastPath(planID int64) string { return fmt.Sprintf("/api/v1/plans/%d/forecast", planID) }
func earningsPath(kidID int64) string  { return fmt.Sprintf("/api/v1/kids/%d/earnings", kidID) }
func simulationPath(planID int64, query string) string {
	return fmt.Sprintf("/api/v1/plans/%d/simulation?%s", planID, query)
}

// historyWorld has ann's goal plan opened on 2026-03-10 with deposits of 5000 (March), 3000 (April)
// and 1000 (May); today is 2026-06-15.
func historyWorld(t *testing.T) (*insightWorld, int64) {
	w := newInsightWorld(t)
	w.at(2026, time.March, 10)
	planID := w.openGoalPlan(w.annID, 100000)
	w.deposit(planID, 5000, "pocket_money")
	w.at(2026, time.April, 12)
	w.deposit(planID, 3000, "external")
	w.at(2026, time.May, 12)
	w.deposit(planID, 1000, "pocket_money")
	w.at(2026, time.June, 15)
	return w, planID
}

func TestForecast_UsesTheWindowAndExtraFromSettings(t *testing.T) {
	w, planID := historyWorld(t)

	first := w.get(w.dad, forecastPath(planID))
	if first["average_monthly_deposit"] != float64(3000) || first["window_months"] != float64(3) || first["extra"] != float64(2000) {
		t.Fatalf("defaults: %v", first)
	}
	if first["estimate"] != true || first["matures_on"] != "2027-03-10" {
		t.Fatalf("estimate/matures_on: %v", first)
	}

	w.setForecastKnobs(1, 5000)
	second := w.get(w.dad, forecastPath(planID))
	if second["average_monthly_deposit"] != float64(1000) || second["window_months"] != float64(1) {
		t.Errorf("window 1 should average May only: %v", second)
	}
	if second["extra"] != float64(5000) {
		t.Errorf("extra = %v, want 5000", second["extra"])
	}
}

func TestForecast_AverageIgnoresBonusesAndRollovers(t *testing.T) {
	w, planID := historyWorld(t)
	for _, row := range []struct{ kind, source string }{{"bonus", ""}, {"deposit", "rollover"}} {
		var source any
		if row.source != "" {
			source = row.source
		}
		if _, err := w.api.DB.Exec(`INSERT INTO ledger_entries (plan_id, kind, amount_agorot, source, effective_date)
			VALUES ($1, $2, 9000, $3, '2026-05-20')`, planID, row.kind, source); err != nil {
			t.Fatal(err)
		}
	}
	got := w.get(w.ann, forecastPath(planID))
	if got["average_monthly_deposit"] != float64(3000) {
		t.Fatalf("average = %v, want 3000 (bonus and rollover left out)", got["average_monthly_deposit"])
	}
}

func (w *insightWorld) reverseDeposit(planID int64, effective string) {
	w.api.T.Helper()
	var entryID int64
	if err := w.api.DB.QueryRow(`SELECT id FROM ledger_entries WHERE plan_id = $1 AND kind = 'deposit' AND effective_date >= $2::date
		AND effective_date < ($2::date + interval '1 month') ORDER BY id LIMIT 1`, planID, effective).Scan(&entryID); err != nil {
		w.api.T.Fatal(err)
	}
	res := w.dad.Do("POST", fmt.Sprintf("/api/v1/entries/%d/reversal", entryID), map[string]any{"note": "oops"})
	if res.Status != http.StatusCreated {
		w.api.T.Fatalf("reverse: %d %s", res.Status, res.Body)
	}
}

// D5: a reversal lowers the month it is dated in, not the month of the deposit it cancels.
func TestForecast_ReversalCountsInTheMonthItIsDated(t *testing.T) {
	w, planID := historyWorld(t)
	w.reverseDeposit(planID, "2026-04-01") // reversed on 2026-06-15; June is not in the March-May window
	got := w.get(w.dad, forecastPath(planID))
	if got["average_monthly_deposit"] != float64(3000) {
		t.Fatalf("average = %v, want 3000 (April keeps its deposit)", got["average_monthly_deposit"])
	}
}

func TestForecast_DepositReversedInTheSameMonthNetsOut(t *testing.T) {
	w := newInsightWorld(t)
	w.at(2026, time.March, 10)
	planID := w.openGoalPlan(w.annID, 100000)
	w.deposit(planID, 5000, "pocket_money")
	w.at(2026, time.April, 12)
	w.deposit(planID, 3000, "external")
	w.at(2026, time.May, 12)
	w.deposit(planID, 1000, "pocket_money")
	w.reverseDeposit(planID, "2026-05-01")
	w.at(2026, time.June, 15)
	got := w.get(w.dad, forecastPath(planID))
	if got["average_monthly_deposit"] != float64(2667) { // (5000 + 3000 + 0) / 3, half up
		t.Fatalf("average = %v, want 2667", got["average_monthly_deposit"])
	}
}

// Ruling R-P2: the month the plan opened in is a full month, however late in it the plan opened.
func TestForecast_OpeningMonthCountsAsAFullMonth(t *testing.T) {
	w := newInsightWorld(t)
	w.at(2026, time.May, 28)
	planID := w.openGoalPlan(w.annID, 100000)
	w.deposit(planID, 3000, "external")
	w.at(2026, time.June, 15)
	got := w.get(w.dad, forecastPath(planID))
	if got["average_monthly_deposit"] != float64(3000) {
		t.Fatalf("average = %v, want 3000 (May is one whole month, not pro-rated)", got["average_monthly_deposit"])
	}
}

func TestForecast_PlanOpenedThisMonthUsesThisMonthSoFar(t *testing.T) {
	w := newInsightWorld(t)
	planID := w.openGoalPlan(w.annID, 100000)
	w.deposit(planID, 4000, "external")
	got := w.get(w.dad, forecastPath(planID))
	if got["average_monthly_deposit"] != float64(4000) {
		t.Fatalf("average = %v, want 4000", got["average_monthly_deposit"])
	}
}

func TestForecast_NonGoalPlanRefused(t *testing.T) {
	w := newInsightWorld(t)
	body := validPlanType()
	body["name"] = "Plain"
	plain := createPlanType(t, w.dad, body)
	plan := openPlan(t, w.dad, map[string]any{"kid_id": w.annID, "plan_type_id": plain["id"], "name": "Plain"})
	res := w.dad.Do("GET", forecastPath(int64(plan["id"].(float64))), nil)
	if res.Status != http.StatusConflict || res.ErrorCode() != httpapi.CodeConflict {
		t.Fatalf("got %d %s", res.Status, res.Body)
	}
}

func TestForecast_MaturedPlanRefused(t *testing.T) {
	w := newInsightWorld(t)
	planID := w.openGoalPlan(w.annID, 100000)
	w.at(2027, time.June, 16)
	res := w.dad.Do("GET", forecastPath(planID), nil)
	if res.Status != http.StatusConflict || res.ErrorCode() != httpapi.CodeConflict {
		t.Fatalf("got %d %s", res.Status, res.Body)
	}
}

func TestSimulation_MatchesInsightSimulate(t *testing.T) {
	w := newInsightWorld(t)
	planID := w.openGoalPlan(w.annID, 100000)
	w.deposit(planID, 10000, "external")

	today := calendar.Date{Year: 2026, Month: time.June, Day: 15}
	monthlyCap, totalRemaining := money.Agorot(50000), money.Agorot(490000)
	base := insight.Base{
		Today: today, Balance: 10000,
		Terms: interest.Terms{BonusRateBP: 3000, BaseRateBP: 1000,
			BonusUntil: calendar.Date{Year: 2026, Month: time.September, Day: 15}, MaturesOn: calendar.Date{Year: 2027, Month: time.June, Day: 15}},
		MonthOpening: 0, MonthMovements: []interest.Movement{{Date: today, Amount: 10000}},
		MonthlyCap: &monthlyCap, TotalCapRemaining: &totalRemaining, TaxRateBP: 2500,
	}
	want := insight.Simulate(base, 1000, 6)

	got := w.get(w.ann, simulationPath(planID, "monthly_deposit_agorot=1000&months=6"))
	for key, expected := range map[string]money.Agorot{
		"deposits_added": want.DepositsAdded, "interest_earned": want.InterestEarned,
		"final_balance": want.FinalBalance, "final_after_tax": want.FinalAfterTax,
	} {
		if got[key] != float64(expected) {
			t.Errorf("%s = %v, want %d", key, got[key], expected)
		}
	}
	if got["months_used"] != float64(want.MonthsUsed) || got["limited_by_cap"] != want.LimitedByCap {
		t.Errorf("months_used/limited_by_cap = %v/%v, want %d/%v", got["months_used"], got["limited_by_cap"], want.MonthsUsed, want.LimitedByCap)
	}
	if points, _ := got["points"].([]any); len(points) != len(want.Points) {
		t.Errorf("points = %d, want %d", len(points), len(want.Points))
	}
	if got["monthly_cap_agorot"] != float64(50000) || got["total_cap_remaining_agorot"] != float64(490000) ||
		got["tax_rate_bp"] != float64(2500) || got["max_months"] != float64(12) {
		t.Errorf("bounds: %v", got)
	}
}

func TestSimulation_RejectsBadQuery(t *testing.T) {
	w := newInsightWorld(t)
	planID := w.openGoalPlan(w.annID, 100000)
	for name, query := range map[string]string{
		"missing both":    "",
		"missing months":  "monthly_deposit_agorot=1000",
		"missing deposit": "months=6",
		"negative":        "monthly_deposit_agorot=-5&months=6",
		"fractional":      "monthly_deposit_agorot=10.5&months=6",
		"fractional mths": "monthly_deposit_agorot=1000&months=2.5",
		"text":            "monthly_deposit_agorot=abc&months=6",
		"months zero":     "monthly_deposit_agorot=1000&months=0",
		"months too many": "monthly_deposit_agorot=1000&months=601",
		"deposit too big": "monthly_deposit_agorot=" + url.QueryEscape(fmt.Sprint(int64(money.MaxAmount)+1)) + "&months=6",
		"plus sign":       "monthly_deposit_agorot=%2B5&months=6",
	} {
		t.Run(name, func(t *testing.T) {
			res := w.dad.Do("GET", simulationPath(planID, query), nil)
			if res.Status != http.StatusBadRequest || res.ErrorCode() != httpapi.CodeInvalidInput {
				t.Fatalf("got %d %s", res.Status, res.Body)
			}
		})
	}
	if res := w.dad.Do("GET", simulationPath(planID, "monthly_deposit_agorot=0&months=600"), nil); res.Status != http.StatusOK {
		t.Fatalf("the limits themselves are allowed: %d %s", res.Status, res.Body)
	}
}

func TestSimulation_WritesNothing(t *testing.T) {
	w, planID := historyWorld(t)
	counts := func() [2]int {
		var c [2]int
		if err := w.api.DB.QueryRow(`SELECT (SELECT count(*) FROM ledger_entries), (SELECT count(*) FROM audit_log)`).Scan(&c[0], &c[1]); err != nil {
			t.Fatal(err)
		}
		return c
	}
	before := counts()
	w.get(w.ann, simulationPath(planID, "monthly_deposit_agorot=2000&months=12"))
	w.get(w.dad, forecastPath(planID))
	w.get(w.dad, earningsPath(w.annID))
	if after := counts(); after != before {
		t.Fatalf("ledger/audit rows %v -> %v", before, after)
	}
}

// threeMonthPlan gives ann a plan that earns 5% a month on 10000 for three months; today is 2026-09-01
// when it returns, with interest of 500, 525 and 551 credited and a bonus of 300 dated today.
func threeMonthPlan(t *testing.T, w *insightWorld) int64 {
	t.Helper()
	body := validPlanType()
	body["name"] = "Three months"
	body["bonus_rate_bp"], body["base_rate_bp"], body["term_months"], body["bonus_months"] = 7959, 7959, 3, 3
	body["withdrawal_rule"], body["penalty_months"], body["tax_rate_bp"] = "free", 0, 0
	body["monthly_cap_agorot"], body["total_cap_agorot"] = nil, nil
	planType := createPlanType(t, w.dad, body)
	w.at(2026, time.June, 1)
	plan := openPlan(t, w.dad, map[string]any{"kid_id": w.annID, "plan_type_id": planType["id"], "name": "Short"})
	planID := int64(plan["id"].(float64))
	w.deposit(planID, 10000, "external")
	for _, month := range []time.Month{time.July, time.August, time.September} {
		w.at(2026, month, 1)
		w.api.RunJob()
	}
	if _, err := w.api.DB.Exec(`INSERT INTO ledger_entries (plan_id, kind, amount_agorot, effective_date)
		VALUES ($1, 'bonus', 300, '2026-09-01')`, planID); err != nil {
		t.Fatal(err)
	}
	return planID
}

func TestEarnings_ThisMonthTotalAndInterestOnInterest(t *testing.T) {
	w := newInsightWorld(t)
	planID := threeMonthPlan(t, w)
	for _, viewer := range []*testutil.Client{w.dad, w.ann} {
		got := w.get(viewer, earningsPath(w.annID))
		want := map[string]float64{"interest_this_month": 551, "interest_total": 1576, "interest_on_interest_total": 76, "bonuses_total": 300}
		for key, expected := range want {
			if got[key] != expected {
				t.Errorf("%s = %v, want %v", key, got[key], expected)
			}
		}
		plans, _ := got["plans"].([]any)
		if len(plans) != 1 {
			t.Fatalf("plans: %v", got["plans"])
		}
		perPlan := plans[0].(map[string]any)
		for key, expected := range want {
			if perPlan[key] != expected {
				t.Errorf("plan %s = %v, want %v", key, perPlan[key], expected)
			}
		}
		if perPlan["plan_id"] != float64(planID) {
			t.Errorf("plan_id = %v", perPlan["plan_id"])
		}
	}

	// the next month, none of it is "this month" any more
	w.at(2026, time.October, 5)
	if got := w.get(w.dad, earningsPath(w.annID)); got["interest_this_month"] != float64(0) || got["interest_total"] != float64(1576) {
		t.Errorf("october: %v", got)
	}
}

func TestEarnings_ClosedPlanStillCounts(t *testing.T) {
	w := newInsightWorld(t)
	planID := threeMonthPlan(t, w)
	res := w.dad.Do("POST", fmt.Sprintf("/api/v1/plans/%d/payouts", planID), map[string]any{"amount_agorot": 10000 + 1576 + 300})
	if res.Status != http.StatusCreated {
		t.Fatalf("payout: %d %s", res.Status, res.Body)
	}
	var status string
	if err := w.api.DB.QueryRow(`SELECT status FROM plans WHERE id = $1`, planID).Scan(&status); err != nil || status != "closed" {
		t.Fatalf("status %q %v, want closed", status, err)
	}
	got := w.get(w.ann, earningsPath(w.annID))
	for key, want := range map[string]float64{"interest_this_month": 551, "interest_total": 1576, "interest_on_interest_total": 76, "bonuses_total": 300} {
		if got[key] != want {
			t.Errorf("%s = %v, want %v", key, got[key], want)
		}
	}
}

func TestInsights_FeatureOffGives409_ForKidAndParent(t *testing.T) {
	cases := []struct {
		name string
		off  func(*rewardFeaturesJSON)
		path func(w *insightWorld, planID int64) string
	}{
		{"forecast", offForecast, func(_ *insightWorld, planID int64) string { return forecastPath(planID) }},
		{"simulator", offSimulator, func(_ *insightWorld, planID int64) string {
			return simulationPath(planID, "monthly_deposit_agorot=1000&months=6")
		}},
		{"earnings", offEarnings, func(w *insightWorld, _ int64) string { return earningsPath(w.annID) }},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			w := newInsightWorld(t)
			planID := w.openGoalPlan(w.annID, 100000)
			path := tc.path(w, planID)
			for _, viewer := range []*testutil.Client{w.dad, w.ann} {
				if res := viewer.Do("GET", path, nil); res.Status != http.StatusOK {
					t.Fatalf("switched on: %d %s", res.Status, res.Body)
				}
			}
			bank := validRewardBank()
			bank.rewardFeaturesJSON = featuresWith(tc.off)
			if res := w.dad.Do("PUT", rewardSettingsPath, bank); res.Status != http.StatusOK {
				t.Fatalf("PUT settings: %d %s", res.Status, res.Body)
			}
			for _, viewer := range []*testutil.Client{w.dad, w.ann} {
				res := viewer.Do("GET", path, nil)
				if res.Status != http.StatusConflict || res.ErrorCode() != httpapi.CodeFeatureDisabled {
					t.Errorf("switched off: %d %s", res.Status, res.Body)
				}
			}
		})
	}
}

func TestInsights_KidOwnOnly(t *testing.T) {
	w := newInsightWorld(t)
	benPlan := w.openGoalPlan(w.benID, 100000)
	for _, path := range []string{forecastPath(benPlan), simulationPath(benPlan, "monthly_deposit_agorot=1000&months=6"), earningsPath(w.benID)} {
		res := w.ann.Do("GET", path, nil)
		if res.Status != http.StatusNotFound || res.ErrorCode() != httpapi.CodeNotFound {
			t.Errorf("%s: %d %s", path, res.Status, res.Body)
		}
	}
	if res := w.dad.Do("GET", earningsPath(999999), nil); res.Status != http.StatusNotFound {
		t.Errorf("unknown kid: %d %s", res.Status, res.Body)
	}
	if res := w.dad.Do("GET", earningsPath(w.dad.UserID), nil); res.Status != http.StatusNotFound {
		t.Errorf("a parent id is not a kid: %d %s", res.Status, res.Body)
	}
}

func TestInsights_KidCanCallAllThree(t *testing.T) {
	w := newInsightWorld(t)
	planID := w.openGoalPlan(w.annID, 100000)
	for _, path := range []string{forecastPath(planID), simulationPath(planID, "monthly_deposit_agorot=1000&months=6"), earningsPath(w.annID)} {
		if res := w.ann.Do("GET", path, nil); res.Status != http.StatusOK {
			t.Errorf("%s: %d %s", path, res.Status, res.Body)
		}
	}
}
