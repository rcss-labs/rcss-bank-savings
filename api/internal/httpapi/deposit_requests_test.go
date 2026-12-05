package httpapi_test

import (
	"fmt"
	"net/http"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/httpapi"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/testutil"
)

// requestOut is the JSON a request is shown as.
type requestOut struct {
	ID              int64   `json:"id"`
	KidID           int64   `json:"kid_id"`
	KidName         string  `json:"kid_name"`
	PlanID          int64   `json:"plan_id"`
	PlanName        string  `json:"plan_name"`
	Amount          int64   `json:"amount_agorot"`
	Source          string  `json:"source"`
	Note            string  `json:"note"`
	Status          string  `json:"status"`
	CreatedAt       string  `json:"created_at"`
	CreatedOn       string  `json:"created_on"`
	AgeDays         int     `json:"age_days"`
	DecidedAt       *string `json:"decided_at"`
	DecidedBy       *int64  `json:"decided_by"`
	DeclineReason   string  `json:"decline_reason"`
	LedgerEntryID   *int64  `json:"ledger_entry_id"`
	DepositReversed bool    `json:"deposit_reversed"`
	ApproveBy       *string `json:"approve_by"`
}

type optionsOut struct {
	CanAsk  bool     `json:"can_ask"`
	Reason  string   `json:"reason"`
	Sources []string `json:"sources"`
	Max     *int64   `json:"max_agorot"`
	Pending int64    `json:"pending_agorot"`
}

func (w depositWorld) planID() int64 { return planID(w.plan) }

// ask posts a request for the world's plan as client c.
func (w depositWorld) ask(c *testutil.Client, amount any, source string) *testutil.Response {
	return c.Do("POST", "/api/v1/deposit-requests", map[string]any{
		"plan_id": w.planID(), "amount_agorot": amount, "source": source})
}

func (w depositWorld) mustAsk(amount int64, source string) requestOut {
	w.api.T.Helper()
	res := w.ask(w.kid, amount, source)
	if res.Status != http.StatusCreated {
		w.api.T.Fatalf("ask %d: %d %s", amount, res.Status, res.Body)
	}
	var out requestOut
	res.JSON(&out)
	return out
}

func (w depositWorld) mustDeposit(amount int64) {
	w.api.T.Helper()
	if res := w.deposit(map[string]any{"amount_agorot": amount, "source": "external"}); res.Status != http.StatusCreated {
		w.api.T.Fatalf("deposit: %d %s", res.Status, res.Body)
	}
}

func (w depositWorld) cancel(c *testutil.Client, id int64) *testutil.Response {
	return c.Do("POST", fmt.Sprintf("/api/v1/deposit-requests/%d/cancel", id), nil)
}

func (w depositWorld) list(c *testutil.Client, kidID int64, query string) *testutil.Response {
	return c.Do("GET", fmt.Sprintf("/api/v1/kids/%d/deposit-requests%s", kidID, query), nil)
}

func (w depositWorld) mustList(c *testutil.Client, kidID int64, query string) []requestOut {
	w.api.T.Helper()
	res := w.list(c, kidID, query)
	if res.Status != http.StatusOK {
		w.api.T.Fatalf("list: %d %s", res.Status, res.Body)
	}
	var out []requestOut
	res.JSON(&out)
	return out
}

func (w depositWorld) options(c *testutil.Client) optionsOut {
	w.api.T.Helper()
	res := c.Do("GET", fmt.Sprintf("/api/v1/plans/%d/deposit-request-options", w.planID()), nil)
	if res.Status != http.StatusOK {
		w.api.T.Fatalf("options: %d %s", res.Status, res.Body)
	}
	var out optionsOut
	res.JSON(&out)
	return out
}

func (w depositWorld) exec(query string, args ...any) {
	w.api.T.Helper()
	if _, err := w.api.DB.Exec(query, args...); err != nil {
		w.api.T.Fatalf("%s: %v", query, err)
	}
}

func expectRefused(t *testing.T, res *testutil.Response, status int, code string) {
	t.Helper()
	if res.Status != status || res.ErrorCode() != code {
		t.Fatalf("want %d %s, got %d %s", status, code, res.Status, res.Body)
	}
}

var noCaps = map[string]any{"monthly_cap_agorot": nil, "total_cap_agorot": nil}

