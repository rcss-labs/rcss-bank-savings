package httpapi_test

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/httpapi"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/testutil"
)

func (w depositWorld) approve(c *testutil.Client, id int64, query string, body any) *testutil.Response {
	return c.Do("POST", fmt.Sprintf("/api/v1/deposit-requests/%d/approve%s", id, query), body)
}

func (w depositWorld) decline(c *testutil.Client, id int64, reason any) *testutil.Response {
	var body any
	if reason != nil {
		body = map[string]any{"reason": reason}
	}
	return c.Do("POST", fmt.Sprintf("/api/v1/deposit-requests/%d/decline", id), body)
}

func (w depositWorld) requestRow(id int64) (status string, entryID *int64) {
	w.api.T.Helper()
	if err := w.api.DB.QueryRow(`SELECT status, ledger_entry_id FROM deposit_requests WHERE id = $1`, id).Scan(&status, &entryID); err != nil {
		w.api.T.Fatal(err)
	}
	return status, entryID
}

func (w depositWorld) entryCount() int {
	w.api.T.Helper()
	var n int
	if err := w.api.DB.QueryRow(`SELECT count(*) FROM ledger_entries WHERE plan_id = $1 AND kind = 'deposit'`, w.planID()).Scan(&n); err != nil {
		w.api.T.Fatal(err)
	}
	return n
}

func (w depositWorld) auditCount(action string) int {
	w.api.T.Helper()
	var n int
	if err := w.api.DB.QueryRow(`SELECT count(*) FROM audit_log WHERE action = $1`, action).Scan(&n); err != nil {
		w.api.T.Fatal(err)
	}
	return n
}

func (w depositWorld) askWithNote(amount int64, source, note string) requestOut {
	w.api.T.Helper()
	res := w.kid.Do("POST", "/api/v1/deposit-requests", map[string]any{
		"plan_id": w.planID(), "amount_agorot": amount, "source": source, "note": note})
	if res.Status != http.StatusCreated {
		w.api.T.Fatalf("ask: %d %s", res.Status, res.Body)
	}
	var out requestOut
	res.JSON(&out)
	return out
}

func TestApprove_RecordsTheDepositExactlyAsAsked(t *testing.T) {
	w := newDepositWorld(t, map[string]any{"monthly_cap_agorot": 10000, "total_cap_agorot": 25000})
	req := w.askWithNote(2500, "external", "birthday money")

	// What a direct deposit of the same input answers, taken as a dry run before approving.
	direct := w.dad.Do("POST", planPath(w.plan)+"/deposits?dry_run=true",
		map[string]any{"amount_agorot": 2500, "source": "external", "note": "birthday money"})
	res := w.approve(w.dad, req.ID, "", nil)
	if res.Status != http.StatusCreated {
		t.Fatalf("approve: %d %s", res.Status, res.Body)
	}
	var got, want struct {
		Entry map[string]any `json:"entry"`
		Rest  map[string]any `json:"-"`
		Bal   int64          `json:"balance_after_agorot"`
		Month *int64         `json:"monthly_cap_remaining_agorot"`
		Total *int64         `json:"total_cap_remaining_agorot"`
	}
	res.JSON(&got)
	direct.JSON(&want)
	if got.Bal != want.Bal || got.Bal != 2500 || got.Month == nil || *got.Month != *want.Month || *got.Month != 7500 ||
		got.Total == nil || *got.Total != *want.Total || *got.Total != 22500 {
		t.Errorf("result %s differs from a direct deposit %s", res.Body, direct.Body)
	}
	entries := w.entries(w.dad)
	if len(entries) != 1 {
		t.Fatalf("entries = %v", entries)
	}
	e := entries[0]
	if e["kind"] != "deposit" || e["amount_agorot"] != float64(2500) || e["source"] != "external" ||
		e["effective_date"] != "2026-06-15" || e["note"] != "birthday money" || e["created_by"] != float64(w.dad.UserID) {
		t.Errorf("entry = %v", e)
	}
	var out requestOut
	if list := w.mustList(w.dad, w.kid.UserID, "?status=deposited"); len(list) == 1 {
		out = list[0]
	} else {
		t.Fatalf("deposited list = %+v", list)
	}
	if out.LedgerEntryID == nil || *out.LedgerEntryID != int64(e["id"].(float64)) || out.DecidedBy == nil ||
		*out.DecidedBy != w.dad.UserID || out.DecidedAt == nil || out.ApproveBy != nil {
		t.Errorf("request after approval = %+v", out)
	}
	if n := w.auditCount("deposit_request.approve"); n != 1 {
		t.Errorf("approve audit rows = %d, want 1", n)
	}
}

