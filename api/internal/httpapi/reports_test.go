package httpapi_test

import (
	"context"
	"fmt"
	"net/http"
	"reflect"
	"testing"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/takeout"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/testutil"
)

type reportsWorld struct {
	api *testutil.API
	dad *testutil.Client
	kid *testutil.Client
}

func newReportsWorld(t *testing.T) reportsWorld {
	t.Helper()
	api := testutil.NewAPI(t) // clock: 2026-06-15
	return reportsWorld{api: api, dad: api.SeedParent("dad", parentPassword), kid: api.SeedKid("noa", kidPassword)}
}

// plan opens a plan of a fresh plan type (validPlanType plus overrides) for the kid.
func (w reportsWorld) plan(kid *testutil.Client, typeOverrides map[string]any, planBody map[string]any) map[string]any {
	w.api.T.Helper()
	body := validPlanType()
	for k, v := range typeOverrides {
		body[k] = v
	}
	body["name"] = fmt.Sprintf("type-%d", time.Now().UnixNano())
	pt := createPlanType(w.api.T, w.dad, body)
	req := map[string]any{"kid_id": kid.UserID, "plan_type_id": pt["id"], "name": "Plan"}
	for k, v := range planBody {
		req[k] = v
	}
	return openPlan(w.api.T, w.dad, req)
}

func (w reportsWorld) deposit(plan map[string]any, amount int, source string, extra map[string]any) {
	w.api.T.Helper()
	body := map[string]any{"amount_agorot": amount, "source": source}
	for k, v := range extra {
		body[k] = v
	}
	if res := w.dad.Do("POST", planPath(plan)+"/deposits", body); res.Status != http.StatusCreated {
		w.api.T.Fatalf("deposit: %d %s", res.Status, res.Body)
	}
}

func (w reportsWorld) sql(query string, args ...any) {
	w.api.T.Helper()
	if _, err := w.api.DB.Exec(query, args...); err != nil {
		w.api.T.Fatalf("sql %q: %v", query, err)
	}
}

func (w reportsWorld) interestEntry(plan map[string]any, amount int, month, effective string) {
	w.api.T.Helper()
	w.sql(`INSERT INTO ledger_entries (plan_id, kind, amount_agorot, effective_date, interest_month)
	       VALUES ($1, 'interest', $2, $3, $4)`, int64(plan["id"].(float64)), amount, effective, month)
}

func (w reportsWorld) bonusEntry(plan map[string]any, amount int, effective string) {
	w.api.T.Helper()
	w.sql(`INSERT INTO ledger_entries (plan_id, kind, amount_agorot, effective_date)
	       VALUES ($1, 'bonus', $2, $3)`, int64(plan["id"].(float64)), amount, effective)
}

func get(t *testing.T, c *testutil.Client, path string, out any) {
	t.Helper()
	res := c.Do("GET", path, nil)
	if res.Status != http.StatusOK {
		t.Fatalf("GET %s: %d %s", path, res.Status, res.Body)
	}
	res.JSON(out)
}

type homePlan struct {
	PlanID          int64   `json:"plan_id"`
	Balance         int64   `json:"balance"`
	CurrentRateBP   int     `json:"current_rate_bp"`
	MaturesOn       string  `json:"matures_on"`
	Status          string  `json:"status"`
	TaxRateBP       int     `json:"tax_rate_bp"`
	NetIfEndedToday int64   `json:"net_if_ended_today"`
	GoalName        *string `json:"goal_name"`
	GoalAmount      *int64  `json:"goal_amount"`
	GoalRemaining   *int64  `json:"goal_remaining"`
	GoalReached     *bool   `json:"goal_reached"`
}

type homeResponse struct {
	TotalSaved          int64      `json:"total_saved"`
	TotalInterestEarned int64      `json:"total_interest_earned"`
	TotalBonusesEarned  int64      `json:"total_bonuses_earned"`
	Plans               []homePlan `json:"plans"`
}