func TestCreate_PendingRequest_ChangesNoMoney(t *testing.T) {
	w := newDepositWorld(t, map[string]any{"monthly_cap_agorot": 10000, "total_cap_agorot": nil})
	w.mustDeposit(3000)
	entriesBefore, auditsBefore := w.countEntriesAndAudits()
	dryBefore := w.dad.Do("POST", planPath(w.plan)+"/deposits?dry_run=true", map[string]any{"amount_agorot": 100, "source": "external"})

	res := w.ask(w.kid, 2000, "pocket_money")
	if res.Status != http.StatusCreated {
		t.Fatalf("status %d body %s", res.Status, res.Body)
	}
	var out requestOut
	res.JSON(&out)
	if out.Status != "pending" || out.Amount != 2000 || out.PlanID != w.planID() || out.KidID != w.kid.UserID ||
		out.KidName != "noa" || out.PlanName != "Bike" || out.CreatedOn != "2026-06-15" || out.AgeDays != 0 ||
		out.ApproveBy == nil || *out.ApproveBy != "2026-06-30" || out.DecidedAt != nil || out.LedgerEntryID != nil {
		t.Errorf("request = %+v", out)
	}
	entriesAfter, auditsAfter := w.countEntriesAndAudits()
	if entriesAfter != entriesBefore || auditsAfter != auditsBefore {
		t.Errorf("ledger/audit rows %d/%d -> %d/%d, want unchanged", entriesBefore, auditsBefore, entriesAfter, auditsAfter)
	}
	if dryAfter := w.dad.Do("POST", planPath(w.plan)+"/deposits?dry_run=true", map[string]any{"amount_agorot": 100, "source": "external"}); string(dryAfter.Body) != string(dryBefore.Body) {
		t.Errorf("deposit dry run changed: %s -> %s", dryBefore.Body, dryAfter.Body)
	}
	summary := w.kid.Do("GET", planPath(w.plan)+"/summary", nil)
	if summary.Status != http.StatusOK || !strings.Contains(string(summary.Body), `"balance_agorot":3000`) {
		t.Errorf("summary after the request: %d %s", summary.Status, summary.Body)
	}
}

func TestCreate_Validation(t *testing.T) {
	w := newDepositWorld(t, noCaps)
	bad := map[string]*testutil.Response{
		"zero":        w.ask(w.kid, 0, "external"),
		"negative":    w.ask(w.kid, -1, "external"),
		"fraction":    w.ask(w.kid, 12.5, "external"),
		"string":      w.ask(w.kid, "100", "external"),
		"over max":    w.ask(w.kid, int64(money.MaxAmount)+1, "external"),
		"rollover":    w.ask(w.kid, 100, "rollover"),
		"no source":   w.ask(w.kid, 100, ""),
		"long note":   w.kid.Do("POST", "/api/v1/deposit-requests", map[string]any{"plan_id": w.planID(), "amount_agorot": 100, "source": "external", "note": strings.Repeat("a", 201)}),
		"no plan":     w.kid.Do("POST", "/api/v1/deposit-requests", map[string]any{"amount_agorot": 100, "source": "external"}),
		"padded long": w.kid.Do("POST", "/api/v1/deposit-requests", map[string]any{"plan_id": w.planID(), "amount_agorot": 100, "source": "external", "note": strings.Repeat("a", 201) + "  "}),
	}
	for name, res := range bad {
		if res.Status != http.StatusBadRequest || res.ErrorCode() != httpapi.CodeInvalidInput {
			t.Errorf("%s: want 400 invalid_input, got %d %s", name, res.Status, res.Body)
		}
	}
	long := w.kid.Do("POST", "/api/v1/deposit-requests", map[string]any{"plan_id": w.planID(), "amount_agorot": 100, "source": "external", "note": strings.Repeat("ש", 200)})
	if long.Status != http.StatusCreated {
		t.Errorf("a 200-character note: %d %s", long.Status, long.Body)
	}
	padded := w.kid.Do("POST", "/api/v1/deposit-requests", map[string]any{"plan_id": w.planID(), "amount_agorot": 100, "source": "external", "note": "  for a bike \n"})
	var out requestOut
	padded.JSON(&out)
	if padded.Status != http.StatusCreated || out.Note != "for a bike" {
		t.Errorf("a padded note: %d %q", padded.Status, out.Note)
	}
	var stored string
	w.api.DB.QueryRow(`SELECT note FROM deposit_requests WHERE id = $1`, out.ID).Scan(&stored)
	if stored != "for a bike" {
		t.Errorf("stored note %q", stored)
	}
}