func TestApprove_DryRunPreviewsAndWritesNothing(t *testing.T) {
	w := newDepositWorld(t, noCaps)
	req := w.mustAsk(900, "external")
	entriesBefore, auditsBefore := w.countEntriesAndAudits()
	res := w.approve(w.dad, req.ID, "?dry_run=true", nil)
	var out struct {
		Bal int64 `json:"balance_after_agorot"`
	}
	res.JSON(&out)
	if res.Status != http.StatusOK || out.Bal != 900 {
		t.Fatalf("dry run: %d %s", res.Status, res.Body)
	}
	entriesAfter, auditsAfter := w.countEntriesAndAudits()
	if entriesAfter != entriesBefore || auditsAfter != auditsBefore || w.auditCount("deposit_request.approve") != 0 {
		t.Errorf("dry run wrote rows")
	}
	if status, entry := w.requestRow(req.ID); status != "pending" || entry != nil {
		t.Errorf("request after dry run = %s %v", status, entry)
	}
}

func TestApprove_BodyCannotChangeAmountPlanOrSource(t *testing.T) {
	w := newDepositWorld(t, noCaps)
	req := w.mustAsk(700, "external")
	res := w.approve(w.dad, req.ID, "", map[string]any{"amount_agorot": 5000, "plan_id": w.planID() + 50, "source": "pocket_money"})
	if res.Status != http.StatusCreated {
		t.Fatalf("approve with a body: %d %s", res.Status, res.Body)
	}
	entries := w.entries(w.dad)
	if len(entries) != 1 || entries[0]["amount_agorot"] != float64(700) || entries[0]["source"] != "external" {
		t.Errorf("entries = %v, want the request's own 700 external", entries)
	}
}

func TestApprove_Twice_SecondIsRequestNotPending(t *testing.T) {
	w := newDepositWorld(t, noCaps)
	req := w.mustAsk(700, "external")
	if res := w.approve(w.dad, req.ID, "", nil); res.Status != http.StatusCreated {
		t.Fatalf("first: %d %s", res.Status, res.Body)
	}
	expectRefused(t, w.approve(w.dad, req.ID, "", nil), http.StatusConflict, httpapi.CodeRequestNotPending)
	expectRefused(t, w.approve(w.dad, 999999, "", nil), http.StatusNotFound, httpapi.CodeNotFound)
	if n := w.entryCount(); n != 1 {
		t.Errorf("entries = %d, want 1", n)
	}
}

func TestApprove_SameIdempotencyKeyReplaysTheAnswer(t *testing.T) {
	w := newDepositWorld(t, noCaps)
	req := w.mustAsk(700, "external")
	path := fmt.Sprintf("/api/v1/deposit-requests/%d/approve", req.ID)
	first := doWithKey(w.api, w.dad, "POST", path, testKey, nil)
	second := doWithKey(w.api, w.dad, "POST", path, testKey, nil)
	if first.Code != http.StatusCreated || second.Code != http.StatusCreated || first.Body.String() != second.Body.String() {
		t.Fatalf("first %d %s, second %d %s", first.Code, first.Body, second.Code, second.Body)
	}
	if n := w.entryCount(); n != 1 {
		t.Errorf("entries = %d, want 1", n)
	}
}

func TestApprove_TwoAtOnce_OneDeposit(t *testing.T) {
	w := newDepositWorld(t, noCaps)
	mom := w.api.SeedParent("mom", parentPassword)
	req := w.mustAsk(700, "external")
	parents := []*testutil.Client{w.dad, mom}
	results := make([]*testutil.Response, len(parents))
	var wg sync.WaitGroup
	for i, c := range parents {
		wg.Add(1)
		go func() {
			defer wg.Done()
			results[i] = w.approve(c, req.ID, "", nil)
		}()
	}
	wg.Wait()
	created, refused := 0, 0
	for _, res := range results {
		switch {
		case res.Status == http.StatusCreated:
			created++
		case res.Status == http.StatusConflict && res.ErrorCode() == httpapi.CodeRequestNotPending:
			refused++
		default:
			t.Errorf("unexpected %d %s", res.Status, res.Body)
		}
	}
	if created != 1 || refused != 1 || w.entryCount() != 1 {
		t.Errorf("created %d, refused %d, entries %d; want 1, 1, 1", created, refused, w.entryCount())
	}
}

