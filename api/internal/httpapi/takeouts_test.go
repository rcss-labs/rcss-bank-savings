package httpapi_test

import (
	"encoding/json"
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/httpapi"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/testutil"
)

// takeOutWorld is a parent, a kid and a plan holding 80000 of deposits and 20000 of credited interest
// (two months of 10000), so its balance is 100000 and its profit 20000.
type takeOutWorld struct {
	api  *testutil.API
	dad  *testutil.Client
	kid  *testutil.Client
	plan map[string]any
}

type takeOutOut struct {
	Entries         []map[string]any `json:"entries"`
	ProfitPart      int64            `json:"profit_part_agorot"`
	Penalty         int64            `json:"penalty_agorot"`
	Tax             int64            `json:"tax_agorot"`
	Cash            int64            `json:"cash_agorot"`
	BalanceAfter    int64            `json:"balance_after_agorot"`
	PlanStatusAfter string           `json:"plan_status_after"`
	RolloverDeposit map[string]any   `json:"rollover_deposit"`
}

func planID(plan map[string]any) int64 { return int64(plan["id"].(float64)) }

func newTakeOutWorld(t *testing.T, typeOverrides map[string]any) takeOutWorld {
	t.Helper()
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	kid := api.SeedKid("noa", kidPassword)
	plan := openTakeOutPlan(t, dad, kid, typeOverrides)
	seedBalance(t, api, planID(plan))
	return takeOutWorld{api: api, dad: dad, kid: kid, plan: plan}
}

func openTakeOutPlan(t *testing.T, dad, kid *testutil.Client, typeOverrides map[string]any) map[string]any {
	t.Helper()
	body := validPlanType()
	body["monthly_cap_agorot"], body["total_cap_agorot"] = nil, nil
	body["withdrawal_rule"], body["penalty_months"], body["tax_rate_bp"] = "penalty", 1, 2500
	for k, v := range typeOverrides {
		body[k] = v
	}
	if body["withdrawal_rule"] != "penalty" {
		body["penalty_months"] = 0 // the plan type validator allows penalty months only on penalty plans
	}
	pt := createPlanType(t, dad, body)
	return openPlan(t, dad, map[string]any{"kid_id": kid.UserID, "plan_type_id": pt["id"], "name": "Bike"})
}

// seedBalance inserts the deposit and interest rows directly: the interest job does not exist yet.
func seedBalance(t *testing.T, api *testutil.API, id int64) {
	t.Helper()
	for _, q := range []string{
		`INSERT INTO ledger_entries (plan_id, kind, amount_agorot, source, effective_date) VALUES ($1, 'deposit', 80000, 'external', '2026-06-15')`,
		`INSERT INTO ledger_entries (plan_id, kind, amount_agorot, interest_month, effective_date) VALUES ($1, 'interest', 10000, '2026-04-01', '2026-05-01')`,
		`INSERT INTO ledger_entries (plan_id, kind, amount_agorot, interest_month, effective_date) VALUES ($1, 'interest', 10000, '2026-05-01', '2026-06-01')`,
	} {
		if _, err := api.DB.Exec(q, id); err != nil {
			t.Fatal(err)
		}
	}
}

func (w takeOutWorld) setStatus(plan map[string]any, status string) {
	w.api.T.Helper()
	if _, err := w.api.DB.Exec(`UPDATE plans SET status = $2 WHERE id = $1`, planID(plan), status); err != nil {
		w.api.T.Fatal(err)
	}
}

func (w takeOutWorld) status(plan map[string]any) (status string) {
	w.api.T.Helper()
	if err := w.api.DB.QueryRow(`SELECT status FROM plans WHERE id = $1`, planID(plan)).Scan(&status); err != nil {
		w.api.T.Fatal(err)
	}
	return
}

func (w takeOutWorld) counts(plan map[string]any) (entries, audits int) {
	w.api.T.Helper()
	if err := w.api.DB.QueryRow(`SELECT count(*) FROM ledger_entries WHERE plan_id = $1`, planID(plan)).Scan(&entries); err != nil {
		w.api.T.Fatal(err)
	}
	if err := w.api.DB.QueryRow(`SELECT count(*) FROM audit_log WHERE action LIKE 'ledger.%'`).Scan(&audits); err != nil {
		w.api.T.Fatal(err)
	}
	return
}

func (w takeOutWorld) post(plan map[string]any, route string, body map[string]any) *testutil.Response {
	return w.dad.Do("POST", planPath(plan)+"/"+route, body)
}

func (w takeOutWorld) mustTakeOut(plan map[string]any, route string, body map[string]any) takeOutOut {
	w.api.T.Helper()
	res := w.post(plan, route, body)
	if res.Status != http.StatusCreated {
		w.api.T.Fatalf("%s: status %d body %s", route, res.Status, res.Body)
	}
	var out takeOutOut
	res.JSON(&out)
	return out
}

