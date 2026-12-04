package httpapi_test

import (
	"database/sql"
	"fmt"
	"net/http"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/httpapi"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/testutil"
)

// depositWorld is a parent, a kid and one open plan, opened on 2026-06-15.
type depositWorld struct {
	api  *testutil.API
	dad  *testutil.Client
	kid  *testutil.Client
	plan map[string]any
}

func newDepositWorld(t *testing.T, typeOverrides map[string]any) depositWorld {
	t.Helper()
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	kid := api.SeedKid("noa", kidPassword)
	body := validPlanType()
	body["monthly_cap_agorot"], body["total_cap_agorot"] = 10000, 25000
	body["accepts_rollover"] = false
	for k, v := range typeOverrides {
		body[k] = v
	}
	pt := createPlanType(t, dad, body)
	plan := openPlan(t, dad, map[string]any{"kid_id": kid.UserID, "plan_type_id": pt["id"], "name": "Bike"})
	return depositWorld{api: api, dad: dad, kid: kid, plan: plan}
}

func (w depositWorld) deposit(body map[string]any) *testutil.Response {
	return w.dad.Do("POST", planPath(w.plan)+"/deposits", body)
}

func (w depositWorld) entries(c *testutil.Client) []map[string]any {
	w.api.T.Helper()
	res := c.Do("GET", planPath(w.plan)+"/entries", nil)
	if res.Status != http.StatusOK {
		w.api.T.Fatalf("entries: %d %s", res.Status, res.Body)
	}
	var out []map[string]any
	res.JSON(&out)
	return out
}

func (w depositWorld) countEntriesAndAudits() (entries, audits int) {
	w.api.T.Helper()
	id := int64(w.plan["id"].(float64))
	if err := w.api.DB.QueryRow(`SELECT count(*) FROM ledger_entries WHERE plan_id = $1`, id).Scan(&entries); err != nil {
		w.api.T.Fatal(err)
	}
	if err := w.api.DB.QueryRow(`SELECT count(*) FROM audit_log WHERE action = 'deposit.create'`).Scan(&audits); err != nil {
		w.api.T.Fatal(err)
	}
	return
}

func TestDeposit_Happy_UpdatesBalanceAndCaps(t *testing.T) {
	w := newDepositWorld(t, nil)
	res := w.deposit(map[string]any{"amount_agorot": 4000, "source": "pocket_money", "note": "birthday"})
	if res.Status != http.StatusCreated {
		t.Fatalf("status %d body %s", res.Status, res.Body)
	}
	var out struct {
		Entry               map[string]any `json:"entry"`
		BalanceAfter        int64          `json:"balance_after_agorot"`
		MonthlyCapRemaining *int64         `json:"monthly_cap_remaining_agorot"`
		TotalCapRemaining   *int64         `json:"total_cap_remaining_agorot"`
	}
	res.JSON(&out)
	if out.BalanceAfter != 4000 || out.MonthlyCapRemaining == nil || *out.MonthlyCapRemaining != 6000 ||
		out.TotalCapRemaining == nil || *out.TotalCapRemaining != 21000 {
		t.Fatalf("unexpected result %+v", out)
	}
	if out.Entry["kind"] != "deposit" || out.Entry["effective_date"] != "2026-06-15" || out.Entry["note"] != "birthday" {
		t.Fatalf("entry = %v", out.Entry)
	}
	if e, a := w.countEntriesAndAudits(); e != 1 || a != 1 {
		t.Fatalf("entries=%d audits=%d, want 1 and 1", e, a)
	}
	if got := w.entries(w.dad); len(got) != 1 || got[0]["amount_agorot"] != float64(4000) {
		t.Fatalf("entries = %v", got)
	}
}

