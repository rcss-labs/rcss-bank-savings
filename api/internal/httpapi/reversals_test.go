package httpapi_test

import (
	"context"
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/httpapi"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/service"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/testutil"
)

// entryID returns the id of the plan's newest entry of the given kind.
func (w takeOutWorld) entryID(plan map[string]any, kind string) int64 {
	w.api.T.Helper()
	var id int64
	err := w.api.DB.QueryRow(`SELECT id FROM ledger_entries WHERE plan_id = $1 AND kind = $2 ORDER BY id DESC LIMIT 1`,
		planID(plan), kind).Scan(&id)
	if err != nil {
		w.api.T.Fatal(err)
	}
	return id
}

func (w takeOutWorld) reverse(id int64, query string) *testutil.Response {
	return w.dad.Do("POST", fmt.Sprintf("/api/v1/entries/%d/reversal%s", id, query), map[string]any{"note": "oops"})
}

// state returns the plan's balance and profit derived from its ledger.
func (w takeOutWorld) state(plan map[string]any) (balance, profit int64) {
	w.api.T.Helper()
	p, err := w.api.Store.PlanByID(context.Background(), planID(plan))
	if err != nil {
		w.api.T.Fatal(err)
	}
	s, err := w.api.Ledger.State(context.Background(), w.api.DB, p)
	if err != nil {
		w.api.T.Fatal(err)
	}
	return int64(s.Balance), int64(s.Profit)
}

func (w takeOutWorld) mustReverse(id int64) []map[string]any {
	w.api.T.Helper()
	res := w.reverse(id, "")
	if res.Status != http.StatusCreated {
		w.api.T.Fatalf("reverse: status %d body %s", res.Status, res.Body)
	}
	var out []map[string]any
	res.JSON(&out)
	return out
}

func (w takeOutWorld) expectReverseError(id int64, status int, code string) {
	w.api.T.Helper()
	res := w.reverse(id, "")
	if res.Status != status || res.ErrorCode() != code {
		w.api.T.Fatalf("status %d body %s, want %d %s", res.Status, res.Body, status, code)
	}
}

func TestReverse_Deposit_RestoresBalanceAndCapRoom(t *testing.T) {
	w := newTakeOutWorld(t, nil)
	// A fresh capped plan, so the seeded 80000 deposit does not use up the caps.
	w.plan = openTakeOutPlan(t, w.dad, w.kid, map[string]any{"monthly_cap_agorot": 10000, "total_cap_agorot": 25000})
	dep := w.dad.Do("POST", planPath(w.plan)+"/deposits", map[string]any{"amount_agorot": 10000, "source": "external"})
	if dep.Status != http.StatusCreated {
		t.Fatalf("deposit: %d %s", dep.Status, dep.Body)
	}
	var d struct {
		Entry map[string]any `json:"entry"`
	}
	dep.JSON(&d)
	again := w.dad.Do("POST", planPath(w.plan)+"/deposits", map[string]any{"amount_agorot": 1, "source": "external"})
	if again.ErrorCode() != httpapi.CodeCapExceeded {
		t.Fatalf("cap should be full: %d %s", again.Status, again.Body)
	}
	before, _ := w.state(w.plan)
	out := w.mustReverse(int64(d.Entry["id"].(float64)))
	if len(out) != 1 || out[0]["kind"] != "reversal" || out[0]["amount_agorot"] != float64(-10000) ||
		out[0]["reverses_entry_id"] != d.Entry["id"] || out[0]["effective_date"] != "2026-06-15" {
		t.Fatalf("reversal %v", out)
	}
	if after, _ := w.state(w.plan); after != before-10000 {
		t.Fatalf("balance %d, want %d", after, before-10000)
	}
	res := w.dad.Do("POST", planPath(w.plan)+"/deposits", map[string]any{"amount_agorot": 10000, "source": "external"})
	if res.Status != http.StatusCreated {
		t.Fatalf("cap room not restored: %d %s", res.Status, res.Body)
	}
	if _, audits := w.counts(w.plan); audits < 1 {
		t.Fatalf("no audit row")
	}
	var n int
	if err := w.api.DB.QueryRow(`SELECT count(*) FROM audit_log WHERE action = 'ledger.reverse'`).Scan(&n); err != nil || n != 1 {
		t.Fatalf("reverse audit rows %d err %v", n, err)
	}
}

func TestReverse_Deposit_WouldGoNegativeRefused(t *testing.T) {
	w := newTakeOutWorld(t, map[string]any{"withdrawal_rule": "free", "tax_rate_bp": 0})
	dep := w.dad.Do("POST", planPath(w.plan)+"/deposits", map[string]any{"amount_agorot": 10000, "source": "external"})
	var d struct {
		Entry map[string]any `json:"entry"`
	}
	dep.JSON(&d)
	w.mustTakeOut(w.plan, "withdrawals", map[string]any{"amount_agorot": 110000})
	before, _ := w.counts(w.plan)
	w.expectReverseError(int64(d.Entry["id"].(float64)), http.StatusConflict, httpapi.CodeNegativeBalance)
	if after, _ := w.counts(w.plan); after != before {
		t.Fatalf("entries %d -> %d", before, after)
	}
}