func kinds(out takeOutOut) map[string]int64 {
	m := map[string]int64{}
	for _, e := range out.Entries {
		m[e["kind"].(string)] += int64(e["amount_agorot"].(float64))
	}
	return m
}

func sumEntries(out takeOutOut) (sum int64) {
	for _, e := range out.Entries {
		sum += int64(e["amount_agorot"].(float64))
	}
	return
}

func TestWithdraw_Free_TaxOnProfitOnly(t *testing.T) {
	w := newTakeOutWorld(t, map[string]any{"withdrawal_rule": "free"})
	out := w.mustTakeOut(w.plan, "withdrawals", map[string]any{"amount_agorot": 50000, "note": "toy"})
	if out.Cash != 47500 || out.Tax != 2500 || out.Penalty != 0 || out.ProfitPart != 10000 || out.BalanceAfter != 50000 {
		t.Fatalf("result %+v", out)
	}
	if sumEntries(out) != -50000 {
		t.Fatalf("entries sum %d, want -50000", sumEntries(out))
	}
	k := kinds(out)
	if k["withdrawal"] != -47500 || k["tax"] != -2500 || len(out.Entries) != 2 {
		t.Fatalf("entries %v", out.Entries)
	}
	if out.PlanStatusAfter != "active" || w.status(w.plan) != "active" {
		t.Fatalf("status after %s", out.PlanStatusAfter)
	}
	first := out.Entries[0]
	if first["group_id"] == nil || first["group_id"] != out.Entries[1]["group_id"] || first["note"] != "toy" {
		t.Fatalf("group/note: %v", out.Entries)
	}
	if e, a := w.counts(w.plan); e != 5 || a != 1 {
		t.Fatalf("entries=%d audits=%d", e, a)
	}
}

func TestWithdraw_Penalty_ThenTax(t *testing.T) {
	w := newTakeOutWorld(t, nil)
	out := w.mustTakeOut(w.plan, "withdrawals", map[string]any{"amount_agorot": 50000})
	if out.Penalty != 5000 || out.Tax != 1250 || out.Cash != 43750 || out.BalanceAfter != 50000 {
		t.Fatalf("result %+v", out)
	}
	k := kinds(out)
	if k["withdrawal"] != -43750 || k["penalty"] != -5000 || k["tax"] != -1250 || sumEntries(out) != -50000 {
		t.Fatalf("entries %v", out.Entries)
	}
	// The withdrawal carries the full profit part, so profit falls by exactly that once.
	plan, err := w.api.Store.PlanByID(t.Context(), planID(w.plan))
	if err != nil {
		t.Fatal(err)
	}
	state, err := w.api.Ledger.State(t.Context(), w.api.Store.DB(), plan)
	if err != nil {
		t.Fatal(err)
	}
	if state.Profit != 10000 || state.Balance != 50000 {
		t.Fatalf("state profit %d balance %d, want 10000 and 50000", state.Profit, state.Balance)
	}
}

func TestWithdraw_Penalty_Twice_NeverExceedsInterest(t *testing.T) {
	w := newTakeOutWorld(t, nil)
	first := w.mustTakeOut(w.plan, "withdrawals", map[string]any{"amount_agorot": 50000})
	second := w.mustTakeOut(w.plan, "withdrawals", map[string]any{"amount_agorot": 50000})
	if first.Penalty+second.Penalty != 10000 || second.BalanceAfter != 0 {
		t.Fatalf("penalties %d + %d, balance %d", first.Penalty, second.Penalty, second.BalanceAfter)
	}
	if w.status(w.plan) != "active" {
		t.Fatalf("withdrawals must never close a plan")
	}
}

func TestWithdraw_LockedPlanRefused(t *testing.T) {
	w := newTakeOutWorld(t, map[string]any{"withdrawal_rule": "locked"})
	res := w.post(w.plan, "withdrawals", map[string]any{"amount_agorot": 100})
	if res.Status != http.StatusConflict || res.ErrorCode() != httpapi.CodePlanLocked {
		t.Fatalf("status %d body %s", res.Status, res.Body)
	}
	if e, a := w.counts(w.plan); e != 3 || a != 0 {
		t.Fatalf("entries=%d audits=%d", e, a)
	}
}