func TestDeposit_DryRunWritesNothing(t *testing.T) {
	w := newDepositWorld(t, nil)
	body := map[string]any{"amount_agorot": 4000, "source": "external"}
	res := w.dad.Do("POST", planPath(w.plan)+"/deposits?dry_run=true", body)
	if res.Status != http.StatusOK {
		t.Fatalf("dry run status %d body %s", res.Status, res.Body)
	}
	if e, a := w.countEntriesAndAudits(); e != 0 || a != 0 {
		t.Fatalf("dry run wrote entries=%d audits=%d", e, a)
	}
	dryOut := map[string]any{}
	res.JSON(&dryOut)
	realRes := w.deposit(body)
	realOut := map[string]any{}
	realRes.JSON(&realOut)
	for _, key := range []string{"balance_after_agorot", "monthly_cap_remaining_agorot", "total_cap_remaining_agorot"} {
		if dryOut[key] != realOut[key] {
			t.Errorf("%s: dry %v, real %v", key, dryOut[key], realOut[key])
		}
	}
	de, re := dryOut["entry"].(map[string]any), realOut["entry"].(map[string]any)
	for _, key := range []string{"kind", "amount_agorot", "source", "effective_date", "note"} {
		if de[key] != re[key] {
			t.Errorf("entry.%s: dry %v, real %v", key, de[key], re[key])
		}
	}
	// A dry run must still refuse what the real call would refuse.
	over := w.dad.Do("POST", planPath(w.plan)+"/deposits?dry_run=true", map[string]any{"amount_agorot": 99999, "source": "external"})
	if over.ErrorCode() != httpapi.CodeCapExceeded {
		t.Fatalf("dry run over cap: %d %s", over.Status, over.Body)
	}
}

func TestDeposit_RejectsInvalidAmounts(t *testing.T) {
	w := newDepositWorld(t, map[string]any{"monthly_cap_agorot": nil, "total_cap_agorot": nil})
	for name, amount := range map[string]any{
		"zero": 0, "negative": -100, "fractional": 12.5, "string": "100",
		"above max": 100_000_000_00 + 1, "null": nil,
	} {
		t.Run(name, func(t *testing.T) {
			res := w.deposit(map[string]any{"amount_agorot": amount, "source": "external"})
			if res.Status != http.StatusBadRequest || res.ErrorCode() != httpapi.CodeInvalidInput {
				t.Fatalf("status %d body %s", res.Status, res.Body)
			}
		})
	}
	if res := w.deposit(map[string]any{"source": "external"}); res.ErrorCode() != httpapi.CodeInvalidInput {
		t.Fatalf("missing amount: %d %s", res.Status, res.Body)
	}
	if e, _ := w.countEntriesAndAudits(); e != 0 {
		t.Fatalf("rejected deposits left %d entries", e)
	}
}

func TestDeposit_SourceNotAccepted(t *testing.T) {
	w := newDepositWorld(t, map[string]any{"accepts_external": false})
	for _, source := range []string{"external", "rollover", "bogus"} {
		res := w.deposit(map[string]any{"amount_agorot": 100, "source": source})
		want := httpapi.CodeSourceNotAccepted
		if source == "bogus" {
			want = httpapi.CodeInvalidInput
		}
		if res.ErrorCode() != want {
			t.Errorf("source %s: %d %s, want %s", source, res.Status, res.Body, want)
		}
	}
	if res := w.deposit(map[string]any{"amount_agorot": 100, "source": "pocket_money"}); res.Status != http.StatusCreated {
		t.Fatalf("accepted source refused: %d %s", res.Status, res.Body)
	}
}

func TestDeposit_PlanNotActive(t *testing.T) {
	w := newDepositWorld(t, nil)
	if _, err := w.api.DB.Exec(`UPDATE plans SET status = 'matured'`); err != nil {
		t.Fatal(err)
	}
	res := w.deposit(map[string]any{"amount_agorot": 100, "source": "external"})
	if res.Status != http.StatusConflict || res.ErrorCode() != httpapi.CodePlanNotActive {
		t.Fatalf("%d %s", res.Status, res.Body)
	}
}