func TestCreate_PlanRules(t *testing.T) {
	t.Run("matured plan", func(t *testing.T) {
		w := newDepositWorld(t, noCaps)
		setToday(t, w.api, 2027, time.June, 15) // the plan matures on 2027-06-15
		kid := w.api.LoginAs("noa", kidPassword)
		expectRefused(t, w.ask(kid, 100, "external"), http.StatusConflict, httpapi.CodePlanNotActive)
	})
	t.Run("source not accepted", func(t *testing.T) {
		w := newDepositWorld(t, map[string]any{"monthly_cap_agorot": nil, "total_cap_agorot": nil, "accepts_external": false})
		expectRefused(t, w.ask(w.kid, 100, "external"), http.StatusConflict, httpapi.CodeSourceNotAccepted)
		if res := w.ask(w.kid, 100, "pocket_money"); res.Status != http.StatusCreated {
			t.Errorf("an accepted source: %d %s", res.Status, res.Body)
		}
	})
	for name, query := range map[string]string{
		"off for the bank": `UPDATE reward_settings SET requests_enabled = false WHERE kid_id IS NULL`,
		"off for the kid":  `INSERT INTO reward_settings (kid_id, requests_enabled) VALUES ((SELECT id FROM users WHERE username = 'noa'), false)`,
	} {
		t.Run(name, func(t *testing.T) {
			w := newDepositWorld(t, noCaps)
			w.exec(query)
			expectRefused(t, w.ask(w.kid, 100, "external"), http.StatusConflict, httpapi.CodeFeatureDisabled)
		})
	}
}

func TestCreate_PendingRequestsCountAgainstTheCap(t *testing.T) {
	for name, overrides := range map[string]map[string]any{
		"monthly cap": {"monthly_cap_agorot": 5000, "total_cap_agorot": nil},
		"total cap":   {"monthly_cap_agorot": nil, "total_cap_agorot": 5000},
	} {
		t.Run(name, func(t *testing.T) {
			w := newDepositWorld(t, overrides)
			w.mustDeposit(1000)
			first := w.mustAsk(2000, "external")
			w.mustAsk(2000, "external")
			expectRefused(t, w.ask(w.kid, 1, "external"), http.StatusConflict, httpapi.CodeRequestExceedsCap)
			if res := w.cancel(w.kid, first.ID); res.Status != http.StatusOK {
				t.Fatalf("cancel: %d %s", res.Status, res.Body)
			}
			w.mustAsk(2000, "external")
		})
	}
}

func TestCreate_SeveralPendingForOnePlanAllowed(t *testing.T) {
	w := newDepositWorld(t, noCaps)
	for i := 0; i < 3; i++ {
		w.mustAsk(100, "pocket_money")
	}
	if got := len(w.mustList(w.kid, w.kid.UserID, "?status=pending")); got != 3 {
		t.Errorf("pending requests = %d, want 3", got)
	}
}

func TestCreate_ConcurrentRequestsCannotTogetherPassTheCap(t *testing.T) {
	w := newDepositWorld(t, map[string]any{"monthly_cap_agorot": 3000, "total_cap_agorot": nil})
	clients := []*testutil.Client{w.api.LoginAs("noa", kidPassword), w.api.LoginAs("noa", kidPassword)}
	results := make([]*testutil.Response, len(clients))
	var wg sync.WaitGroup
	for i, c := range clients {
		wg.Add(1)
		go func() {
			defer wg.Done()
			results[i] = w.ask(c, 2000, "external")
		}()
	}
	wg.Wait()
	created, refused := 0, 0
	for _, res := range results {
		switch {
		case res.Status == http.StatusCreated:
			created++
		case res.Status == http.StatusConflict && res.ErrorCode() == httpapi.CodeRequestExceedsCap:
			refused++
		default:
			t.Errorf("unexpected %d %s", res.Status, res.Body)
		}
	}
	if created != 1 || refused != 1 {
		t.Errorf("created %d, refused %d; want 1 and 1", created, refused)
	}
}

func TestCreate_SameIdempotencyKeyRecordsOnce(t *testing.T) {
	w := newDepositWorld(t, noCaps)
	body := map[string]any{"plan_id": w.planID(), "amount_agorot": 700, "source": "external"}
	first := doWithKey(w.api, w.kid, "POST", "/api/v1/deposit-requests", testKey, body)
	second := doWithKey(w.api, w.kid, "POST", "/api/v1/deposit-requests", testKey, body)
	if first.Code != http.StatusCreated || second.Code != http.StatusCreated || first.Body.String() != second.Body.String() {
		t.Fatalf("first %d %s, second %d %s", first.Code, first.Body, second.Code, second.Body)
	}
	var count int
	w.api.DB.QueryRow(`SELECT count(*) FROM deposit_requests`).Scan(&count)
	if count != 1 {
		t.Errorf("requests recorded = %d, want 1", count)
	}
}