func TestHome_TotalsAndGoalProgress(t *testing.T) {
	w := newReportsWorld(t)
	goal := w.plan(w.kid, map[string]any{"is_goal": true, "monthly_cap_agorot": nil, "total_cap_agorot": nil},
		map[string]any{"goal_name": "Bike", "goal_amount_agorot": 90000})
	other := w.plan(w.kid, nil, nil)
	w.deposit(goal, 31260, "pocket_money", nil)
	w.deposit(other, 1000, "pocket_money", nil)
	w.interestEntry(other, 200, "2026-05-01", "2026-06-01")
	w.bonusEntry(other, 50, "2026-06-01")
	// a closed plan's interest still counts towards the lifetime total but not the cards
	closed := w.plan(w.kid, nil, nil)
	w.interestEntry(closed, 70, "2026-05-01", "2026-06-01")
	w.sql(`UPDATE plans SET status = 'closed' WHERE id = $1`, int64(closed["id"].(float64)))
	kid := w.api.LoginAs("noa", kidPassword)

	var home homeResponse
	get(t, kid, "/api/v1/home", &home)
	if home.TotalSaved != 31260+1250 || home.TotalInterestEarned != 200+70 || home.TotalBonusesEarned != 50 || len(home.Plans) != 2 {
		t.Fatalf("home: %+v", home)
	}
	var card homePlan
	for _, p := range home.Plans {
		if p.PlanID == int64(goal["id"].(float64)) {
			card = p
		}
	}
	if card.GoalAmount == nil || *card.GoalAmount != 90000 || *card.GoalRemaining != 58740 || *card.GoalReached ||
		*card.GoalName != "Bike" || card.CurrentRateBP != 3000 || card.Status != "active" || card.MaturesOn != "2027-06-15" {
		t.Fatalf("goal card: %+v", card)
	}

	w.deposit(goal, 58740, "pocket_money", nil)
	kid = w.api.LoginAs("noa", kidPassword)
	get(t, kid, "/api/v1/home", &home)
	for _, p := range home.Plans {
		if p.PlanID == int64(goal["id"].(float64)) && (*p.GoalRemaining != 0 || !*p.GoalReached) {
			t.Fatalf("goal at 90000: %+v", p)
		}
		if p.PlanID == int64(other["id"].(float64)) && p.GoalName != nil {
			t.Fatalf("non-goal plan must not carry goal fields: %+v", p)
		}
	}
}

func TestHome_NetIfEndedToday_MatchesSplit(t *testing.T) {
	w := newReportsWorld(t)
	plan := w.plan(w.kid, nil, nil) // tax 25%
	w.deposit(plan, 9000, "pocket_money", nil)
	w.interestEntry(plan, 1000, "2026-05-01", "2026-06-01")
	kid := w.api.LoginAs("noa", kidPassword)
	var home homeResponse
	get(t, kid, "/api/v1/home", &home)
	// balance 10000, profit 1000, tax 25% of 1000 = 250
	if home.Plans[0].Balance != 10000 || home.Plans[0].NetIfEndedToday != 9750 || home.Plans[0].TaxRateBP != 2500 {
		t.Fatalf("card: %+v", home.Plans[0])
	}
}

func TestHome_CurrentRate_BaseAfterBonus_ZeroWhenMatured(t *testing.T) {
	w := newReportsWorld(t)
	plan := w.plan(w.kid, nil, nil) // bonus 3000 for 3 months, base 1000, 12 months
	setDay := func(y int, m time.Month, d int) {
		setToday(t, w.api, y, m, d)
	}
	setDay(2026, time.October, 1)
	kid := w.api.LoginAs("noa", kidPassword)
	var home homeResponse
	get(t, kid, "/api/v1/home", &home)
	if home.Plans[0].CurrentRateBP != 1000 {
		t.Fatalf("after bonus: %+v", home.Plans[0])
	}
	setDay(2027, time.June, 15)
	kid = w.api.LoginAs("noa", kidPassword)
	get(t, kid, "/api/v1/home", &home)
	if home.Plans[0].CurrentRateBP != 0 {
		t.Fatalf("matured: %+v (plan %v)", home.Plans[0], plan["id"])
	}
}

func TestHome_ParentForbidden_KidOwnOnly(t *testing.T) {
	w := newReportsWorld(t)
	other := w.api.SeedKid("lev", kidPassword)
	plan := w.plan(w.kid, nil, nil)
	w.deposit(plan, 5000, "pocket_money", nil)

	if res := w.dad.Do("GET", "/api/v1/home", nil); res.Status != http.StatusForbidden || res.ErrorCode() != "forbidden" {
		t.Fatalf("parent on home: %d %s", res.Status, res.Body)
	}
	var home homeResponse
	get(t, other, "/api/v1/home", &home)
	if home.TotalSaved != 0 || len(home.Plans) != 0 {
		t.Fatalf("other kid sees %+v", home)
	}
}

type seriesPoint struct {
	Date    string `json:"date"`
	Balance int64  `json:"balance"`
}

type seriesResponse struct {
	History    []seriesPoint `json:"history"`
	Projection []seriesPoint `json:"projection"`
}

