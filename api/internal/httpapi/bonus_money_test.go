package httpapi_test

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/testutil"
)

// bonusMoneyWorld is a parent, kid noa, and one plan of a free (no penalty) plan type with the
// given overrides. The clock is 2026-06-15.
type bonusMoneyWorld struct {
	t    *testing.T
	api  *testutil.API
	dad  *testutil.Client
	kid  *testutil.Client
	plan map[string]any
}

func newBonusMoneyWorld(t *testing.T, typeOverrides map[string]any) bonusMoneyWorld {
	t.Helper()
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	kid := api.SeedKid("noa", kidPassword)
	w := bonusMoneyWorld{t: t, api: api, dad: dad, kid: kid}
	w.plan = w.openPlan(typeOverrides)
	return w
}

func (w bonusMoneyWorld) openPlan(typeOverrides map[string]any) map[string]any {
	w.t.Helper()
	body := matrixPlanType(fmt.Sprintf("type-%d", time.Now().UnixNano()))
	body["tax_rate_bp"] = 2500
	for k, v := range typeOverrides {
		body[k] = v
	}
	if body["withdrawal_rule"] != "penalty" {
		body["penalty_months"] = 0
	}
	pt := createPlanType(w.t, w.dad, body)
	return openPlan(w.t, w.dad, map[string]any{"kid_id": w.kid.UserID, "plan_type_id": pt["id"], "name": "Plan"})
}

func (w bonusMoneyWorld) post(plan map[string]any, route string, body map[string]any) *testutil.Response {
	return w.dad.Do("POST", planPath(plan)+"/"+route, body)
}

func (w bonusMoneyWorld) deposit(plan map[string]any, amount int, source string) {
	w.t.Helper()
	if res := w.post(plan, "deposits", map[string]any{"amount_agorot": amount, "source": source}); res.Status != http.StatusCreated {
		w.t.Fatalf("deposit %d: %d %s", amount, res.Status, res.Body)
	}
}

// bonus pays a manual bonus and returns the id of its ledger entry.
func (w bonusMoneyWorld) bonus(plan map[string]any, amount int) int64 {
	w.t.Helper()
	res := w.post(plan, "bonuses", map[string]any{"amount_agorot": amount, "note": "well done"})
	if res.Status != http.StatusCreated {
		w.t.Fatalf("bonus %d: %d %s", amount, res.Status, res.Body)
	}
	var out struct {
		Entry struct {
			ID int64 `json:"id"`
		} `json:"entry"`
	}
	res.JSON(&out)
	return out.Entry.ID
}

func (w bonusMoneyWorld) withdraw(plan map[string]any, amount int, dryRun bool) takeOutOut {
	w.t.Helper()
	route := "withdrawals"
	if dryRun {
		route += "?dry_run=true"
	}
	res := w.post(plan, route, map[string]any{"amount_agorot": amount})
	if res.Status != http.StatusCreated && res.Status != http.StatusOK {
		w.t.Fatalf("withdraw %d: %d %s", amount, res.Status, res.Body)
	}
	var out takeOutOut
	res.JSON(&out)
	return out
}

func (w bonusMoneyWorld) reverse(entryID int64) *testutil.Response {
	return w.dad.Do("POST", fmt.Sprintf("/api/v1/entries/%d/reversal", entryID), map[string]any{"note": "mistake"})
}

// interest seeds one credited interest entry; the interest job is not run here.
func (w bonusMoneyWorld) interest(plan map[string]any, amount int, month, effective string) {
	w.t.Helper()
	if _, err := w.api.DB.Exec(`INSERT INTO ledger_entries (plan_id, kind, amount_agorot, interest_month, effective_date)
		VALUES ($1, 'interest', $2, $3, $4)`, planID(plan), amount, month, effective); err != nil {
		w.t.Fatal(err)
	}
}

type bonusSummary struct {
	Balance         int64  `json:"balance_agorot"`
	Profit          int64  `json:"profit_agorot"`
	NetIfEndedToday int64  `json:"net_if_ended_today_agorot"`
	MonthlyCapLeft  *int64 `json:"monthly_cap_remaining_agorot"`
	TotalCapLeft    *int64 `json:"total_cap_remaining_agorot"`
}

func (w bonusMoneyWorld) summary(plan map[string]any) bonusSummary {
	w.t.Helper()
	var s bonusSummary
	get(w.t, w.dad, planPath(plan)+"/summary", &s)
	return s
}