func TestWithdraw_RejectsBadAmounts(t *testing.T) {
	w := newTakeOutWorld(t, nil)
	for name, amount := range map[string]any{
		"zero": 0, "negative": -5, "fractional": 12.5, "string": "100", "null": nil,
	} {
		t.Run(name, func(t *testing.T) {
			res := w.post(w.plan, "withdrawals", map[string]any{"amount_agorot": amount})
			if res.Status != http.StatusBadRequest || res.ErrorCode() != httpapi.CodeInvalidInput {
				t.Fatalf("status %d body %s", res.Status, res.Body)
			}
		})
	}
	if e, _ := w.counts(w.plan); e != 3 {
		t.Fatalf("entries = %d", e)
	}
}

func TestWithdraw_AmountAboveBalanceIsNegativeBalance(t *testing.T) {
	w := newTakeOutWorld(t, nil)
	res := w.post(w.plan, "withdrawals", map[string]any{"amount_agorot": 100001})
	if res.Status != http.StatusConflict || res.ErrorCode() != httpapi.CodeNegativeBalance {
		t.Fatalf("status %d body %s", res.Status, res.Body)
	}
	w.setStatus(w.plan, "matured")
	for _, route := range []string{"payouts", "rollovers"} {
		body := map[string]any{"amount_agorot": 100001}
		var target map[string]any
		if route == "rollovers" {
			target = openTakeOutPlan(t, w.dad, w.kid, map[string]any{"accepts_rollover": true})
			body["target_plan_id"], body["charge_tax"] = planID(target), true
		}
		entriesBefore, auditsBefore := w.counts(w.plan)
		res := w.post(w.plan, route, body)
		if res.Status != http.StatusConflict || res.ErrorCode() != httpapi.CodeNegativeBalance {
			t.Fatalf("%s: status %d body %s", route, res.Status, res.Body)
		}
		if entries, audits := w.counts(w.plan); entries != entriesBefore || audits != auditsBefore {
			t.Fatalf("%s wrote something: entries %d -> %d, audits %d -> %d", route, entriesBefore, entries, auditsBefore, audits)
		}
		if target != nil {
			if entries, _ := w.counts(target); entries != 0 {
				t.Fatalf("%s wrote %d entries to the target plan", route, entries)
			}
		}
		if status := w.status(w.plan); status != "matured" {
			t.Fatalf("%s changed the plan status to %s", route, status)
		}
	}
}

func TestWithdraw_ZeroTaxPlan_NoTaxEntry(t *testing.T) {
	w := newTakeOutWorld(t, map[string]any{"withdrawal_rule": "free", "tax_rate_bp": 0})
	out := w.mustTakeOut(w.plan, "withdrawals", map[string]any{"amount_agorot": 50000})
	if out.Tax != 0 || out.Cash != 50000 || len(out.Entries) != 1 || out.Entries[0]["kind"] != "withdrawal" {
		t.Fatalf("result %+v", out)
	}
}

func TestWithdraw_DryRunWritesNothing(t *testing.T) {
	w := newTakeOutWorld(t, nil)
	body := map[string]any{"amount_agorot": 50000}
	res := w.dad.Do("POST", planPath(w.plan)+"/withdrawals?dry_run=true", body)
	if res.Status != http.StatusOK {
		t.Fatalf("dry run status %d body %s", res.Status, res.Body)
	}
	if e, a := w.counts(w.plan); e != 3 || a != 0 {
		t.Fatalf("dry run wrote entries=%d audits=%d", e, a)
	}
	var dry takeOutOut
	res.JSON(&dry)
	real := w.mustTakeOut(w.plan, "withdrawals", body)
	if dry.Cash != real.Cash || dry.Penalty != real.Penalty || dry.Tax != real.Tax ||
		dry.BalanceAfter != real.BalanceAfter || len(dry.Entries) != len(real.Entries) {
		t.Fatalf("dry %+v, real %+v", dry, real)
	}
	// A dry run refuses what the real call would refuse.
	over := w.dad.Do("POST", planPath(w.plan)+"/withdrawals?dry_run=true", map[string]any{"amount_agorot": 999999})
	if over.ErrorCode() != httpapi.CodeNegativeBalance {
		t.Fatalf("dry run over balance: %d %s", over.Status, over.Body)
	}
}

func TestWithdraw_OnMaturedPlanRefused(t *testing.T) {
	w := newTakeOutWorld(t, nil)
	w.setStatus(w.plan, "matured")
	res := w.post(w.plan, "withdrawals", map[string]any{"amount_agorot": 100})
	if res.Status != http.StatusConflict || res.ErrorCode() != httpapi.CodePlanNotActive {
		t.Fatalf("status %d body %s", res.Status, res.Body)
	}
}

func TestPayOut_OnActivePlanRefused(t *testing.T) {
	w := newTakeOutWorld(t, nil)
	res := w.post(w.plan, "payouts", map[string]any{"amount_agorot": 100})
	if res.Status != http.StatusConflict || res.ErrorCode() != httpapi.CodePlanNotActive {
		t.Fatalf("status %d body %s", res.Status, res.Body)
	}
}