func TestDeposit_MonthlyCap(t *testing.T) {
	w := newDepositWorld(t, map[string]any{"total_cap_agorot": nil})
	for _, amount := range []int{6000, 4000} {
		if res := w.deposit(map[string]any{"amount_agorot": amount, "source": "external"}); res.Status != http.StatusCreated {
			t.Fatalf("deposit %d: %d %s", amount, res.Status, res.Body)
		}
	}
	res := w.deposit(map[string]any{"amount_agorot": 1, "source": "external"})
	if res.Status != http.StatusConflict || res.ErrorCode() != httpapi.CodeCapExceeded {
		t.Fatalf("over cap: %d %s", res.Status, res.Body)
	}
}

// The clock says July 5th and the interest job has not run: the deposit settles June first,
// so June is closed to new entries and the monthly cap applies to July alone.
func TestDeposit_MonthlyCap_SettlesPreviousMonthFirst(t *testing.T) {
	w := newDepositWorld(t, map[string]any{"total_cap_agorot": nil})
	setToday(t, w.api, 2026, time.July, 5)
	// the session expires when the clock jumps; sign in again
	w.dad = w.api.LoginAs("dad", parentPassword)
	if res := w.deposit(map[string]any{"amount_agorot": 10000, "source": "external"}); res.Status != http.StatusCreated {
		t.Fatalf("july deposit: %d %s", res.Status, res.Body)
	}
	res := w.deposit(map[string]any{"amount_agorot": 1, "source": "external", "effective_date": "2026-06-20"})
	if res.Status != http.StatusConflict || res.ErrorCode() != httpapi.CodeDateOutOfWindow {
		t.Fatalf("june is closed once settled: %d %s", res.Status, res.Body)
	}
	res = w.deposit(map[string]any{"amount_agorot": 1, "source": "external"})
	if res.ErrorCode() != httpapi.CodeCapExceeded {
		t.Fatalf("july is full: %d %s", res.Status, res.Body)
	}
}

func TestDeposit_TotalCap(t *testing.T) {
	w := newDepositWorld(t, map[string]any{"monthly_cap_agorot": nil, "total_cap_agorot": 10000})
	if res := w.deposit(map[string]any{"amount_agorot": 9000, "source": "external"}); res.Status != http.StatusCreated {
		t.Fatalf("%d %s", res.Status, res.Body)
	}
	res := w.deposit(map[string]any{"amount_agorot": 1001, "source": "external"})
	if res.Status != http.StatusConflict || res.ErrorCode() != httpapi.CodeCapExceeded {
		t.Fatalf("%d %s", res.Status, res.Body)
	}
	if res := w.deposit(map[string]any{"amount_agorot": 1000, "source": "external"}); res.Status != http.StatusCreated {
		t.Fatalf("exactly reaching the cap must pass: %d %s", res.Status, res.Body)
	}
}

func TestDeposit_BackdatingWindow(t *testing.T) {
	w := newDepositWorld(t, map[string]any{"monthly_cap_agorot": nil, "total_cap_agorot": nil})
	setToday(t, w.api, 2026, time.July, 10)
	w.dad = w.api.LoginAs("dad", parentPassword)
	id := int64(w.plan["id"].(float64))
	// June has had its interest credited, so June is closed and July is the open month.
	if _, err := w.api.DB.Exec(`INSERT INTO ledger_entries (plan_id, kind, amount_agorot, effective_date, interest_month)
		VALUES ($1, 'interest', 0, '2026-07-01', '2026-06-01')`, id); err != nil {
		t.Fatal(err)
	}
	cases := []struct {
		name, date string
		wantCode   string // "" means success
	}{
		{"inside the open month", "2026-07-02", ""},
		{"first day of the open month", "2026-07-01", ""},
		{"in a month with credited interest", "2026-06-30", httpapi.CodeDateOutOfWindow},
		{"before the plan was opened", "2026-05-01", httpapi.CodeDateOutOfWindow},
		{"tomorrow", "2026-07-11", httpapi.CodeDateOutOfWindow},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			res := w.deposit(map[string]any{"amount_agorot": 100, "source": "external", "effective_date": c.date})
			if c.wantCode == "" {
				if res.Status != http.StatusCreated {
					t.Fatalf("%d %s", res.Status, res.Body)
				}
				return
			}
			if res.Status != http.StatusConflict || res.ErrorCode() != c.wantCode {
				t.Fatalf("%d %s", res.Status, res.Body)
			}
		})
	}
}