func TestCreate_OtherKidsPlanNotFound(t *testing.T) {
	w := newDepositWorld(t, noCaps)
	w.api.SeedKid("ben", kidPassword)
	ben := w.api.LoginAs("ben", kidPassword)
	expectRefused(t, w.ask(ben, 100, "external"), http.StatusNotFound, httpapi.CodeNotFound)
	body := map[string]any{"plan_id": 999999, "amount_agorot": 100, "source": "external"}
	expectRefused(t, w.kid.Do("POST", "/api/v1/deposit-requests", body), http.StatusNotFound, httpapi.CodeNotFound)
}

func TestCreate_ParentForbidden(t *testing.T) {
	w := newDepositWorld(t, noCaps)
	expectRefused(t, w.ask(w.dad, 100, "external"), http.StatusForbidden, httpapi.CodeForbidden)
}

func TestCancel_OwnPendingOnly(t *testing.T) {
	w := newDepositWorld(t, noCaps)
	w.api.SeedKid("ben", kidPassword)
	ben := w.api.LoginAs("ben", kidPassword)
	mine := w.mustAsk(500, "external")

	res := w.cancel(w.kid, mine.ID)
	var out requestOut
	res.JSON(&out)
	if res.Status != http.StatusOK || out.Status != "cancelled" || out.DecidedAt == nil || out.DecidedBy != nil || out.ApproveBy != nil {
		t.Fatalf("cancel: %d %s", res.Status, res.Body)
	}
	expectRefused(t, w.cancel(w.kid, mine.ID), http.StatusConflict, httpapi.CodeRequestNotPending)

	other := w.mustAsk(500, "external")
	expectRefused(t, w.cancel(ben, other.ID), http.StatusNotFound, httpapi.CodeNotFound)
	expectRefused(t, w.cancel(w.kid, 999999), http.StatusNotFound, httpapi.CodeNotFound)
	expectRefused(t, w.cancel(w.dad, other.ID), http.StatusForbidden, httpapi.CodeForbidden)
	if got := w.mustList(w.kid, w.kid.UserID, "?status=pending"); len(got) != 1 || got[0].ID != other.ID {
		t.Errorf("pending after the refused cancels = %+v", got)
	}
}

func TestCancel_WorksWithTheFeatureOff(t *testing.T) {
	w := newDepositWorld(t, noCaps)
	pending := w.mustAsk(500, "external")
	w.exec(`UPDATE reward_settings SET requests_enabled = false WHERE kid_id IS NULL`)
	if res := w.cancel(w.kid, pending.ID); res.Status != http.StatusOK {
		t.Fatalf("cancel with the feature off: %d %s", res.Status, res.Body)
	}
}