func TestBonus_CountsAsProfitAndIsTaxedOnWithdrawal(t *testing.T) {
	w := newBonusMoneyWorld(t, map[string]any{"withdrawal_rule": "free"})
	w.deposit(w.plan, 80000, "external")
	w.bonus(w.plan, 20000)
	out := w.withdraw(w.plan, 50000, false)
	if out.ProfitPart != 10000 || out.Tax != 2500 || out.Cash != 47500 {
		t.Fatalf("withdrawal %+v, want profit part 10000, tax 2500, cash 47500", out)
	}
}

func TestBonus_DoesNotCountAgainstCaps(t *testing.T) {
	w := newBonusMoneyWorld(t, map[string]any{"monthly_cap_agorot": 10000, "total_cap_agorot": 50000})
	w.deposit(w.plan, 10000, "external")
	before := w.summary(w.plan)
	w.bonus(w.plan, 5000)
	after := w.summary(w.plan)
	if after.TotalCapLeft == nil || before.TotalCapLeft == nil || *after.TotalCapLeft != *before.TotalCapLeft || *after.TotalCapLeft != 40000 {
		t.Fatalf("total cap room %v -> %v, want unchanged 40000", before.TotalCapLeft, after.TotalCapLeft)
	}
	res := w.post(w.plan, "deposits", map[string]any{"amount_agorot": 1, "source": "external"})
	if res.Status != http.StatusConflict || res.ErrorCode() != "cap_exceeded" {
		t.Fatalf("deposit of 1 after the bonus: %d %s, want 409 cap_exceeded", res.Status, res.Body)
	}
}

func TestBonus_DoesNotCountTowardTheMinimumOrOverviewShortfall(t *testing.T) {
	w := newBonusMoneyWorld(t, nil)
	if _, err := w.api.DB.Exec(`UPDATE users SET pocket_money_agorot = 5000, min_saving_agorot = 2000 WHERE id = $1`, w.kid.UserID); err != nil {
		t.Fatal(err)
	}
	w.deposit(w.plan, 1000, "pocket_money")
	w.bonus(w.plan, 5000)
	var overview struct {
		Kids []struct {
			KidID                int64 `json:"kid_id"`
			PocketMoneyDeposited int64 `json:"pocket_money_deposited"`
			Shortfall            bool  `json:"shortfall"`
		} `json:"kids"`
	}
	get(t, w.dad, "/api/v1/overview", &overview)
	if len(overview.Kids) != 1 || overview.Kids[0].PocketMoneyDeposited != 1000 || !overview.Kids[0].Shortfall {
		t.Fatalf("overview %+v, want pocket money 1000 and a shortfall", overview.Kids)
	}
}

func TestBonus_EarnsInterestFromItsDate(t *testing.T) {
	w := newBonusMoneyWorld(t, nil)
	twin := w.openPlan(nil) // same terms, funded by a plain deposit on the same day
	w.bonus(w.plan, 10000)
	w.deposit(twin, 10000, "external")
	w.api.Clock.Set(time.Date(2026, 7, 2, 12, 0, 0, 0, w.api.Clock.Now().Location()))
	w.api.RunJob()
	interestOf := func(plan map[string]any) (total int64) {
		if err := w.api.DB.QueryRow(`SELECT coalesce(sum(amount_agorot), 0) FROM ledger_entries WHERE plan_id = $1 AND kind = 'interest'`,
			planID(plan)).Scan(&total); err != nil {
			t.Fatal(err)
		}
		return total
	}
	got, want := interestOf(w.plan), interestOf(twin)
	if got == 0 || got != want {
		t.Fatalf("interest on the bonus plan %d, on the same amount deposited %d; want equal and above zero", got, want)
	}
}

func TestBonus_KidSeesTheBonusLineInEntries(t *testing.T) {
	w := newBonusMoneyWorld(t, nil)
	w.bonus(w.plan, 700)
	var entries []struct {
		Kind   string `json:"kind"`
		Amount int64  `json:"amount_agorot"`
		Note   string `json:"note"`
	}
	get(t, w.kid, planPath(w.plan)+"/entries", &entries)
	if len(entries) != 1 || entries[0].Kind != "bonus" || entries[0].Amount != 700 || entries[0].Note != "well done" {
		t.Fatalf("kid entries %+v, want one bonus of 700", entries)
	}
}