func TestDeposit_BeforeOpeningDateRefused(t *testing.T) {
	w := newDepositWorld(t, map[string]any{"monthly_cap_agorot": nil, "total_cap_agorot": nil})
	// Same month as opening (June 15) but earlier than opened_on.
	res := w.deposit(map[string]any{"amount_agorot": 100, "source": "external", "effective_date": "2026-06-14"})
	if res.ErrorCode() != httpapi.CodeDateOutOfWindow {
		t.Fatalf("%d %s", res.Status, res.Body)
	}
}

func TestDeposit_ConcurrentDepositsRespectCap(t *testing.T) {
	w := newDepositWorld(t, map[string]any{"total_cap_agorot": nil})
	// Each goroutine uses its own client; both are signed in before the race starts.
	// Eight racers make an unlocked implementation fail reliably, not by luck.
	clients := []*testutil.Client{w.dad}
	for len(clients) < 8 {
		clients = append(clients, w.api.LoginAs("dad", parentPassword))
	}
	warmConnectionPool(t, w.api, 2*len(clients))
	statuses := make([]int, len(clients))
	codes := make([]string, len(clients))
	start := make(chan struct{})
	var wg sync.WaitGroup
	for i, c := range clients {
		wg.Add(1)
		go func() {
			defer wg.Done()
			<-start
			res := c.Do("POST", planPath(w.plan)+"/deposits", map[string]any{"amount_agorot": 6000, "source": "external"})
			statuses[i], codes[i] = res.Status, res.ErrorCode()
		}()
	}
	close(start)
	wg.Wait()
	created, capped := 0, 0
	for i := range statuses {
		switch {
		case statuses[i] == http.StatusCreated:
			created++
		case codes[i] == httpapi.CodeCapExceeded:
			capped++
		}
	}
	if created != 1 || capped != len(clients)-1 {
		t.Fatalf("statuses %v codes %v: want exactly one success and the rest cap_exceeded", statuses, codes)
	}
	if e, _ := w.countEntriesAndAudits(); e != 1 {
		t.Fatalf("entries = %d, want 1", e)
	}
}

func TestEntries_KidOwnOnly_AndHidesZeroInterest(t *testing.T) {
	w := newDepositWorld(t, nil)
	other := w.api.SeedKid("ori", kidPassword)
	id := int64(w.plan["id"].(float64))
	if res := w.deposit(map[string]any{"amount_agorot": 500, "source": "external"}); res.Status != http.StatusCreated {
		t.Fatal(res.Body)
	}
	if _, err := w.api.DB.Exec(`INSERT INTO ledger_entries (plan_id, kind, amount_agorot, effective_date, interest_month)
		VALUES ($1, 'interest', 0, '2026-06-15', '2026-05-01')`, id); err != nil {
		t.Fatal(err)
	}
	if got := w.entries(w.dad); len(got) != 2 {
		t.Fatalf("parent should see 2 entries, got %d", len(got))
	}
	if got := w.entries(w.kid); len(got) != 1 || got[0]["kind"] != "deposit" {
		t.Fatalf("kid should see only the deposit, got %v", got)
	}
	res := other.Do("GET", fmt.Sprintf("/api/v1/plans/%d/entries", id), nil)
	if res.Status != http.StatusNotFound || res.ErrorCode() != httpapi.CodeNotFound {
		t.Fatalf("other kid: %d %s", res.Status, res.Body)
	}
	if res := w.dad.Do("GET", "/api/v1/plans/99999/entries", nil); res.Status != http.StatusNotFound {
		t.Fatalf("unknown plan: %d", res.Status)
	}
}