func TestList_NewestFirst_WithStatusAndReason(t *testing.T) {
	w := newDepositWorld(t, noCaps)
	first := w.mustAsk(100, "external")
	w.exec(`UPDATE deposit_requests SET created_at = created_at - interval '3 days' WHERE id = $1`, first.ID)
	second := w.mustAsk(200, "pocket_money")
	var declinedID int64
	err := w.api.DB.QueryRow(`INSERT INTO deposit_requests (kid_id, plan_id, amount_agorot, source, status, created_at, decided_at, decided_by, decline_reason)
		VALUES ($1, $2, 300, 'external', 'declined', $3, $3, (SELECT id FROM users WHERE username = 'dad'), 'not this month') RETURNING id`,
		w.kid.UserID, w.planID(), w.api.Clock.Now().Add(time.Hour)).Scan(&declinedID)
	if err != nil {
		t.Fatal(err)
	}
	all := w.mustList(w.kid, w.kid.UserID, "")
	if len(all) != 3 || all[0].ID != declinedID || all[1].ID != second.ID || all[2].ID != first.ID {
		t.Fatalf("order = %+v", all)
	}
	declined, pendingNew, pendingOld := all[0], all[1], all[2]
	if declined.Status != "declined" || declined.DeclineReason != "not this month" || declined.ApproveBy != nil || declined.DecidedBy == nil {
		t.Errorf("declined row = %+v", declined)
	}
	if pendingNew.ApproveBy == nil || *pendingNew.ApproveBy != "2026-06-30" || pendingOld.ApproveBy == nil || *pendingOld.ApproveBy != "2026-06-30" {
		t.Errorf("approve_by = %v and %v, want 2026-06-30", pendingNew.ApproveBy, pendingOld.ApproveBy)
	}
	if pendingOld.AgeDays != 3 || pendingOld.CreatedOn != "2026-06-12" || pendingNew.AgeDays != 0 {
		t.Errorf("age/created_on: old %+v, new %+v", pendingOld, pendingNew)
	}
	if got := w.mustList(w.kid, w.kid.UserID, "?status=pending"); len(got) != 2 {
		t.Errorf("status=pending gave %d rows", len(got))
	}
	if got := w.mustList(w.kid, w.kid.UserID, "?status=declined"); len(got) != 1 || got[0].ID != declinedID {
		t.Errorf("status=declined gave %+v", got)
	}
	if got := w.mustList(w.kid, w.kid.UserID, fmt.Sprintf("?plan_id=%d", w.planID()+100)); len(got) != 0 {
		t.Errorf("another plan's filter gave %d rows", len(got))
	}
	if got := w.mustList(w.kid, w.kid.UserID, fmt.Sprintf("?plan_id=%d&status=pending", w.planID())); len(got) != 2 {
		t.Errorf("plan and status filter gave %d rows", len(got))
	}
	expectRefused(t, w.list(w.kid, w.kid.UserID, "?status=bogus"), http.StatusBadRequest, httpapi.CodeInvalidInput)
	expectRefused(t, w.list(w.kid, w.kid.UserID, "?plan_id=abc"), http.StatusBadRequest, httpapi.CodeInvalidInput)
}

func TestList_FlagsReversedDeposit(t *testing.T) {
	w := newDepositWorld(t, noCaps)
	req := w.mustAsk(400, "external")
	var entryID int64
	err := w.api.DB.QueryRow(`INSERT INTO ledger_entries (plan_id, kind, amount_agorot, source, effective_date, created_by)
		VALUES ($1, 'deposit', 400, 'external', '2026-06-15', (SELECT id FROM users WHERE username = 'dad')) RETURNING id`, w.planID()).Scan(&entryID)
	if err != nil {
		t.Fatal(err)
	}
	w.exec(`UPDATE deposit_requests SET status = 'deposited', decided_at = now(), decided_by = (SELECT id FROM users WHERE username = 'dad'),
		ledger_entry_id = $2 WHERE id = $1`, req.ID, entryID)
	if got := w.mustList(w.kid, w.kid.UserID, ""); got[0].DepositReversed || got[0].Status != "deposited" {
		t.Fatalf("before the reversal: %+v", got[0])
	}
	if res := w.dad.Do("POST", fmt.Sprintf("/api/v1/entries/%d/reversal", entryID), map[string]string{"note": "oops"}); res.Status != http.StatusCreated {
		t.Fatalf("reverse: %d %s", res.Status, res.Body)
	}
	got := w.mustList(w.kid, w.kid.UserID, "")
	if !got[0].DepositReversed || got[0].Status != "deposited" || got[0].LedgerEntryID == nil || *got[0].LedgerEntryID != entryID {
		t.Errorf("after the reversal: %+v", got[0])
	}
}

func TestList_KidOwnOnly(t *testing.T) {
	w := newDepositWorld(t, noCaps)
	w.api.SeedKid("ben", kidPassword)
	ben := w.api.LoginAs("ben", kidPassword)
	w.mustAsk(100, "external")
	var dadID int64
	w.api.DB.QueryRow(`SELECT id FROM users WHERE username = 'dad'`).Scan(&dadID)
	expectRefused(t, w.list(ben, w.kid.UserID, ""), http.StatusNotFound, httpapi.CodeNotFound)
	expectRefused(t, w.list(w.kid, dadID, ""), http.StatusNotFound, httpapi.CodeNotFound)
	expectRefused(t, w.list(w.dad, dadID, ""), http.StatusNotFound, httpapi.CodeNotFound)
	if got := w.mustList(w.dad, w.kid.UserID, ""); len(got) != 1 {
		t.Errorf("a parent on kid A saw %d requests", len(got))
	}
	if got := w.mustList(w.dad, ben.UserID, ""); len(got) != 0 {
		t.Errorf("a parent on kid B saw %d requests", len(got))
	}
	if got := w.mustList(ben, ben.UserID, ""); len(got) != 0 {
		t.Errorf("kid B saw %d requests of their own", len(got))
	}
}