func TestPayOut_Full_ClosesPlan(t *testing.T) {
	w := newTakeOutWorld(t, nil)
	w.setStatus(w.plan, "matured")
	out := w.mustTakeOut(w.plan, "payouts", map[string]any{"amount_agorot": 100000})
	if out.Cash != 95000 || out.Tax != 5000 || out.Penalty != 0 || out.BalanceAfter != 0 || out.PlanStatusAfter != "closed" {
		t.Fatalf("result %+v", out)
	}
	k := kinds(out)
	if k["payout"] != -95000 || k["tax"] != -5000 || sumEntries(out) != -100000 {
		t.Fatalf("entries %v", out.Entries)
	}
	if w.status(w.plan) != "closed" {
		t.Fatalf("plan status %s", w.status(w.plan))
	}
}

func TestPayOut_Partial_KeepsMatured(t *testing.T) {
	w := newTakeOutWorld(t, nil)
	w.setStatus(w.plan, "matured")
	out := w.mustTakeOut(w.plan, "payouts", map[string]any{"amount_agorot": 40000})
	if out.BalanceAfter != 60000 || out.PlanStatusAfter != "matured" || w.status(w.plan) != "matured" {
		t.Fatalf("result %+v", out)
	}
}

type rolloverWorld struct {
	takeOutWorld
	target map[string]any
}

func newRolloverWorld(t *testing.T, targetOverrides map[string]any) rolloverWorld {
	t.Helper()
	w := newTakeOutWorld(t, nil)
	w.setStatus(w.plan, "matured")
	overrides := map[string]any{"accepts_rollover": true}
	for k, v := range targetOverrides {
		overrides[k] = v
	}
	target := openTakeOutPlan(t, w.dad, w.kid, overrides)
	return rolloverWorld{takeOutWorld: w, target: target}
}

func (r rolloverWorld) body(amount int64, chargeTax bool) map[string]any {
	return map[string]any{"target_plan_id": planID(r.target), "amount_agorot": amount, "charge_tax": chargeTax}
}

func (r rolloverWorld) targetProfit() int64 {
	r.api.T.Helper()
	res := r.dad.Do("GET", planPath(r.target)+"/entries", nil)
	var entries []map[string]any
	res.JSON(&entries)
	var profit int64
	for _, e := range entries {
		if k := e["kind"]; k == "interest" || k == "bonus" {
			profit += int64(e["amount_agorot"].(float64))
		}
	}
	return profit
}

func TestRollOver_TaxCharged(t *testing.T) {
	r := newRolloverWorld(t, nil)
	out := r.mustTakeOut(r.plan, "rollovers", r.body(100000, true))
	if out.Tax != 5000 || out.Cash != 95000 || out.PlanStatusAfter != "closed" || r.status(r.plan) != "closed" {
		t.Fatalf("result %+v", out)
	}
	dep := out.RolloverDeposit
	if dep == nil || dep["amount_agorot"] != float64(95000) || dep["source"] != "rollover" || dep["kind"] != "deposit" ||
		dep["plan_id"] != r.target["id"] {
		t.Fatalf("rollover deposit %v", dep)
	}
	var payout map[string]any
	for _, e := range out.Entries {
		if e["kind"] == "payout" {
			payout = e
		}
	}
	if payout == nil || payout["tax_waived"] != false || payout["amount_agorot"] != float64(-95000) || payout["group_id"] != dep["group_id"] {
		t.Fatalf("payout %v dep %v", payout, dep)
	}
	if sumEntries(out) != -100000 {
		t.Fatalf("source entries sum %d", sumEntries(out))
	}
	var balance int64
	if err := r.api.DB.QueryRow(`SELECT sum(amount_agorot) FROM ledger_entries WHERE plan_id = $1`, planID(r.target)).Scan(&balance); err != nil || balance != 95000 {
		t.Fatalf("target balance %d err %v", balance, err)
	}
}

func TestRollOver_TaxWaived(t *testing.T) {
	r := newRolloverWorld(t, nil)
	out := r.mustTakeOut(r.plan, "rollovers", r.body(100000, false))
	if out.Tax != 0 || out.RolloverDeposit["amount_agorot"] != float64(100000) {
		t.Fatalf("result %+v", out)
	}
	for _, e := range out.Entries {
		if e["kind"] == "tax" {
			t.Fatalf("waived rollover wrote a tax entry")
		}
		if e["kind"] == "payout" && e["tax_waived"] != true {
			t.Fatalf("payout not marked waived: %v", e)
		}
	}
	if r.targetProfit() != 0 {
		t.Fatalf("target profit must be 0")
	}
}