func TestSeries_HistoryMatchesLedger_AndKidOwnOnly(t *testing.T) {
	w := newReportsWorld(t)
	plan := w.plan(w.kid, nil, nil)
	w.deposit(plan, 5000, "pocket_money", nil)
	w.interestEntry(plan, 300, "2026-06-01", "2026-07-01")
	w.interestEntry(plan, 200, "2026-07-01", "2026-08-01")
	w.interestEntry(plan, 0, "2026-08-01", "2026-09-01") // the deposit below settles due months, so August is already credited
	setToday(t, w.api, 2026, time.September, 10)
	w.dad = w.api.LoginAs("dad", parentPassword)
	w.deposit(plan, 1000, "pocket_money", map[string]any{"effective_date": "2026-09-02"})
	kid := w.api.LoginAs("noa", kidPassword)

	var series seriesResponse
	get(t, kid, planPath(plan)+"/series", &series)
	wantHistory := []seriesPoint{
		{"2026-06-30", 5000}, {"2026-07-31", 5300}, {"2026-08-31", 5500}, {"2026-09-10", 6500},
	}
	if len(series.History) != len(wantHistory) {
		t.Fatalf("history: %+v", series.History)
	}
	for i, want := range wantHistory {
		if series.History[i] != want {
			t.Fatalf("history[%d]: want %+v got %+v", i, want, series.History[i])
		}
	}
	first, last := series.Projection[0], series.Projection[len(series.Projection)-1]
	if first.Date != "2026-09-10" || first.Balance != 6500 || last.Date != "2027-06-15" || last.Balance <= 6500 {
		t.Fatalf("projection: %+v", series.Projection)
	}

	var asParent seriesResponse
	get(t, w.dad, planPath(plan)+"/series", &asParent)
	if len(asParent.History) != 4 {
		t.Fatalf("parent history: %+v", asParent.History)
	}
	other := w.api.SeedKid("lev", kidPassword)
	if res := other.Do("GET", planPath(plan)+"/series", nil); res.Status != http.StatusNotFound || res.ErrorCode() != "not_found" {
		t.Fatalf("other kid: %d %s", res.Status, res.Body)
	}
}

type overviewKid struct {
	KidID                int64 `json:"kid_id"`
	TotalSaved           int64 `json:"total_saved"`
	PocketMoneyDeposited int64 `json:"pocket_money_deposited"`
	MinSaving            int64 `json:"min_saving"`
	Shortfall            bool  `json:"shortfall"`
	Matured              []struct {
		PlanID  int64 `json:"plan_id"`
		Balance int64 `json:"balance"`
	} `json:"matured"`
}

type overviewResponse struct {
	Kids []overviewKid `json:"kids"`
}

func (o overviewResponse) kid(t *testing.T, id int64) overviewKid {
	t.Helper()
	for _, k := range o.Kids {
		if k.KidID == id {
			return k
		}
	}
	t.Fatalf("kid %d missing from %+v", id, o)
	return overviewKid{}
}

func TestOverview_ShortfallFlag(t *testing.T) {
	w := newReportsWorld(t)
	lev := w.api.SeedKid("lev", kidPassword)
	w.sql(`UPDATE users SET min_saving_agorot = 2000 WHERE role = 'kid'`)
	exact := w.plan(w.kid, nil, nil)
	short := w.plan(lev, nil, nil)
	w.deposit(exact, 2000, "pocket_money", nil)
	w.deposit(short, 1999, "pocket_money", nil)
	w.deposit(short, 5000, "external", nil) // does not count

	var overview overviewResponse
	get(t, w.dad, "/api/v1/overview", &overview)
	if k := overview.kid(t, w.kid.UserID); k.PocketMoneyDeposited != 2000 || k.Shortfall || k.MinSaving != 2000 || k.TotalSaved != 2000 {
		t.Fatalf("exact: %+v", k)
	}
	if k := overview.kid(t, lev.UserID); k.PocketMoneyDeposited != 1999 || !k.Shortfall || k.TotalSaved != 6999 {
		t.Fatalf("short: %+v", k)
	}
	for _, c := range []*testutil.Client{w.kid, lev} {
		for _, path := range []string{"/api/v1/overview", "/api/v1/liability"} {
			if res := c.Do("GET", path, nil); res.Status != http.StatusForbidden || res.ErrorCode() != "forbidden" {
				t.Fatalf("kid on %s: %d %s", path, res.Status, res.Body)
			}
		}
	}
}

func TestOverview_OnlyCurrentMonthCounts(t *testing.T) {
	w := newReportsWorld(t)
	w.sql(`UPDATE users SET min_saving_agorot = 2000 WHERE role = 'kid'`)
	plan := w.plan(w.kid, nil, nil)
	w.deposit(plan, 3000, "pocket_money", nil)
	setToday(t, w.api, 2026, time.July, 2)
	w.dad = w.api.LoginAs("dad", parentPassword)
	var overview overviewResponse
	get(t, w.dad, "/api/v1/overview", &overview)
	if k := overview.kid(t, w.kid.UserID); k.PocketMoneyDeposited != 0 || !k.Shortfall {
		t.Fatalf("new month: %+v", k)
	}
}