func TestReverse_Withdrawal_AlsoReversesPenaltyAndTax(t *testing.T) {
	w := newTakeOutWorld(t, nil)
	balance0, profit0 := w.state(w.plan)
	out := w.mustTakeOut(w.plan, "withdrawals", map[string]any{"amount_agorot": 50000})
	if out.Penalty == 0 || out.Tax == 0 {
		t.Fatalf("setup needs penalty and tax: %+v", out)
	}
	rev := w.mustReverse(w.entryID(w.plan, "withdrawal"))
	if len(rev) != 3 {
		t.Fatalf("reversal entries %v", rev)
	}
	var sum int64
	groups := map[any]bool{}
	for _, e := range rev {
		sum += int64(e["amount_agorot"].(float64))
		groups[e["group_id"]] = true
	}
	if sum != 50000 || len(groups) != 1 || groups[nil] {
		t.Fatalf("sum %d groups %v", sum, groups)
	}
	if b, p := w.state(w.plan); b != balance0 || p != profit0 {
		t.Fatalf("balance %d profit %d, want %d %d", b, p, balance0, profit0)
	}
}

func TestReverse_Payout_ReopensPlanAsMatured(t *testing.T) {
	w := newTakeOutWorld(t, nil)
	w.setStatus(w.plan, "matured")
	w.mustTakeOut(w.plan, "payouts", map[string]any{"amount_agorot": 100000})
	if w.status(w.plan) != "closed" {
		t.Fatalf("setup: plan not closed")
	}
	w.mustReverse(w.entryID(w.plan, "payout"))
	if w.status(w.plan) != "matured" {
		t.Fatalf("status %s, want matured", w.status(w.plan))
	}
	if b, _ := w.state(w.plan); b != 100000 {
		t.Fatalf("balance %d", b)
	}
}

func TestReverse_Rollover_ReversesTargetDeposit(t *testing.T) {
	r := newRolloverWorld(t, nil)
	r.mustTakeOut(r.plan, "rollovers", r.body(100000, true))
	rev := r.mustReverse(r.entryID(r.plan, "payout"))
	if len(rev) != 3 {
		t.Fatalf("reversal entries %v", rev)
	}
	if b, _ := r.state(r.target); b != 0 {
		t.Fatalf("target balance %d", b)
	}
	if b, _ := r.state(r.plan); b != 100000 {
		t.Fatalf("source balance %d", b)
	}
	if r.status(r.plan) != "matured" || r.status(r.target) != "active" {
		t.Fatalf("statuses %s %s", r.status(r.plan), r.status(r.target))
	}
	var targetRows int
	if err := r.api.DB.QueryRow(`SELECT count(*) FROM ledger_entries WHERE plan_id = $1 AND kind = 'reversal'`, planID(r.target)).Scan(&targetRows); err != nil || targetRows != 1 {
		t.Fatalf("target reversal rows %d err %v", targetRows, err)
	}
}

func TestReverse_Rollover_TargetWouldGoNegativeRefused(t *testing.T) {
	r := newRolloverWorld(t, map[string]any{"withdrawal_rule": "free", "tax_rate_bp": 0})
	r.mustTakeOut(r.plan, "rollovers", r.body(100000, true))
	r.mustTakeOut(r.target, "withdrawals", map[string]any{"amount_agorot": 50000})
	before, _ := r.counts(r.plan)
	targetBefore, _ := r.counts(r.target)
	r.expectReverseError(r.entryID(r.plan, "payout"), http.StatusConflict, httpapi.CodeNegativeBalance)
	after, _ := r.counts(r.plan)
	targetAfter, _ := r.counts(r.target)
	if after != before || targetAfter != targetBefore || r.status(r.plan) != "closed" {
		t.Fatalf("entries %d -> %d, target %d -> %d, status %s", before, after, targetBefore, targetAfter, r.status(r.plan))
	}
}

func TestReverse_RolloverDepositDirectlyRefused(t *testing.T) {
	r := newRolloverWorld(t, nil)
	r.mustTakeOut(r.plan, "rollovers", r.body(100000, true))
	r.expectReverseError(r.entryID(r.target, "deposit"), http.StatusConflict, httpapi.CodeNotReversible)
}

func TestReverse_InterestRefused(t *testing.T) {
	w := newTakeOutWorld(t, nil)
	w.expectReverseError(w.entryID(w.plan, "interest"), http.StatusConflict, httpapi.CodeNotReversible)
}