func TestApprove_RacingCancel_ExactlyOneOutcome(t *testing.T) {
	w := newDepositWorld(t, noCaps)
	req := w.mustAsk(700, "external")
	kid := w.api.LoginAs("noa", kidPassword)
	var approved, cancelled *testutil.Response
	var wg sync.WaitGroup
	wg.Add(2)
	go func() { defer wg.Done(); approved = w.approve(w.dad, req.ID, "", nil) }()
	go func() { defer wg.Done(); cancelled = w.cancel(kid, req.ID) }()
	wg.Wait()
	status, entry := w.requestRow(req.ID)
	switch status {
	case "deposited":
		if approved.Status != http.StatusCreated || cancelled.Status != http.StatusConflict || entry == nil || w.entryCount() != 1 {
			t.Errorf("deposited: approve %d, cancel %d, entry %v, entries %d", approved.Status, cancelled.Status, entry, w.entryCount())
		}
	case "cancelled":
		if cancelled.Status != http.StatusOK || approved.Status != http.StatusConflict || approved.ErrorCode() != httpapi.CodeRequestNotPending ||
			entry != nil || w.entryCount() != 0 {
			t.Errorf("cancelled: approve %d %s, cancel %d, entry %v, entries %d", approved.Status, approved.Body, cancelled.Status, entry, w.entryCount())
		}
	default:
		t.Errorf("request ended %s", status)
	}
}

func TestApprove_CapUsedUpSinceTheRequest_StaysPending(t *testing.T) {
	w := newDepositWorld(t, map[string]any{"monthly_cap_agorot": 3000, "total_cap_agorot": nil})
	req := w.mustAsk(2000, "external")
	w.mustDeposit(2500)
	expectRefused(t, w.approve(w.dad, req.ID, "", nil), http.StatusConflict, httpapi.CodeCapExceeded)
	if status, entry := w.requestRow(req.ID); status != "pending" || entry != nil {
		t.Fatalf("request after the refusal = %s %v", status, entry)
	}
	if res := w.decline(w.dad, req.ID, "the cap is used up"); res.Status != http.StatusOK {
		t.Errorf("decline after the refusal: %d %s", res.Status, res.Body)
	}
}

// waitUntilBlockedBy polls until some backend waits on a lock held by the given backend, or fails after 10 seconds.
func (w depositWorld) waitUntilBlockedBy(holderPID int) {
	w.api.T.Helper()
	deadline := time.Now().Add(10 * time.Second)
	for time.Now().Before(deadline) {
		var blocked bool
		if err := w.api.DB.QueryRow(`SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid)))`,
			holderPID).Scan(&blocked); err != nil {
			w.api.T.Fatal(err)
		}
		if blocked {
			return
		}
		time.Sleep(20 * time.Millisecond)
	}
	w.api.T.Fatalf("no backend became blocked by pid %d within 10s", holderPID)
}