func TestOverview_ReversalOfEarlierMonthLowersThisMonth(t *testing.T) {
	w := newReportsWorld(t)
	w.sql(`UPDATE users SET min_saving_agorot = 2000 WHERE role = 'kid'`)
	plan := w.plan(w.kid, nil, nil)
	planID := int64(plan["id"].(float64))
	w.deposit(plan, 2000, "pocket_money", nil) // June
	setToday(t, w.api, 2026, time.July, 1)
	w.api.RunJob()
	setToday(t, w.api, 2026, time.July, 16)
	w.dad = w.api.LoginAs("dad", parentPassword)

	var juneEntry int64
	if err := w.api.DB.QueryRow(`SELECT id FROM ledger_entries WHERE plan_id = $1 AND kind = 'deposit' ORDER BY id LIMIT 1`, planID).Scan(&juneEntry); err != nil {
		t.Fatal(err)
	}
	if res := w.dad.Do("POST", fmt.Sprintf("/api/v1/entries/%d/reversal", juneEntry), map[string]any{"note": "mistake"}); res.Status != http.StatusCreated {
		t.Fatalf("reverse June deposit: %d %s", res.Status, res.Body)
	}
	w.deposit(plan, 2000, "pocket_money", nil) // July

	var overview overviewResponse
	get(t, w.dad, "/api/v1/overview", &overview)
	if k := overview.kid(t, w.kid.UserID); k.PocketMoneyDeposited != 0 || !k.Shortfall {
		t.Fatalf("overview after reversing June: %+v, want 0 this month and shortfall", k)
	}
	var reminder reminderOut
	get(t, w.dad, fmt.Sprintf("/api/v1/kids/%d/reminder", w.kid.UserID), &reminder)
	if reminder.State != "ask" || reminder.Amount != 2000 {
		t.Fatalf("reminder after reversing June: %+v, want ask 2000", reminder)
	}
}

func TestOverview_ListsMaturedPlans(t *testing.T) {
	w := newReportsWorld(t)
	matured := w.plan(w.kid, nil, nil)
	active := w.plan(w.kid, nil, nil)
	w.deposit(matured, 4000, "pocket_money", nil)
	w.deposit(active, 1000, "pocket_money", nil)
	w.sql(`UPDATE plans SET status = 'matured' WHERE id = $1`, int64(matured["id"].(float64)))

	var overview overviewResponse
	get(t, w.dad, "/api/v1/overview", &overview)
	k := overview.kid(t, w.kid.UserID)
	if len(k.Matured) != 1 || k.Matured[0].PlanID != int64(matured["id"].(float64)) || k.Matured[0].Balance != 4000 || k.TotalSaved != 5000 {
		t.Fatalf("matured list: %+v", k)
	}
}

type liabilityFigures struct {
	OwedNow                      int64 `json:"owed_now"`
	OwedNowAfterTax              int64 `json:"owed_now_after_tax"`
	AtMaturityNoDeposits         int64 `json:"at_maturity_no_deposits"`
	AtMaturityNoDepositsAfterTax int64 `json:"at_maturity_no_deposits_after_tax"`
	AtMaturityWithDeposits       int64 `json:"at_maturity_with_deposits"`
	AtMaturityWithDepositsTax    int64 `json:"at_maturity_with_deposits_after_tax"`
	NoMonthlyCap                 bool  `json:"no_monthly_cap"`
}

type liabilityResponse struct {
	Plans []struct {
		PlanID int64 `json:"plan_id"`
		liabilityFigures
	} `json:"plans"`
	Totals liabilityFigures `json:"totals"`
}

func TestLiability_TotalsEqualSumOfPlans(t *testing.T) {
	w := newReportsWorld(t)
	lev := w.api.SeedKid("lev", kidPassword)
	a := w.plan(w.kid, nil, nil)
	b := w.plan(lev, map[string]any{"tax_rate_bp": 1000, "monthly_cap_agorot": 7777}, nil)
	w.deposit(a, 12345, "pocket_money", nil)
	w.deposit(b, 6789, "pocket_money", nil)
	w.interestEntry(a, 321, "2026-05-01", "2026-06-01")
	closed := w.plan(w.kid, nil, nil)
	w.deposit(closed, 40000, "pocket_money", nil)
	w.sql(`UPDATE plans SET status = 'closed' WHERE id = $1`, int64(closed["id"].(float64)))

	var out liabilityResponse
	get(t, w.dad, "/api/v1/liability", &out)
	if len(out.Plans) != 2 {
		t.Fatalf("closed plans must be excluded: %+v", out.Plans)
	}
	var sum liabilityFigures
	for _, p := range out.Plans {
		sum.OwedNow += p.OwedNow
		sum.OwedNowAfterTax += p.OwedNowAfterTax
		sum.AtMaturityNoDeposits += p.AtMaturityNoDeposits
		sum.AtMaturityNoDepositsAfterTax += p.AtMaturityNoDepositsAfterTax
		sum.AtMaturityWithDeposits += p.AtMaturityWithDeposits
		sum.AtMaturityWithDepositsTax += p.AtMaturityWithDepositsTax
	}
	got := out.Totals
	got.NoMonthlyCap = false
	if got != sum || out.Totals.OwedNow != 12345+321+6789 {
		t.Fatalf("totals %+v, sum of plans %+v", out.Totals, sum)
	}
	for _, p := range out.Plans {
		if p.OwedNowAfterTax > p.OwedNow || p.AtMaturityNoDeposits < p.OwedNow ||
			p.AtMaturityWithDeposits < p.AtMaturityNoDeposits ||
			p.AtMaturityWithDepositsTax > p.AtMaturityWithDeposits {
			t.Fatalf("implausible plan figures: %+v", p)
		}
	}
	// tax is charged only on profit: plan a has profit 321, so owed now after tax is 321*25% less
	for _, p := range out.Plans {
		if p.PlanID == int64(a["id"].(float64)) && p.OwedNow-p.OwedNowAfterTax != 80 {
			t.Fatalf("plan a owed-now tax: %+v", p)
		}
	}
}