func TestReverse_ReversalRefused(t *testing.T) {
	w := newTakeOutWorld(t, nil)
	w.mustTakeOut(w.plan, "withdrawals", map[string]any{"amount_agorot": 50000})
	w.mustReverse(w.entryID(w.plan, "withdrawal"))
	w.expectReverseError(w.entryID(w.plan, "reversal"), http.StatusConflict, httpapi.CodeNotReversible)
}

func TestReverse_TwiceRefused(t *testing.T) {
	w := newTakeOutWorld(t, nil)
	w.mustTakeOut(w.plan, "withdrawals", map[string]any{"amount_agorot": 50000})
	id := w.entryID(w.plan, "withdrawal")
	w.mustReverse(id)
	w.expectReverseError(id, http.StatusConflict, httpapi.CodeAlreadyReversed)
}

func TestReverse_UnknownEntry_NotFound_KidForbidden(t *testing.T) {
	w := newTakeOutWorld(t, nil)
	w.expectReverseError(999999, http.StatusNotFound, httpapi.CodeNotFound)
	w.mustTakeOut(w.plan, "withdrawals", map[string]any{"amount_agorot": 50000})
	res := w.kid.Do("POST", fmt.Sprintf("/api/v1/entries/%d/reversal", w.entryID(w.plan, "withdrawal")), map[string]any{})
	if res.Status != http.StatusForbidden {
		t.Fatalf("kid status %d", res.Status)
	}
}

func TestReverse_DryRunWritesNothing(t *testing.T) {
	w := newTakeOutWorld(t, nil)
	w.mustTakeOut(w.plan, "withdrawals", map[string]any{"amount_agorot": 50000})
	entries, audits := w.counts(w.plan)
	res := w.reverse(w.entryID(w.plan, "withdrawal"), "?dry_run=true")
	var out []map[string]any
	res.JSON(&out)
	if res.Status != http.StatusOK || len(out) != 3 || out[0]["id"] != float64(0) {
		t.Fatalf("status %d body %s", res.Status, res.Body)
	}
	if e, a := w.counts(w.plan); e != entries || a != audits {
		t.Fatalf("entries %d->%d audits %d->%d", entries, e, audits, a)
	}
}

func TestReverse_EffectiveDateMovesToOpenMonth(t *testing.T) {
	w := newTakeOutWorld(t, nil)
	dep := w.dad.Do("POST", planPath(w.plan)+"/deposits", map[string]any{"amount_agorot": 5000, "source": "external"})
	var d struct {
		Entry map[string]any `json:"entry"`
	}
	dep.JSON(&d)
	// June has since had its interest credited, so the open month is July.
	if _, err := w.api.DB.Exec(`INSERT INTO ledger_entries (plan_id, kind, amount_agorot, interest_month, effective_date)
		VALUES ($1, 'interest', 123, '2026-06-01', '2026-07-01')`, planID(w.plan)); err != nil {
		t.Fatal(err)
	}
	setToday(t, w.api, 2026, 7, 10)
	w.dad = w.api.LoginAs("dad", parentPassword)
	rev := w.mustReverse(int64(d.Entry["id"].(float64)))
	if rev[0]["effective_date"] != "2026-07-01" {
		t.Fatalf("reversal dated %v", rev[0]["effective_date"])
	}
	var amount int64
	var eff string
	err := w.api.DB.QueryRow(`SELECT amount_agorot, effective_date::text FROM ledger_entries WHERE plan_id = $1 AND kind = 'interest' AND interest_month = '2026-06-01'`,
		planID(w.plan)).Scan(&amount, &eff)
	if err != nil || amount != 123 || eff != "2026-07-01" {
		t.Fatalf("interest row changed: %d %s %v", amount, eff, err)
	}
}

func TestReverse_WithdrawalOnClosedPlan_ReopensAsMatured(t *testing.T) {
	w := newTakeOutWorld(t, nil)
	w.mustTakeOut(w.plan, "withdrawals", map[string]any{"amount_agorot": 30000})
	w.setStatus(w.plan, "matured")
	w.mustTakeOut(w.plan, "payouts", map[string]any{"amount_agorot": 70000})
	if w.status(w.plan) != "closed" {
		t.Fatalf("setup: plan not closed")
	}
	w.mustReverse(w.entryID(w.plan, "withdrawal"))
	if b, _ := w.state(w.plan); b != 30000 || w.status(w.plan) != "matured" {
		t.Fatalf("balance %d status %s", b, w.status(w.plan))
	}
	out := w.mustTakeOut(w.plan, "payouts", map[string]any{"amount_agorot": 30000})
	if out.BalanceAfter != 0 || out.PlanStatusAfter != "closed" {
		t.Fatalf("payout %+v", out)
	}
}