func TestApprove_PlanEndedSinceTheRequest_ExpiresIt(t *testing.T) {
	t.Run("matured by the date", func(t *testing.T) {
		w := newDepositWorld(t, noCaps)
		req := w.mustAsk(700, "external")
		setToday(t, w.api, 2027, time.June, 15)
		dad := w.api.LoginAs("dad", parentPassword) // the old session ended with the year
		res := w.approve(dad, req.ID, "", nil)
		expectRefused(t, res, http.StatusConflict, httpapi.CodePlanNotActive)
		if status, entry := w.requestRow(req.ID); status != "expired" || entry != nil || w.entryCount() != 0 {
			t.Errorf("request = %s %v, entries %d", status, entry, w.entryCount())
		}
	})
	// A plan closed behind the request's back: the sweep has not seen it yet when approve starts, so only
	// the deposit path's own refusal can expire it, and that must survive the rolled-back transaction.
	t.Run("plan closed before approve", func(t *testing.T) {
		w := newDepositWorld(t, noCaps)
		req := w.mustAsk(700, "external")
		w.exec(`UPDATE plans SET status = 'closed' WHERE id = $1`, w.planID())
		res := w.approve(w.dad, req.ID, "", nil)
		expectRefused(t, res, http.StatusConflict, httpapi.CodePlanNotActive)
		if status, _ := w.requestRow(req.ID); status != "expired" || w.entryCount() != 0 {
			t.Errorf("request = %s, entries %d", status, w.entryCount())
		}
	})
	// The plan row is locked by this test before approve starts. Approve's own sweep does not touch the plan
	// row, so it passes; the deposit then blocks on the lock. The test closes the plan once approve is
	// confirmed blocked, so the deposit finds the plan closed. The expiry must survive that rollback.
	t.Run("plan closed after the sweep, inside the deposit", func(t *testing.T) {
		w := newDepositWorld(t, noCaps)
		req := w.mustAsk(700, "external")
		tx, err := w.api.DB.Begin()
		if err != nil {
			t.Fatal(err)
		}
		defer tx.Rollback()
		var holderPID int
		if err := tx.QueryRow(`SELECT pg_backend_pid()`).Scan(&holderPID); err != nil {
			t.Fatal(err)
		}
		if _, err := tx.Exec(`SELECT id FROM plans WHERE id = $1 FOR UPDATE`, w.planID()); err != nil {
			t.Fatal(err)
		}
		done := make(chan *testutil.Response, 1)
		go func() { done <- w.approve(w.dad, req.ID, "", nil) }()
		w.waitUntilBlockedBy(holderPID)
		if _, err := tx.Exec(`UPDATE plans SET status = 'closed' WHERE id = $1`, w.planID()); err != nil {
			t.Fatal(err)
		}
		if err := tx.Commit(); err != nil {
			t.Fatal(err)
		}
		expectRefused(t, <-done, http.StatusConflict, httpapi.CodePlanNotActive)
		if status, entry := w.requestRow(req.ID); status != "expired" || entry != nil || w.entryCount() != 0 {
			t.Errorf("request = %s %v, entries %d; want expired and no entry", status, entry, w.entryCount())
		}
	})
}

func TestApprove_ReevaluatesRewards(t *testing.T) {
	w := newDepositWorld(t, noCaps)
	res := w.dad.Do("POST", "/api/v1/rewards/challenges", map[string]any{
		"name": "Save 20", "description": "d", "applies_to_all": true, "starts_on": "2026-06-15", "ends_on": "2026-06-30",
		"kind": "deposit_total", "amount_agorot": 2000, "bonus_agorot": 0,
	})
	if res.Status != http.StatusCreated {
		t.Fatalf("challenge: %d %s", res.Status, res.Body)
	}
	req := w.mustAsk(2000, "external")
	awards := func() int {
		var n int
		w.api.DB.QueryRow(`SELECT count(*) FROM awards WHERE challenge_id IS NOT NULL AND kid_id = $1`, w.kid.UserID).Scan(&n)
		return n
	}
	if awards() != 0 {
		t.Fatal("award before approval")
	}
	if res := w.approve(w.dad, req.ID, "", nil); res.Status != http.StatusCreated {
		t.Fatalf("approve: %d %s", res.Status, res.Body)
	}
	if awards() != 1 {
		t.Errorf("challenge awards after approve = %d, want 1", awards())
	}
}

func TestApprove_CountsForStreakMinimumAndCapsLikeAnyDeposit(t *testing.T) {
	w := newDepositWorld(t, map[string]any{"monthly_cap_agorot": 10000, "total_cap_agorot": nil})
	req := w.mustAsk(1500, "pocket_money")
	deposited := func() int64 {
		var o overviewResponse
		get(t, w.dad, "/api/v1/overview", &o)
		return o.kid(t, w.kid.UserID).PocketMoneyDeposited
	}
	if deposited() != 0 {
		t.Fatal("pocket money counted before approval")
	}
	if res := w.approve(w.dad, req.ID, "", nil); res.Status != http.StatusCreated {
		t.Fatalf("approve: %d %s", res.Status, res.Body)
	}
	if deposited() != 1500 {
		t.Errorf("pocket_money_deposited = %d, want 1500", deposited())
	}
	opts := w.options(w.kid)
	if opts.Max == nil || *opts.Max != 8500 {
		t.Errorf("room after approval = %v, want 8500", opts.Max)
	}
}