func TestLiability_NoMonthlyCapUsesPocketMoneyAndFlags(t *testing.T) {
	w := newReportsWorld(t)
	w.sql(`UPDATE users SET pocket_money_agorot = 10000 WHERE role = 'kid'`)
	noInterest := map[string]any{"bonus_rate_bp": 0, "base_rate_bp": 0, "monthly_cap_agorot": nil, "total_cap_agorot": nil}
	accepts := w.plan(w.kid, noInterest, nil)
	noInterestNoPocket := map[string]any{"bonus_rate_bp": 0, "base_rate_bp": 0, "monthly_cap_agorot": nil,
		"total_cap_agorot": nil, "accepts_pocket_money": false}
	refuses := w.plan(w.kid, noInterestNoPocket, nil)
	w.deposit(accepts, 5000, "pocket_money", nil)
	w.deposit(refuses, 5000, "external", nil)

	var out liabilityResponse
	get(t, w.dad, "/api/v1/liability", &out)
	for _, p := range out.Plans {
		if !p.NoMonthlyCap {
			t.Fatalf("no_monthly_cap should be set: %+v", p)
		}
		switch p.PlanID {
		case int64(accepts["id"].(float64)):
			// twelve month starts (Jul 2026 .. Jun 2027) each add the 10000 pocket money
			if p.AtMaturityNoDeposits != 5000 || p.AtMaturityWithDeposits != 5000+12*10000 {
				t.Fatalf("accepting plan: %+v", p)
			}
		case int64(refuses["id"].(float64)):
			if p.AtMaturityWithDeposits != 5000 {
				t.Fatalf("plan refusing pocket money: %+v", p)
			}
		}
	}
	if !out.Totals.NoMonthlyCap {
		t.Fatalf("totals flag: %+v", out.Totals)
	}
}

func TestOverview_InactiveKidAppearsOnlyWhileHoldingAnOpenPlan(t *testing.T) {
	w := newReportsWorld(t)
	holding := w.api.SeedKid("lev", kidPassword)
	finished := w.api.SeedKid("eli", kidPassword)
	holdingPlan := w.plan(holding, nil, nil)
	w.deposit(holdingPlan, 3000, "pocket_money", nil)
	closedPlan := w.plan(finished, nil, nil)
	w.sql(`UPDATE plans SET status = 'closed' WHERE id = $1`, int64(closedPlan["id"].(float64)))
	w.sql(`UPDATE users SET active = false WHERE id IN ($1, $2)`, holding.UserID, finished.UserID)

	var overview overviewResponse
	get(t, w.dad, "/api/v1/overview", &overview)
	if k := overview.kid(t, holding.UserID); k.TotalSaved != 3000 {
		t.Fatalf("inactive kid with an active plan: %+v", k)
	}
	for _, k := range overview.Kids {
		if k.KidID == finished.UserID {
			t.Fatalf("inactive kid with only closed plans is listed: %+v", k)
		}
	}
}

func TestOverview_ShowsMaturedBeforeJob(t *testing.T) {
	w := newMaturityDayWorld(t)
	var overview overviewResponse
	get(t, w.dad, "/api/v1/overview", &overview)
	var kidID int64
	if err := w.api.DB.QueryRow(`SELECT kid_id FROM plans WHERE id = $1`, planID(w.plan)).Scan(&kidID); err != nil {
		t.Fatal(err)
	}
	k := overview.kid(t, kidID)
	if len(k.Matured) != 1 || k.Matured[0].PlanID != planID(w.plan) {
		t.Fatalf("matured list = %+v, want the plan", k.Matured)
	}
	if got := w.storedStatus(); got != "active" {
		t.Errorf("stored status = %q; a read must not write", got)
	}
}

func TestPlanGet_ReportsEffectiveStatus(t *testing.T) {
	w := newMaturityDayWorld(t)
	var plan struct {
		Status string `json:"status"`
	}
	get(t, w.dad, planPath(w.plan), &plan)
	if plan.Status != "matured" {
		t.Errorf("GET plan status = %q, want matured", plan.Status)
	}
	var list []struct {
		Status string `json:"status"`
	}
	get(t, w.dad, "/api/v1/plans", &list)
	if len(list) != 1 || list[0].Status != "matured" {
		t.Errorf("plan list = %+v, want one matured plan", list)
	}
	if got := w.storedStatus(); got != "active" {
		t.Errorf("stored status = %q; a read must not write", got)
	}
}