func TestDeposit_KidForbidden(t *testing.T) {
	w := newDepositWorld(t, nil)
	res := w.kid.Do("POST", planPath(w.plan)+"/deposits", map[string]any{"amount_agorot": 100, "source": "external"})
	if res.Status != http.StatusForbidden || res.ErrorCode() != httpapi.CodeForbidden {
		t.Fatalf("%d %s", res.Status, res.Body)
	}
	if res := w.dad.Do("POST", "/api/v1/plans/99999/deposits", map[string]any{"amount_agorot": 100, "source": "external"}); res.Status != http.StatusNotFound {
		t.Fatalf("unknown plan: %d %s", res.Status, res.Body)
	}
}

// warmConnectionPool opens n database connections up front. A cold pool dials
// them one by one, which lets the first request finish before the others even
// start and hides any missing locking.
func warmConnectionPool(t *testing.T, api *testutil.API, n int) {
	t.Helper()
	api.DB.SetMaxIdleConns(n)
	conns := make([]*sql.Conn, 0, n)
	for range n {
		c, err := api.DB.Conn(t.Context())
		if err != nil {
			t.Fatal(err)
		}
		conns = append(conns, c)
	}
	for _, c := range conns {
		c.Close()
	}
}

// Notes are capped at 500 characters (runes, not bytes) on every route that takes one.
func TestNotes_CappedAt500Runes(t *testing.T) {
	w := newTakeOutWorld(t, map[string]any{"accepts_rollover": true})
	w.setStatus(w.plan, "matured")
	target := openTakeOutPlan(t, w.dad, w.kid, map[string]any{"accepts_rollover": true})
	entryID := w.entryID(w.plan, "deposit")
	tooLong := strings.Repeat("\u05e9", 501)
	routes := []struct {
		name, path string
		body       map[string]any
	}{
		{"deposit", planPath(w.plan) + "/deposits", map[string]any{"amount_agorot": 100, "source": "external", "note": tooLong}},
		{"withdrawal", planPath(w.plan) + "/withdrawals", map[string]any{"amount_agorot": 100, "note": tooLong}},
		{"payout", planPath(w.plan) + "/payouts", map[string]any{"amount_agorot": 100, "note": tooLong}},
		{"rollover", planPath(w.plan) + "/rollovers", map[string]any{"target_plan_id": planID(target), "amount_agorot": 100, "charge_tax": true, "note": tooLong}},
		{"reversal", fmt.Sprintf("/api/v1/entries/%d/reversal", entryID), map[string]any{"note": tooLong}},
	}
	for _, r := range routes {
		t.Run(r.name, func(t *testing.T) {
			res := w.dad.Do("POST", r.path, r.body)
			if res.Status != http.StatusBadRequest || res.ErrorCode() != "invalid_input" {
				t.Fatalf("status %d body %s", res.Status, res.Body)
			}
		})
	}
	// Exactly 500 runes is accepted.
	ok := w.dad.Do("POST", planPath(w.plan)+"/payouts", map[string]any{"amount_agorot": 100, "note": strings.Repeat("\u05e9", 500)})
	if ok.Status != http.StatusCreated {
		t.Fatalf("500-rune note: status %d body %s", ok.Status, ok.Body)
	}
}

func TestDeposit_RefusedOnMaturityDayBeforeJob(t *testing.T) {
	w := newMaturityDayWorld(t)
	res := w.dad.Do("POST", planPath(w.plan)+"/deposits", map[string]any{"amount_agorot": 100, "source": "external"})
	if res.Status != http.StatusConflict || res.ErrorCode() != "plan_not_active" {
		t.Fatalf("deposit: %d %s", res.Status, res.Body)
	}
}