func TestReverseBonus_RestoresBalanceAndProfit_AwardStaysEarned(t *testing.T) {
	w := newBonusMoneyWorld(t, nil)
	if _, err := w.api.DB.Exec(`UPDATE reward_settings SET monthly_bonus_limit_agorot = 5000 WHERE kid_id IS NULL`); err != nil {
		t.Fatal(err)
	}
	w.deposit(w.plan, 2000, "external")
	var awardID int64
	if err := w.api.DB.QueryRow(`INSERT INTO awards (kid_id, source_kind, achievement_id, title, recap_month, earned_on, bonus_agorot,
			status, waiting_reason, target_plan_id)
		VALUES ($1, 'achievement', (SELECT id FROM achievements ORDER BY id LIMIT 1), 'Saver', '2026-06-01', '2026-06-15',
			5000, 'waiting', 'monthly_limit', $2) RETURNING id`, w.kid.UserID, planID(w.plan)).Scan(&awardID); err != nil {
		t.Fatal(err)
	}
	if res := w.dad.Do("POST", fmt.Sprintf("/api/v1/rewards/awards/%d/approve", awardID), nil); res.Status != http.StatusOK {
		t.Fatalf("approve: %d %s", res.Status, res.Body)
	}
	var entryID int64
	if err := w.api.DB.QueryRow(`SELECT ledger_entry_id FROM awards WHERE id = $1`, awardID).Scan(&entryID); err != nil {
		t.Fatal(err)
	}
	today := calendar.Today(w.api.Clock, w.api.Clock.Now().Location())
	paid := func() int64 {
		n, err := store.BonusesPaidInMonth(t.Context(), w.api.DB, w.kid.UserID, today)
		if err != nil {
			t.Fatal(err)
		}
		return int64(n)
	}
	if s := w.summary(w.plan); s.Balance != 7000 || s.Profit != 5000 || paid() != 5000 {
		t.Fatalf("before reversal: %+v paid %d", s, paid())
	}

	if res := w.reverse(entryID); res.Status != http.StatusCreated {
		t.Fatalf("reverse: %d %s", res.Status, res.Body)
	}
	if s := w.summary(w.plan); s.Balance != 2000 || s.Profit != 0 {
		t.Fatalf("after reversal: %+v, want balance 2000 and profit 0", s)
	}
	if got := paid(); got != 0 {
		t.Fatalf("bonuses counted against the month's limit after reversal = %d, want 0", got)
	}
	var awards []struct {
		ID            int64  `json:"id"`
		Status        string `json:"status"`
		AchievementID *int64 `json:"achievement_id"`
		BonusReversed bool   `json:"bonus_reversed"`
	}
	get(t, w.dad, "/api/v1/rewards/awards?status=paid&kid_id="+fmt.Sprint(w.kid.UserID), &awards)
	if len(awards) != 1 || awards[0].ID != awardID || !awards[0].BonusReversed || awards[0].Status != "paid" || awards[0].AchievementID == nil {
		t.Fatalf("awards %+v, want the achievement award still paid and flagged bonus_reversed", awards)
	}
}

func TestReverseBonus_WouldGoNegativeRefused(t *testing.T) {
	w := newBonusMoneyWorld(t, map[string]any{"withdrawal_rule": "free", "tax_rate_bp": 0})
	entryID := w.bonus(w.plan, 1000)
	w.withdraw(w.plan, 1000, false)
	res := w.reverse(entryID)
	if res.Status != http.StatusConflict || res.ErrorCode() != "negative_balance" {
		t.Fatalf("reverse: %d %s, want 409 negative_balance", res.Status, res.Body)
	}
}

// lossWorld is the D2 state: deposits 5000, bonus 1000, 3000 withdrawn (profit part 500, tax 125),
// then the bonus reversed, leaving balance 2000 and profit -500.
func lossWorld(t *testing.T, rule string) bonusMoneyWorld {
	t.Helper()
	overrides := map[string]any{"withdrawal_rule": rule}
	if rule == "penalty" {
		overrides["penalty_months"] = 1
	}
	w := newBonusMoneyWorld(t, overrides)
	w.deposit(w.plan, 5000, "external")
	bonusEntry := w.bonus(w.plan, 1000)
	out := w.withdraw(w.plan, 3000, false)
	if out.ProfitPart != 500 || out.Tax != 125 {
		t.Fatalf("setup withdrawal %+v, want profit part 500 and tax 125", out)
	}
	if res := w.reverse(bonusEntry); res.Status != http.StatusCreated {
		t.Fatalf("reverse bonus: %d %s", res.Status, res.Body)
	}
	return w
}