type summaryResponse struct {
	PlanID                    int64  `json:"plan_id"`
	Status                    string `json:"status"`
	Today                     string `json:"today"`
	Balance                   int64  `json:"balance_agorot"`
	DepositsTotal             int64  `json:"deposits_total_agorot"`
	Profit                    int64  `json:"profit_agorot"`
	InterestEarned            int64  `json:"interest_earned_agorot"`
	BonusesEarned             int64  `json:"bonuses_earned_agorot"`
	CurrentRateBP             int    `json:"current_rate_bp"`
	NetIfEndedToday           int64  `json:"net_if_ended_today_agorot"`
	EarliestDepositDate       string `json:"earliest_deposit_date"`
	MonthlyCapRemainingAgorot *int64 `json:"monthly_cap_remaining_agorot"`
	TotalCapRemainingAgorot   *int64 `json:"total_cap_remaining_agorot"`
	GoalRemaining             *int64 `json:"goal_remaining_agorot"`
	GoalReached               *bool  `json:"goal_reached"`
}

func (w reportsWorld) summary(c *testutil.Client, plan map[string]any) summaryResponse {
	w.api.T.Helper()
	var s summaryResponse
	get(w.api.T, c, planPath(plan)+"/summary", &s)
	return s
}

func TestSummary_FiguresMatchLedger(t *testing.T) {
	w := newReportsWorld(t)
	plan := w.plan(w.kid, nil, nil) // bonus 3000 for 3 months, base 1000, tax 2500, penalty rule
	w.deposit(plan, 30000, "pocket_money", nil)
	w.deposit(plan, 20000, "external", nil)
	w.interestEntry(plan, 1000, "2026-05-01", "2026-06-01")
	w.bonusEntry(plan, 200, "2026-06-01")
	if res := w.dad.Do("POST", planPath(plan)+"/withdrawals", map[string]any{"amount_agorot": 10000}); res.Status != http.StatusCreated && res.Status != http.StatusOK {
		t.Fatalf("withdraw: %d %s", res.Status, res.Body)
	}

	stored, err := w.api.Store.PlanByID(context.Background(), int64(plan["id"].(float64)))
	if err != nil {
		t.Fatal(err)
	}
	state, err := w.api.Ledger.State(context.Background(), w.api.DB, stored)
	if err != nil {
		t.Fatal(err)
	}
	split, err := takeout.Split(takeout.Input{
		Amount: state.Balance, Balance: state.Balance, Profit: state.Profit, TaxRateBP: stored.TaxRateBP, ChargeTax: true,
	})
	if err != nil {
		t.Fatal(err)
	}
	if state.Profit <= 0 || int64(split.Cash) >= int64(state.Balance) {
		t.Fatalf("scenario must tax a profit: state %+v split %+v", state, split)
	}

	for name, c := range map[string]*testutil.Client{"parent": w.dad, "kid": w.api.LoginAs("noa", kidPassword)} {
		s := w.summary(c, plan)
		want := summaryResponse{
			PlanID: int64(plan["id"].(float64)), Status: "active", Today: "2026-06-15",
			Balance: int64(state.Balance), DepositsTotal: int64(state.DepositsTotal), Profit: int64(state.Profit),
			InterestEarned: 1000, BonusesEarned: 200, CurrentRateBP: 3000, NetIfEndedToday: int64(split.Cash),
			EarliestDepositDate: "2026-06-15",
		}
		if s.MonthlyCapRemainingAgorot == nil || s.TotalCapRemainingAgorot == nil {
			t.Fatalf("%s: caps should be set: %+v", name, s)
		}
		s.MonthlyCapRemainingAgorot, s.TotalCapRemainingAgorot = nil, nil
		if s != want {
			t.Fatalf("%s: want %+v got %+v", name, want, s)
		}
	}
}