func TestReverse_PartialPayout_StaysMatured(t *testing.T) {
	w := newTakeOutWorld(t, nil)
	w.setStatus(w.plan, "matured")
	w.mustTakeOut(w.plan, "payouts", map[string]any{"amount_agorot": 40000})
	w.mustReverse(w.entryID(w.plan, "payout"))
	if w.status(w.plan) != "matured" {
		t.Fatalf("status %s", w.status(w.plan))
	}
}

func TestReverse_PenaltyAndTaxDirectlyRefused(t *testing.T) {
	w := newTakeOutWorld(t, nil)
	w.mustTakeOut(w.plan, "withdrawals", map[string]any{"amount_agorot": 50000})
	w.expectReverseError(w.entryID(w.plan, "penalty"), http.StatusConflict, httpapi.CodeNotReversible)
	w.expectReverseError(w.entryID(w.plan, "tax"), http.StatusConflict, httpapi.CodeNotReversible)
}

func TestReverse_AlreadyReversedRolloverDeposit_ReportsAlreadyReversed(t *testing.T) {
	r := newRolloverWorld(t, nil)
	r.mustTakeOut(r.plan, "rollovers", r.body(100000, true))
	r.mustReverse(r.entryID(r.plan, "payout"))
	r.expectReverseError(r.entryID(r.target, "deposit"), http.StatusConflict, httpapi.CodeAlreadyReversed)
}

// matureViaJob matures the world's plan the way production does: the interest job runs after the
// plan's maturity date, which falls mid-month, so the plan's open month then starts in the future.
func (w *takeOutWorld) matureViaJob(maturesOn string, runYear int, runMonth time.Month, runDay int) {
	w.api.T.Helper()
	if _, err := w.api.DB.Exec(`UPDATE plans SET opened_on = '2026-04-01', bonus_until = '2026-04-01', matures_on = $2 WHERE id = $1`,
		planID(w.plan), maturesOn); err != nil {
		w.api.T.Fatal(err)
	}
	setToday(w.api.T, w.api, runYear, runMonth, runDay)
	loc, err := time.LoadLocation("Asia/Jerusalem")
	if err != nil {
		w.api.T.Fatal(err)
	}
	summary, err := service.NewInterestJob(w.api.Store, w.api.Clock, loc).Run(context.Background())
	if err != nil || len(summary.Errors) > 0 {
		w.api.T.Fatalf("interest job: %v %v", err, summary.Errors)
	}
	if w.status(w.plan) != "matured" {
		w.api.T.Fatalf("plan status %s after the job, want matured", w.status(w.plan))
	}
	w.dad = w.api.LoginAs("dad", parentPassword)
}

func TestReverse_PayoutOnJobMaturedPlan_CanPayOutAgain(t *testing.T) {
	w := newTakeOutWorld(t, nil)
	w.matureViaJob("2026-09-15", 2026, time.September, 16)
	balance, _ := w.state(w.plan)
	w.mustTakeOut(w.plan, "payouts", map[string]any{"amount_agorot": balance})
	w.mustReverse(w.entryID(w.plan, "payout"))

	var future int
	if err := w.api.DB.QueryRow(`SELECT count(*) FROM ledger_entries WHERE plan_id = $1 AND kind = 'reversal' AND effective_date <> '2026-09-16'`,
		planID(w.plan)).Scan(&future); err != nil || future != 0 {
		t.Fatalf("%d reversal rows not dated today (%v)", future, err)
	}
	if w.status(w.plan) != "matured" {
		t.Fatalf("status %s, want matured", w.status(w.plan))
	}
	balance, _ = w.state(w.plan)
	out := w.mustTakeOut(w.plan, "payouts", map[string]any{"amount_agorot": balance})
	if out.PlanStatusAfter != "closed" {
		t.Fatalf("second payout %+v", out)
	}
}

func TestReverse_OnlyDepositOfMaturedPlan_ClosesPlan(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	kid := api.SeedKid("noa", kidPassword)
	plan := openTakeOutPlan(t, dad, kid, map[string]any{"bonus_rate_bp": 0, "base_rate_bp": 0})
	w := takeOutWorld{api: api, dad: dad, kid: kid, plan: plan}
	res := dad.Do("POST", planPath(plan)+"/deposits", map[string]any{"amount_agorot": 5000, "source": "external"})
	if res.Status != http.StatusCreated {
		t.Fatalf("deposit: %d %s", res.Status, res.Body)
	}
	w.matureViaJob("2026-07-15", 2026, time.July, 16)
	w.mustReverse(w.entryID(plan, "deposit"))
	if b, _ := w.state(plan); b != 0 {
		t.Fatalf("balance %d", b)
	}
	if w.status(plan) != "closed" {
		t.Fatalf("status %s, want closed", w.status(plan))
	}
}