func TestExpiry_PlanMaturedOrClosed(t *testing.T) {
	t.Run("matured by the date", func(t *testing.T) {
		w := newDepositWorld(t, noCaps)
		w.mustAsk(100, "external")
		setToday(t, w.api, 2027, time.June, 15)
		kid := w.api.LoginAs("noa", kidPassword)
		got := w.mustList(kid, kid.UserID, "")
		if len(got) != 1 || got[0].Status != "expired" || got[0].DecidedAt == nil || got[0].DecidedBy != nil || got[0].ApproveBy != nil {
			t.Fatalf("list after maturity = %+v", got)
		}
		expectRefused(t, w.ask(kid, 100, "external"), http.StatusConflict, httpapi.CodePlanNotActive)
	})
	t.Run("closed by a payout", func(t *testing.T) {
		tw := newTakeOutWorld(t, noCaps)
		w := depositWorld{api: tw.api, dad: tw.dad, kid: tw.kid, plan: tw.plan}
		pending := w.mustAsk(100, "external")
		tw.setStatus(tw.plan, "matured")
		tw.mustTakeOut(tw.plan, "payouts", map[string]any{"amount_agorot": 100000})
		if tw.status(tw.plan) != "closed" {
			t.Fatalf("plan status %s", tw.status(tw.plan))
		}
		got := w.mustList(w.kid, w.kid.UserID, "")
		if len(got) != 1 || got[0].ID != pending.ID || got[0].Status != "expired" {
			t.Fatalf("list after the payout = %+v", got)
		}
		expectRefused(t, w.ask(w.kid, 100, "external"), http.StatusConflict, httpapi.CodePlanNotActive)
	})
}

func TestOptions_RoomIsNetOfDepositsAndPending(t *testing.T) {
	w := newDepositWorld(t, map[string]any{"monthly_cap_agorot": 5000, "total_cap_agorot": nil})
	w.mustDeposit(1000)
	w.mustAsk(1500, "external")
	opts := w.options(w.kid)
	if !opts.CanAsk || opts.Reason != "" || opts.Max == nil || *opts.Max != 2500 || opts.Pending != 1500 ||
		len(opts.Sources) != 2 || opts.Sources[0] != "pocket_money" || opts.Sources[1] != "external" {
		t.Errorf("options = %+v", opts)
	}
	if asParent := w.options(w.dad); asParent.Max == nil || *asParent.Max != 2500 {
		t.Errorf("a parent's options = %+v", asParent)
	}
	w.mustDeposit(2500) // a parent's direct deposit uses the room up
	if opts := w.options(w.kid); opts.Max == nil || *opts.Max != 0 {
		t.Errorf("options after the direct deposit = %+v, want max 0", opts)
	}

	none := newDepositWorld(t, noCaps)
	if opts := none.options(none.kid); opts.Max != nil || !opts.CanAsk {
		t.Errorf("no caps: %+v, want a null max", opts)
	}
	none.exec(`UPDATE plans SET accepts_pocket_money = false, accepts_external = false, accepts_rollover = true WHERE id = $1`, none.planID())
	if opts := none.options(none.kid); opts.CanAsk || opts.Reason != "no_source" || len(opts.Sources) != 0 {
		t.Errorf("rollover-only plan: %+v", opts)
	}
	none.exec(`UPDATE reward_settings SET requests_enabled = false WHERE kid_id IS NULL`)
	if opts := none.options(none.kid); opts.CanAsk || opts.Reason != "feature_disabled" {
		t.Errorf("feature off: %+v", opts)
	}
}

func TestOptions_PlanNotActiveAndScoping(t *testing.T) {
	w := newDepositWorld(t, noCaps)
	w.api.SeedKid("ben", kidPassword)
	ben := w.api.LoginAs("ben", kidPassword)
	res := ben.Do("GET", fmt.Sprintf("/api/v1/plans/%d/deposit-request-options", w.planID()), nil)
	expectRefused(t, res, http.StatusNotFound, httpapi.CodeNotFound)
	setToday(t, w.api, 2027, time.June, 15)
	kid := w.api.LoginAs("noa", kidPassword)
	if opts := w.options(kid); opts.CanAsk || opts.Reason != "plan_not_active" {
		t.Errorf("matured plan: %+v", opts)
	}
}