func TestSummary_CapsRemaining(t *testing.T) {
	w := newReportsWorld(t)
	capped := w.plan(w.kid, map[string]any{"monthly_cap_agorot": 10000, "total_cap_agorot": 25000}, nil)
	w.deposit(capped, 6000, "pocket_money", nil)
	s := w.summary(w.dad, capped)
	if s.MonthlyCapRemainingAgorot == nil || *s.MonthlyCapRemainingAgorot != 4000 ||
		s.TotalCapRemainingAgorot == nil || *s.TotalCapRemainingAgorot != 19000 {
		t.Fatalf("capped: %+v", s)
	}

	uncapped := w.plan(w.kid, map[string]any{"monthly_cap_agorot": nil, "total_cap_agorot": nil}, nil)
	w.deposit(uncapped, 6000, "pocket_money", nil)
	s = w.summary(w.dad, uncapped)
	if s.MonthlyCapRemainingAgorot != nil || s.TotalCapRemainingAgorot != nil {
		t.Fatalf("uncapped: %+v", s)
	}

	reached := w.plan(w.kid, map[string]any{"monthly_cap_agorot": 10000, "total_cap_agorot": 10000}, nil)
	w.deposit(reached, 10000, "pocket_money", nil)
	s = w.summary(w.dad, reached)
	if s.MonthlyCapRemainingAgorot == nil || *s.MonthlyCapRemainingAgorot != 0 ||
		s.TotalCapRemainingAgorot == nil || *s.TotalCapRemainingAgorot != 0 {
		t.Fatalf("reached: %+v", s)
	}

	// Rows written behind the API's back can exceed a cap; the figure never goes below zero.
	over := w.plan(w.kid, map[string]any{"monthly_cap_agorot": 10000, "total_cap_agorot": 10000}, nil)
	w.sql(`INSERT INTO ledger_entries (plan_id, kind, amount_agorot, source, effective_date)
	       VALUES ($1, 'deposit', 12000, 'external', '2026-06-15')`, int64(over["id"].(float64)))
	s = w.summary(w.dad, over)
	if s.MonthlyCapRemainingAgorot == nil || *s.MonthlyCapRemainingAgorot != 0 ||
		s.TotalCapRemainingAgorot == nil || *s.TotalCapRemainingAgorot != 0 {
		t.Fatalf("over: %+v", s)
	}
}

func TestSummary_EarliestDepositDate(t *testing.T) {
	w := newReportsWorld(t)
	plan := w.plan(w.kid, nil, nil) // opened 2026-06-15
	if got := w.summary(w.dad, plan).EarliestDepositDate; got != "2026-06-15" {
		t.Fatalf("before the first month closes: %s", got)
	}
	w.interestEntry(plan, 0, "2026-06-01", "2026-07-01")
	setToday(t, w.api, 2026, time.July, 10)
	w.dad = w.api.LoginAs("dad", parentPassword)
	if got := w.summary(w.dad, plan).EarliestDepositDate; got != "2026-07-01" {
		t.Fatalf("after the first month closes: %s", got)
	}
}

func TestSummary_GoalFields(t *testing.T) {
	w := newReportsWorld(t)
	goalType := map[string]any{"is_goal": true, "monthly_cap_agorot": nil, "total_cap_agorot": nil}
	below := w.plan(w.kid, goalType, map[string]any{"goal_name": "Bike", "goal_amount_agorot": 9000})
	atTarget := w.plan(w.kid, goalType, map[string]any{"goal_name": "Bike", "goal_amount_agorot": 5000})
	plain := w.plan(w.kid, nil, nil)
	for _, p := range []map[string]any{below, atTarget, plain} {
		w.deposit(p, 5000, "pocket_money", nil)
	}

	s := w.summary(w.dad, below)
	if s.GoalRemaining == nil || *s.GoalRemaining != 4000 || s.GoalReached == nil || *s.GoalReached {
		t.Fatalf("below target: %+v", s)
	}
	s = w.summary(w.dad, atTarget)
	if s.GoalRemaining == nil || *s.GoalRemaining != 0 || s.GoalReached == nil || !*s.GoalReached {
		t.Fatalf("at target: %+v", s)
	}
	s = w.summary(w.dad, plain)
	if s.GoalRemaining != nil || s.GoalReached != nil {
		t.Fatalf("non-goal plan: %+v", s)
	}
}

func TestSummary_KidCannotReadAnotherKidsPlan(t *testing.T) {
	w := newReportsWorld(t)
	w.api.SeedKid("lev", kidPassword)
	plan := w.plan(w.kid, nil, nil)
	lev := w.api.LoginAs("lev", kidPassword)
	if own := w.api.LoginAs("noa", kidPassword).Do("GET", planPath(plan)+"/summary", nil); own.Status != http.StatusOK {
		t.Fatalf("owner: %d %s", own.Status, own.Body)
	}
	if res := lev.Do("GET", planPath(plan)+"/summary", nil); res.Status != http.StatusNotFound || res.ErrorCode() != "not_found" {
		t.Fatalf("%d %s", res.Status, res.Body)
	}
}

func TestKidHome_ParentSeesKidsHome(t *testing.T) {
	w := newReportsWorld(t)
	plan := w.plan(w.kid, nil, nil)
	w.deposit(plan, 5000, "pocket_money", nil)
	w.interestEntry(plan, 100, "2026-05-01", "2026-06-01")

	var own, seen homeResponse
	get(t, w.api.LoginAs("noa", kidPassword), "/api/v1/home", &own)
	get(t, w.dad, fmt.Sprintf("/api/v1/kids/%d/home", w.kid.UserID), &seen)
	if len(own.Plans) != 1 || own.TotalSaved != 5100 || !reflect.DeepEqual(own, seen) {
		t.Fatalf("own %+v, parent's view %+v", own, seen)
	}
}