func TestRollOver_TargetCapRefusal_WritesNothing(t *testing.T) {
	r := newRolloverWorld(t, map[string]any{"monthly_cap_agorot": 50000})
	before, _ := r.counts(r.plan)
	res := r.post(r.plan, "rollovers", r.body(100000, true))
	if res.Status != http.StatusConflict || res.ErrorCode() != httpapi.CodeCapExceeded {
		t.Fatalf("status %d body %s", res.Status, res.Body)
	}
	after, audits := r.counts(r.plan)
	targetEntries, _ := r.counts(r.target)
	if after != before || audits != 0 || targetEntries != 0 || r.status(r.plan) != "matured" {
		t.Fatalf("source entries %d->%d, target entries %d, audits %d, status %s", before, after, targetEntries, audits, r.status(r.plan))
	}
}

func TestRollOver_TargetRefusals(t *testing.T) {
	r := newRolloverWorld(t, nil)
	other := r.api.SeedKid("eli", kidPassword)
	othersPlan := openTakeOutPlan(t, r.dad, other, map[string]any{"accepts_rollover": true})
	noRollover := openTakeOutPlan(t, r.dad, r.kid, nil)
	matured := openTakeOutPlan(t, r.dad, r.kid, map[string]any{"accepts_rollover": true})
	r.setStatus(matured, "matured")
	cases := []struct {
		name   string
		target int64
		status int
		code   string
	}{
		{"another kid", planID(othersPlan), http.StatusBadRequest, httpapi.CodeInvalidInput},
		{"same plan", planID(r.plan), http.StatusBadRequest, httpapi.CodeInvalidInput},
		{"missing", 999999, http.StatusBadRequest, httpapi.CodeInvalidInput},
		{"not accepting rollover", planID(noRollover), http.StatusConflict, httpapi.CodeSourceNotAccepted},
		{"target not active", planID(matured), http.StatusConflict, httpapi.CodePlanNotActive},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			res := r.post(r.plan, "rollovers", map[string]any{"target_plan_id": c.target, "amount_agorot": 1000, "charge_tax": true})
			if res.Status != c.status || res.ErrorCode() != c.code {
				t.Fatalf("status %d body %s", res.Status, res.Body)
			}
		})
	}
	if e, a := r.counts(r.plan); e != 3 || a != 0 {
		t.Fatalf("entries=%d audits=%d", e, a)
	}
}

func TestRollOver_RequiresChargeTaxChoice(t *testing.T) {
	r := newRolloverWorld(t, nil)
	res := r.post(r.plan, "rollovers", map[string]any{"target_plan_id": planID(r.target), "amount_agorot": 1000})
	if res.Status != http.StatusBadRequest || res.ErrorCode() != httpapi.CodeInvalidInput {
		t.Fatalf("status %d body %s", res.Status, res.Body)
	}
}

func TestTakeOuts_KidForbidden(t *testing.T) {
	w := newTakeOutWorld(t, nil)
	for _, route := range []string{"withdrawals", "payouts", "rollovers"} {
		res := w.kid.Do("POST", fmt.Sprintf("%s/%s", planPath(w.plan), route), map[string]any{"amount_agorot": 100})
		if res.Status != http.StatusForbidden {
			t.Errorf("%s: status %d body %s", route, res.Status, res.Body)
		}
	}
}

// newProfitOnlyWorld is a matured plan holding 10000 of interest and no deposits, taxed at 100%,
// so closing it leaves the kid no cash at all.
func newProfitOnlyWorld(t *testing.T) takeOutWorld {
	t.Helper()
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	kid := api.SeedKid("noa", kidPassword)
	plan := openTakeOutPlan(t, dad, kid, map[string]any{"tax_rate_bp": 10000, "accepts_rollover": true})
	if _, err := api.DB.Exec(`INSERT INTO ledger_entries (plan_id, kind, amount_agorot, interest_month, effective_date)
		VALUES ($1, 'interest', 10000, '2026-05-01', '2026-06-01')`, planID(plan)); err != nil {
		t.Fatal(err)
	}
	w := takeOutWorld{api: api, dad: dad, kid: kid, plan: plan}
	w.setStatus(plan, "matured")
	return w
}

func TestPayOut_ZeroCash_ClosesPlanAndClearsProfit(t *testing.T) {
	w := newProfitOnlyWorld(t)
	out := w.mustTakeOut(w.plan, "payouts", map[string]any{"amount_agorot": 10000})
	if out.Cash != 0 || out.Tax != 10000 || out.PlanStatusAfter != "closed" || w.status(w.plan) != "closed" {
		t.Fatalf("result %+v", out)
	}
	if b, p := w.state(w.plan); b != 0 || p != 0 {
		t.Fatalf("balance %d profit %d, want 0 and 0", b, p)
	}
}