func TestDecline_ReasonShownToTheKid(t *testing.T) {
	w := newDepositWorld(t, noCaps)
	first := w.mustAsk(500, "external")
	second := w.mustAsk(600, "external")
	res := w.decline(w.dad, first.ID, "  wrong amount  ")
	var out requestOut
	res.JSON(&out)
	if res.Status != http.StatusOK || out.Status != "declined" || out.DeclineReason != "wrong amount" ||
		out.DecidedBy == nil || *out.DecidedBy != w.dad.UserID || out.DecidedAt == nil || out.ApproveBy != nil {
		t.Fatalf("decline: %d %s", res.Status, res.Body)
	}
	declined := w.mustList(w.kid, w.kid.UserID, "?status=declined")
	if len(declined) != 1 || declined[0].DeclineReason != "wrong amount" {
		t.Errorf("kid's list = %+v", declined)
	}
	expectRefused(t, w.decline(w.dad, second.ID, strings.Repeat("x", 201)), http.StatusBadRequest, httpapi.CodeInvalidInput)
	if status, _ := w.requestRow(second.ID); status != "pending" {
		t.Errorf("too-long reason changed the request to %s", status)
	}
	if res := w.decline(w.dad, second.ID, nil); res.Status != http.StatusOK {
		t.Errorf("decline with no body: %d %s", res.Status, res.Body)
	}
	if n := w.auditCount("deposit_request.decline"); n != 2 {
		t.Errorf("decline audit rows = %d, want 2", n)
	}
	if n := w.entryCount(); n != 0 {
		t.Errorf("decline wrote %d entries", n)
	}
	if res := w.decline(w.dad, 999999, "x"); res.Status != http.StatusNotFound {
		t.Errorf("unknown request: %d", res.Status)
	}
}

func TestDecline_Twice_AndAfterApprove_Refused(t *testing.T) {
	w := newDepositWorld(t, noCaps)
	declined := w.mustAsk(500, "external")
	approved := w.mustAsk(600, "external")
	if res := w.decline(w.dad, declined.ID, "no"); res.Status != http.StatusOK {
		t.Fatalf("decline: %d %s", res.Status, res.Body)
	}
	expectRefused(t, w.decline(w.dad, declined.ID, "again"), http.StatusConflict, httpapi.CodeRequestNotPending)
	expectRefused(t, w.approve(w.dad, declined.ID, "", nil), http.StatusConflict, httpapi.CodeRequestNotPending)
	if res := w.approve(w.dad, approved.ID, "", nil); res.Status != http.StatusCreated {
		t.Fatalf("approve: %d %s", res.Status, res.Body)
	}
	expectRefused(t, w.decline(w.dad, approved.ID, "late"), http.StatusConflict, httpapi.CodeRequestNotPending)
}

func TestDecide_WorksWithTheFeatureOff(t *testing.T) {
	w := newDepositWorld(t, noCaps)
	toApprove := w.mustAsk(500, "external")
	toDecline := w.mustAsk(600, "external")
	w.exec(`UPDATE reward_settings SET requests_enabled = false WHERE kid_id IS NULL`)
	res := w.dad.Do("GET", "/api/v1/deposit-requests?status=pending", nil)
	var list []requestOut
	res.JSON(&list)
	if res.Status != http.StatusOK || len(list) != 2 {
		t.Fatalf("list with the feature off: %d %s", res.Status, res.Body)
	}
	if res := w.approve(w.dad, toApprove.ID, "", nil); res.Status != http.StatusCreated {
		t.Errorf("approve with the feature off: %d %s", res.Status, res.Body)
	}
	if res := w.decline(w.dad, toDecline.ID, "no"); res.Status != http.StatusOK {
		t.Errorf("decline with the feature off: %d %s", res.Status, res.Body)
	}
}