func (w bonusMoneyWorld) liabilityNeverExceedsBalance() {
	w.t.Helper()
	var liability struct {
		Plans []struct {
			OwedNow                        int64 `json:"owed_now"`
			OwedNowAfterTax                int64 `json:"owed_now_after_tax"`
			AtMaturityNoDeposits           int64 `json:"at_maturity_no_deposits"`
			AtMaturityNoDepositsAfterTax   int64 `json:"at_maturity_no_deposits_after_tax"`
			AtMaturityWithDeposits         int64 `json:"at_maturity_with_deposits"`
			AtMaturityWithDepositsAfterTax int64 `json:"at_maturity_with_deposits_after_tax"`
		} `json:"plans"`
	}
	get(w.t, w.dad, "/api/v1/liability", &liability)
	if len(liability.Plans) != 1 {
		w.t.Fatalf("liability plans %+v", liability.Plans)
	}
	p := liability.Plans[0]
	if p.OwedNowAfterTax != p.OwedNow || p.AtMaturityNoDepositsAfterTax > p.AtMaturityNoDeposits ||
		p.AtMaturityWithDepositsAfterTax > p.AtMaturityWithDeposits {
		w.t.Fatalf("liability %+v: after-tax figures must equal the balance now and never exceed their gross figure", p)
	}
}

func TestReverseBonus_AfterPartialWithdrawal_LossIsCarriedForward(t *testing.T) {
	w := lossWorld(t, "free")
	if s := w.summary(w.plan); s.Balance != 2000 || s.Profit != -500 || s.NetIfEndedToday != 2000 {
		t.Fatalf("after reversal: %+v, want balance 2000, profit -500, net 2000", s)
	}
	w.liabilityNeverExceedsBalance()

	// With a negative profit a withdrawal has no profit part and no tax.
	out := w.withdraw(w.plan, 1000, false)
	if out.ProfitPart != 0 || out.Tax != 0 || out.Cash != 1000 {
		t.Fatalf("withdrawal at a loss %+v, want profit part 0, tax 0, cash 1000", out)
	}
	// 300 of interest only works the loss down to -200.
	w.interest(w.plan, 300, "2026-04-01", "2026-05-01")
	if s := w.summary(w.plan); s.Profit != -200 || s.NetIfEndedToday != s.Balance || s.Balance != 1300 {
		t.Fatalf("after 300 interest: %+v, want profit -200, balance 1300, net = balance", s)
	}
	if out := w.withdraw(w.plan, 1300, true); out.ProfitPart != 0 || out.Tax != 0 {
		t.Fatalf("dry-run withdrawal at -200: %+v, want profit part 0", out)
	}
	// 400 more takes the profit to +200, all of it in a full withdrawal.
	w.interest(w.plan, 400, "2026-05-01", "2026-06-01")
	if s := w.summary(w.plan); s.Profit != 200 || s.Balance != 1700 || s.NetIfEndedToday != 1700-50 {
		t.Fatalf("after 700 interest: %+v, want profit 200, balance 1700, net 1650", s)
	}
	if out := w.withdraw(w.plan, 1700, false); out.ProfitPart != 200 || out.Tax != 50 {
		t.Fatalf("full withdrawal %+v, want profit part 200 and tax 50", out)
	}
}

func TestSummary_NegativeProfitIsReportedAsIs(t *testing.T) {
	w := lossWorld(t, "free")
	s := w.summary(w.plan)
	if s.Profit != -500 || s.NetIfEndedToday != s.Balance || s.Balance != 2000 {
		t.Fatalf("summary %+v, want profit -500 reported as is and net_if_ended_today equal to the balance 2000", s)
	}
}

func TestReverseBonus_NoPenaltyWhileProfitIsNegative(t *testing.T) {
	w := lossWorld(t, "penalty")
	// Interest in the penalty window that still leaves the profit at -400.
	w.interest(w.plan, 100, "2026-05-01", "2026-06-01")
	if s := w.summary(w.plan); s.Profit != -400 || s.Balance != 2100 {
		t.Fatalf("summary %+v, want profit -400 and balance 2100", s)
	}
	out := w.withdraw(w.plan, 1000, false)
	if out.Penalty != 0 || out.Tax != 0 || out.ProfitPart != 0 || out.Cash != 1000 || out.BalanceAfter != 1100 {
		t.Fatalf("withdrawal %+v, want no penalty or tax, cash 1000, balance 1100", out)
	}
	var lowest int64
	if err := w.api.DB.QueryRow(`SELECT coalesce(min(running), 0) FROM (
		SELECT sum(amount_agorot) OVER (ORDER BY effective_date, id) AS running FROM ledger_entries WHERE plan_id = $1) r`,
		planID(w.plan)).Scan(&lowest); err != nil {
		t.Fatal(err)
	}
	if lowest < 0 {
		t.Fatalf("running balance dropped to %d", lowest)
	}
}