func TestReverse_ZeroCashPayout_ReopensPlan(t *testing.T) {
	w := newProfitOnlyWorld(t)
	w.mustTakeOut(w.plan, "payouts", map[string]any{"amount_agorot": 10000})
	w.mustReverse(w.entryID(w.plan, "payout"))
	if b, p := w.state(w.plan); b != 10000 || p != 10000 || w.status(w.plan) != "matured" {
		t.Fatalf("balance %d profit %d status %s", b, p, w.status(w.plan))
	}
}

func TestRollover_NothingLeftCode(t *testing.T) {
	w := newProfitOnlyWorld(t)
	target := openTakeOutPlan(t, w.dad, w.kid, map[string]any{"accepts_rollover": true})
	res := w.post(w.plan, "rollovers", map[string]any{"target_plan_id": planID(target), "amount_agorot": 10000, "charge_tax": true})
	if res.Status != http.StatusConflict || res.ErrorCode() != httpapi.CodeNothingToRollOver {
		t.Fatalf("status %d body %s", res.Status, res.Body)
	}
	if e, _ := w.counts(w.plan); e != 1 {
		t.Fatalf("entries %d, want only the seeded interest", e)
	}
}

// maturityDayWorld is a free-withdrawal plan opened 2026-01-15 with a 3-month term and one deposit
// of 10000 that day. The clock stands at 00:05 on the maturity day (2026-04-15) and the interest job
// has never run, so the stored status is still active.
type maturityDayWorld struct {
	api  *testutil.API
	dad  *testutil.Client
	plan map[string]any
}

func newMaturityDayWorld(t *testing.T) maturityDayWorld {
	t.Helper()
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	kid := api.SeedKid("noa", kidPassword)
	body := validPlanType()
	body["monthly_cap_agorot"], body["total_cap_agorot"] = nil, nil
	body["withdrawal_rule"], body["penalty_months"], body["tax_rate_bp"] = "free", 0, 0
	pt := createPlanType(t, dad, body)
	plan := openPlan(t, dad, map[string]any{"kid_id": kid.UserID, "plan_type_id": pt["id"], "name": "Bike"})
	id := planID(plan)
	for _, q := range []string{
		`UPDATE plans SET opened_on = '2026-01-15', bonus_until = '2026-02-15', matures_on = '2026-04-15' WHERE id = $1`,
		`INSERT INTO ledger_entries (plan_id, kind, amount_agorot, source, effective_date) VALUES ($1, 'deposit', 10000, 'external', '2026-01-15')`,
	} {
		if _, err := api.DB.Exec(q, id); err != nil {
			t.Fatal(err)
		}
	}
	loc, err := time.LoadLocation("Asia/Jerusalem")
	if err != nil {
		t.Fatal(err)
	}
	api.Clock.Set(time.Date(2026, 4, 15, 0, 5, 0, 0, loc))
	return maturityDayWorld{api: api, dad: api.LoginAs("dad", parentPassword), plan: plan}
}

func (w maturityDayWorld) storedStatus() (status string) {
	w.api.T.Helper()
	if err := w.api.DB.QueryRow(`SELECT status FROM plans WHERE id = $1`, planID(w.plan)).Scan(&status); err != nil {
		w.api.T.Fatal(err)
	}
	return
}

func (w maturityDayWorld) rowCount() (n int) {
	w.api.T.Helper()
	if err := w.api.DB.QueryRow(`SELECT count(*) FROM ledger_entries`).Scan(&n); err != nil {
		w.api.T.Fatal(err)
	}
	return
}

func TestPayout_OnMaturityDayBeforeJob(t *testing.T) {
	w := newMaturityDayWorld(t)
	// Paying out the deposit alone leaves exactly the interest that settling credits.
	var preview takeOutOut
	res := w.dad.Do("POST", planPath(w.plan)+"/payouts?dry_run=true", map[string]any{"amount_agorot": 10000})
	if res.Status != http.StatusOK {
		t.Fatalf("preview: %d %s", res.Status, res.Body)
	}
	res.JSON(&preview)
	if preview.BalanceAfter <= 0 {
		t.Fatalf("balance after preview = %d, want the final interest left over", preview.BalanceAfter)
	}

	res = w.dad.Do("POST", planPath(w.plan)+"/payouts", map[string]any{"amount_agorot": 10000 + preview.BalanceAfter})
	if res.Status != http.StatusCreated {
		t.Fatalf("payout: %d %s", res.Status, res.Body)
	}
	var out takeOutOut
	res.JSON(&out)
	if out.BalanceAfter != 0 || out.PlanStatusAfter != "closed" || w.storedStatus() != "closed" {
		t.Fatalf("payout result %+v, stored status %q; want balance 0 and closed", out, w.storedStatus())
	}
}