func TestParentList_Filters_AndHidesNothing(t *testing.T) {
	w := newDepositWorld(t, noCaps)
	ben := w.api.SeedKid("ben", kidPassword)
	benPlan := openPlan(t, w.dad, map[string]any{"kid_id": ben.UserID, "plan_type_id": w.plan["plan_type_id"], "name": "Kite"})
	oldest := w.mustAsk(100, "external")
	w.exec(`UPDATE deposit_requests SET created_at = created_at - interval '4 days' WHERE id = $1`, oldest.ID)
	cancelled := w.mustAsk(200, "external")
	w.cancel(w.kid, cancelled.ID)
	newest := w.mustAsk(300, "external")
	benRes := ben.Do("POST", "/api/v1/deposit-requests", map[string]any{"plan_id": planID(benPlan), "amount_agorot": 400, "source": "external"})
	if benRes.Status != http.StatusCreated {
		t.Fatalf("ben's request: %d %s", benRes.Status, benRes.Body)
	}
	var benReq requestOut
	benRes.JSON(&benReq)

	get := func(query string) []requestOut {
		res := w.dad.Do("GET", "/api/v1/deposit-requests"+query, nil)
		if res.Status != http.StatusOK {
			t.Fatalf("list %s: %d %s", query, res.Status, res.Body)
		}
		var out []requestOut
		res.JSON(&out)
		return out
	}
	pending := get("?status=pending")
	if len(pending) != 3 || pending[0].ID != oldest.ID || pending[1].ID != newest.ID || pending[2].ID != benReq.ID {
		t.Fatalf("pending (oldest first) = %+v", pending)
	}
	if pending[0].KidName != "noa" || pending[0].PlanName != "Bike" || pending[0].AgeDays != 4 ||
		pending[0].ApproveBy == nil || *pending[0].ApproveBy != "2026-06-30" || pending[2].KidName != "ben" || pending[2].PlanName != "Kite" {
		t.Errorf("first and last pending rows = %+v / %+v", pending[0], pending[2])
	}
	if got := get(fmt.Sprintf("?status=pending&kid_id=%d", ben.UserID)); len(got) != 1 || got[0].ID != benReq.ID {
		t.Errorf("kid filter = %+v", got)
	}
	if got := get(fmt.Sprintf("?plan_id=%d", w.planID())); len(got) != 2 {
		t.Errorf("plan filter (cancelled hidden unless asked for) = %+v", got)
	}
	if got := get("?status=cancelled"); len(got) != 1 || got[0].ID != cancelled.ID {
		t.Errorf("status=cancelled = %+v", got)
	}
	for _, q := range []string{"?status=bogus", "?kid_id=abc", "?plan_id=0"} {
		expectRefused(t, w.dad.Do("GET", "/api/v1/deposit-requests"+q, nil), http.StatusBadRequest, httpapi.CodeInvalidInput)
	}
}

func TestRequests_KidCannotApproveDeclineOrListAll(t *testing.T) {
	w := newDepositWorld(t, noCaps)
	req := w.mustAsk(500, "external")
	expectRefused(t, w.approve(w.kid, req.ID, "", nil), http.StatusForbidden, httpapi.CodeForbidden)
	expectRefused(t, w.decline(w.kid, req.ID, "no"), http.StatusForbidden, httpapi.CodeForbidden)
	expectRefused(t, w.kid.Do("GET", "/api/v1/deposit-requests", nil), http.StatusForbidden, httpapi.CodeForbidden)
	if status, _ := w.requestRow(req.ID); status != "pending" {
		t.Errorf("request = %s", status)
	}
}

// PendingRequestTotal must not depend on the expiry sweep having run.
func TestPendingRequestTotal_IgnoresRequestsOnEndedPlansWithoutTheSweep(t *testing.T) {
	w := newDepositWorld(t, noCaps)
	w.mustAsk(700, "external")
	today := calendar.Date{Year: 2026, Month: time.June, Day: 15}
	total, err := store.PendingRequestTotal(context.Background(), w.api.DB, w.planID(), today)
	if err != nil || total != 700 {
		t.Fatalf("total on an active plan = %d, %v", total, err)
	}
	w.exec(`UPDATE plans SET status = 'closed' WHERE id = $1`, w.planID())
	if total, err = store.PendingRequestTotal(context.Background(), w.api.DB, w.planID(), today); err != nil || total != 0 {
		t.Errorf("total on a closed plan = %d, %v; want 0", total, err)
	}
	w.exec(`UPDATE plans SET status = 'active' WHERE id = $1`, w.planID())
	later := calendar.Date{Year: 2027, Month: time.June, Day: 15}
	if total, err = store.PendingRequestTotal(context.Background(), w.api.DB, w.planID(), later); err != nil || total != 0 {
		t.Errorf("total on a matured plan = %d, %v; want 0", total, err)
	}
}