func TestKidHome_UnknownOrParentIDIsNotFound(t *testing.T) {
	w := newReportsWorld(t)
	if res := w.dad.Do("GET", fmt.Sprintf("/api/v1/kids/%d/home", w.kid.UserID), nil); res.Status != http.StatusOK {
		t.Fatalf("real kid: %d %s", res.Status, res.Body)
	}
	for _, id := range []string{"99999", fmt.Sprint(w.dad.UserID), "abc"} {
		if res := w.dad.Do("GET", "/api/v1/kids/"+id+"/home", nil); res.Status != http.StatusNotFound || res.ErrorCode() != "not_found" {
			t.Fatalf("id %s: %d %s", id, res.Status, res.Body)
		}
	}
}

func TestKidHome_KidIsForbidden(t *testing.T) {
	w := newReportsWorld(t)
	kid := w.api.LoginAs("noa", kidPassword)
	res := kid.Do("GET", fmt.Sprintf("/api/v1/kids/%d/home", w.kid.UserID), nil)
	if res.Status != http.StatusForbidden || res.ErrorCode() != "forbidden" {
		t.Fatalf("%d %s", res.Status, res.Body)
	}
}

func TestSummary_ReportsEffectiveStatusWithoutWriting(t *testing.T) {
	w := newReportsWorld(t)
	plan := w.plan(w.kid, nil, nil) // matures 2027-06-15
	w.sql(`UPDATE plans SET matures_on = '2026-06-10' WHERE id = $1`, int64(plan["id"].(float64)))
	s := w.summary(w.dad, plan)
	if s.Status != "matured" || s.CurrentRateBP != 0 {
		t.Fatalf("summary: %+v", s)
	}
	var stored string
	if err := w.api.DB.QueryRow(`SELECT status FROM plans WHERE id = $1`, int64(plan["id"].(float64))).Scan(&stored); err != nil || stored != "active" {
		t.Fatalf("stored status %q (%v): a read must not write", stored, err)
	}
}

func TestKidHome_DeactivatedKidWithPlanIsVisibleToParent(t *testing.T) {
	w := newReportsWorld(t)
	plan := w.plan(w.kid, nil, nil)
	w.deposit(plan, 5000, "pocket_money", nil)
	w.sql(`UPDATE users SET active = false WHERE id = $1`, w.kid.UserID)
	var home homeResponse
	get(t, w.dad, fmt.Sprintf("/api/v1/kids/%d/home", w.kid.UserID), &home)
	if home.TotalSaved != 5000 || len(home.Plans) != 1 {
		t.Fatalf("home: %+v", home)
	}
}

func TestSummary_TodayIsTheJerusalemDate(t *testing.T) {
	w := newReportsWorld(t)
	plan := w.plan(w.kid, nil, nil)
	w.api.Clock.Set(time.Date(2026, time.June, 15, 22, 30, 0, 0, time.UTC)) // already 16 June 01:30 in Jerusalem
	w.dad = w.api.LoginAs("dad", parentPassword)
	if got := w.summary(w.dad, plan).Today; got != "2026-06-16" {
		t.Fatalf("today %s", got)
	}
}

func TestHome_Emblem(t *testing.T) {
	w := newReportsWorld(t)
	goal := w.plan(w.kid, map[string]any{"is_goal": true}, map[string]any{
		"goal_amount_agorot": 50000, "emblem": "rocket"})
	w.plan(w.kid, nil, nil)
	kid := w.api.LoginAs("noa", kidPassword)
	var home struct {
		Plans []struct {
			PlanID int64   `json:"plan_id"`
			Emblem *string `json:"emblem"`
		} `json:"plans"`
	}
	get(t, kid, "/api/v1/home", &home)
	parentView := struct {
		Plans []struct {
			PlanID int64   `json:"plan_id"`
			Emblem *string `json:"emblem"`
		} `json:"plans"`
	}{}
	get(t, w.dad, fmt.Sprintf("/api/v1/kids/%d/home", w.kid.UserID), &parentView)
	for _, view := range []struct {
		name  string
		plans []struct {
			PlanID int64   `json:"plan_id"`
			Emblem *string `json:"emblem"`
		}
	}{{"kid", home.Plans}, {"parent", parentView.Plans}} {
		if len(view.plans) != 2 {
			t.Fatalf("%s view has %d plans, want 2", view.name, len(view.plans))
		}
		for _, p := range view.plans {
			switch {
			case p.PlanID == int64(goal["id"].(float64)) && (p.Emblem == nil || *p.Emblem != "rocket"):
				t.Fatalf("%s view: goal plan emblem = %v, want rocket", view.name, p.Emblem)
			case p.PlanID != int64(goal["id"].(float64)) && p.Emblem != nil:
				t.Fatalf("%s view: automatic plan emblem = %v, want null", view.name, *p.Emblem)
			}
		}
	}
}