func TestWithdrawal_RefusedOnMaturityDayBeforeJob(t *testing.T) {
	w := newMaturityDayWorld(t)
	res := w.dad.Do("POST", planPath(w.plan)+"/withdrawals", map[string]any{"amount_agorot": 100})
	if res.Status != http.StatusConflict || res.ErrorCode() != "plan_not_active" {
		t.Fatalf("withdrawal: %d %s", res.Status, res.Body)
	}
}

func TestPayout_DryRunOnMaturityDayWritesNothing(t *testing.T) {
	w := newMaturityDayWorld(t)
	rows := w.rowCount()
	res := w.dad.Do("POST", planPath(w.plan)+"/payouts?dry_run=true", map[string]any{"amount_agorot": 10000})
	if res.Status != http.StatusOK {
		t.Fatalf("dry run: %d %s", res.Status, res.Body)
	}
	var out takeOutOut
	res.JSON(&out)
	if out.BalanceAfter <= 0 {
		t.Errorf("balance after = %d, want the settled interest left over", out.BalanceAfter)
	}
	if got := w.rowCount(); got != rows {
		t.Errorf("ledger rows = %d, want %d unchanged", got, rows)
	}
	if got := w.storedStatus(); got != "active" {
		t.Errorf("stored status = %q, want active unchanged", got)
	}
}

// rolloverTaxWaived returns the payout entry's tax_waived flag and the audit detail's tax_waived flag
// of the rollover just made, plus how many tax entries it wrote.
func rolloverTaxWaived(t *testing.T, r rolloverWorld, chargeTax bool) (payoutFlag, auditFlag any, taxRows int) {
	t.Helper()
	return rolloverAmountTaxWaived(t, r, 100000, chargeTax)
}

func rolloverAmountTaxWaived(t *testing.T, r rolloverWorld, amount int64, chargeTax bool) (payoutFlag, auditFlag any, taxRows int) {
	t.Helper()
	out := r.mustTakeOut(r.plan, "rollovers", r.body(amount, chargeTax))
	for _, e := range out.Entries {
		switch e["kind"] {
		case "payout":
			payoutFlag = e["tax_waived"]
		case "tax":
			taxRows++
		}
	}
	var detail map[string]any
	var raw []byte
	if err := r.api.DB.QueryRow(`SELECT detail FROM audit_log WHERE action = 'ledger.rollover'`).Scan(&raw); err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(raw, &detail); err != nil {
		t.Fatal(err)
	}
	return payoutFlag, detail["tax_waived"], taxRows
}

func TestRollover_TaxWaivedTrueWhenTaxWouldApply(t *testing.T) {
	r := newRolloverWorld(t, nil) // 2500 bp, 20000 profit
	payout, audit, taxRows := rolloverTaxWaived(t, r, false)
	if payout != true || audit != true || taxRows != 0 {
		t.Fatalf("payout %v audit %v taxRows %d, want true true 0", payout, audit, taxRows)
	}
}

// 20% of the balance is profit and tax is 25% of it. Rolling over 4 has a profit share of 0.8, which
// rounds to 1, and 25% of 1 rounds to no tax, so there was nothing to waive.
func TestRollover_TaxWaivedFalseWhenPartialAmountTaxRoundsToZero(t *testing.T) {
	r := newRolloverWorld(t, nil)
	payout, audit, taxRows := rolloverAmountTaxWaived(t, r, 4, false)
	if payout != false || audit != false || taxRows != 0 {
		t.Fatalf("payout %v audit %v taxRows %d, want false false 0", payout, audit, taxRows)
	}
}

func TestRollover_TaxWaivedTrueForLargerPartialAmount(t *testing.T) {
	r := newRolloverWorld(t, nil)
	payout, audit, taxRows := rolloverAmountTaxWaived(t, r, 50000, false)
	if payout != true || audit != true || taxRows != 0 {
		t.Fatalf("payout %v audit %v taxRows %d, want true true 0", payout, audit, taxRows)
	}
	res := r.dad.Do("GET", planPath(r.plan)+"/entries", nil)
	var entries []map[string]any
	res.JSON(&entries)
	var flag any
	for _, e := range entries {
		if e["kind"] == "payout" {
			flag = e["tax_waived"]
		}
	}
	if flag != true {
		t.Fatalf("GET entries: payout tax_waived = %v, want true; body %s", flag, res.Body)
	}
}

func TestRollover_TaxWaivedFalseOnTaxFreePlan(t *testing.T) {
	r := newRolloverWorld(t, nil)
	if _, err := r.api.DB.Exec(`UPDATE plans SET tax_rate_bp = 0 WHERE id = $1`, planID(r.plan)); err != nil {
		t.Fatal(err)
	}
	payout, audit, _ := rolloverTaxWaived(t, r, false)
	if payout != false || audit != false {
		t.Fatalf("payout %v audit %v, want false false", payout, audit)
	}
}

func TestRollover_TaxWaivedFalseWhenNoProfit(t *testing.T) {
	r := newRolloverWorld(t, nil)
	// Deposits only: a fresh matured plan with no interest, so no profit.
	r.plan = openTakeOutPlan(t, r.dad, r.kid, nil)
	if _, err := r.api.DB.Exec(`INSERT INTO ledger_entries (plan_id, kind, amount_agorot, source, effective_date) VALUES ($1, 'deposit', 100000, 'external', '2026-06-15')`, planID(r.plan)); err != nil {
		t.Fatal(err)
	}
	r.setStatus(r.plan, "matured")
	payout, audit, _ := rolloverTaxWaived(t, r, false)
	if payout != false || audit != false {
		t.Fatalf("payout %v audit %v, want false false", payout, audit)
	}
}

func TestRollover_TaxWaivedFalseWhenCharged(t *testing.T) {
	r := newRolloverWorld(t, nil)
	payout, audit, taxRows := rolloverTaxWaived(t, r, true)
	if payout != false || audit != false || taxRows != 1 {
		t.Fatalf("payout %v audit %v taxRows %d, want false false 1", payout, audit, taxRows)
	}
}

// A deposit or reversal dry run on a day when the previous month is still unsettled settles it
// inside the transaction and must roll that back.
func TestDryRun_OnSettlingDayLeavesLedgerAndPlanUnchanged(t *testing.T) {
	setup := func(t *testing.T) takeOutWorld {
		w := newTakeOutWorld(t, map[string]any{"withdrawal_rule": "free", "tax_rate_bp": 0})
		if _, err := w.api.DB.Exec(`UPDATE plans SET opened_on = '2026-04-15', bonus_until = '2026-05-15', matures_on = '2027-04-15' WHERE id = $1`, planID(w.plan)); err != nil {
			t.Fatal(err)
		}
		return w
	}
	// toSettlingDay moves the clock to 1 July, when June has no interest entry yet.
	toSettlingDay := func(w *takeOutWorld) {
		setToday(t, w.api, 2026, 7, 1)
		w.dad = w.api.LoginAs("dad", parentPassword)
	}
	ledgerRows := func(w takeOutWorld) (n int) {
		if err := w.api.DB.QueryRow(`SELECT count(*) FROM ledger_entries`).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return
	}
	juneInterest := func(w takeOutWorld) (n int) {
		if err := w.api.DB.QueryRow(`SELECT count(*) FROM ledger_entries WHERE kind = 'interest' AND interest_month = '2026-06-01'`).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return
	}
	check := func(t *testing.T, w takeOutWorld, rows int, res *testutil.Response) {
		t.Helper()
		if res.Status != http.StatusOK {
			t.Fatalf("dry run: %d %s", res.Status, res.Body)
		}
		if got := ledgerRows(w); got != rows {
			t.Errorf("ledger rows = %d, want %d", got, rows)
		}
		if got := w.status(w.plan); got != "active" {
			t.Errorf("plan status = %q, want active", got)
		}
		if juneInterest(w) != 0 {
			t.Errorf("dry run left June interest behind")
		}
	}

	t.Run("deposit", func(t *testing.T) {
		w := setup(t)
		toSettlingDay(&w)
		rows := ledgerRows(w)
		check(t, w, rows, w.dad.Do("POST", planPath(w.plan)+"/deposits?dry_run=true", map[string]any{"amount_agorot": 100, "source": "external"}))
		// Control: the real call does settle June, so the dry run had something to roll back.
		if res := w.dad.Do("POST", planPath(w.plan)+"/deposits", map[string]any{"amount_agorot": 100, "source": "external"}); res.Status != http.StatusCreated {
			t.Fatalf("real deposit: %d %s", res.Status, res.Body)
		}
		if juneInterest(w) != 1 {
			t.Fatalf("control: June interest not settled by the real deposit")
		}
	})
	t.Run("reversal", func(t *testing.T) {
		w := setup(t)
		if res := w.dad.Do("POST", planPath(w.plan)+"/deposits", map[string]any{"amount_agorot": 100, "source": "external"}); res.Status != http.StatusCreated {
			t.Fatalf("deposit: %d %s", res.Status, res.Body)
		}
		toSettlingDay(&w)
		check(t, w, ledgerRows(w), w.reverse(w.entryID(w.plan, "deposit"), "?dry_run=true"))
	})
}
