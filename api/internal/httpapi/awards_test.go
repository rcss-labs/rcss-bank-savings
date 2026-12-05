package httpapi_test

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/testutil"
)

// awardsWorld is a parent, kid ann with one plan, and a 5000 monthly bonus limit.
type awardsWorld struct {
	api  *testutil.API
	dad  *testutil.Client
	ann  int64
	plan int64
}

func newAwardsWorld(t *testing.T) awardsWorld {
	t.Helper()
	api := testutil.NewAPI(t)
	w := awardsWorld{api: api, dad: api.SeedParent("dad", parentPassword)}
	w.ann = api.SeedKid("ann", kidPassword).UserID
	planType := createPlanType(t, w.dad, matrixPlanType("Free"))
	w.plan = int64(openPlan(t, w.dad, map[string]any{"kid_id": w.ann, "plan_type_id": planType["id"], "name": "Plan"})["id"].(float64))
	if _, err := api.DB.Exec(`UPDATE reward_settings SET monthly_bonus_limit_agorot = 5000 WHERE kid_id IS NULL`); err != nil {
		t.Fatal(err)
	}
	return w
}

func (w awardsWorld) bonusPath() string { return fmt.Sprintf("/api/v1/plans/%d/bonuses", w.plan) }

func (w awardsWorld) bonusRows(t *testing.T) int {
	t.Helper()
	var n int
	if err := w.api.DB.QueryRow(`SELECT count(*) FROM ledger_entries WHERE kind = 'bonus'`).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func TestManualBonus_SameIdempotencyKeyRecordsOnce(t *testing.T) {
	w := newAwardsWorld(t)
	body := map[string]any{"amount_agorot": 700, "note": "Great week"}
	first := doWithKey(w.api, w.dad, "POST", w.bonusPath(), testKey, body)
	second := doWithKey(w.api, w.dad, "POST", w.bonusPath(), testKey, body)
	if first.Code != http.StatusCreated || second.Code != http.StatusCreated {
		t.Fatalf("statuses %d, %d: %s / %s", first.Code, second.Code, first.Body, second.Body)
	}
	if first.Body.String() != second.Body.String() {
		t.Fatalf("replay body differs: %s vs %s", first.Body, second.Body)
	}
	if n := w.bonusRows(t); n != 1 {
		t.Fatalf("bonus entries = %d, want 1", n)
	}
}

func TestManualBonus_DryRunIgnoresTheKeyAndWritesNothing(t *testing.T) {
	w := newAwardsWorld(t)
	body := map[string]any{"amount_agorot": 700}
	for range 2 {
		res := doWithKey(w.api, w.dad, "POST", w.bonusPath()+"?dry_run=true", testKey, body)
		if res.Code != http.StatusOK {
			t.Fatalf("dry run: %d %s", res.Code, res.Body)
		}
	}
	if n := w.bonusRows(t); n != 0 {
		t.Fatalf("bonus entries = %d after dry runs, want 0", n)
	}
	// The same key is still free for a real request.
	if res := doWithKey(w.api, w.dad, "POST", w.bonusPath(), testKey, body); res.Code != http.StatusCreated {
		t.Fatalf("real request after dry runs: %d %s", res.Code, res.Body)
	}
}

func TestManualBonus_RejectsInvalidAmounts(t *testing.T) {
	w := newAwardsWorld(t)
	for _, amount := range []any{0, -1, 12.5, "12", int64(money.MaxAmount) + 1} {
		res := w.dad.Do("POST", w.bonusPath(), map[string]any{"amount_agorot": amount})
		if res.Status != http.StatusBadRequest || res.ErrorCode() != "invalid_input" {
			t.Errorf("amount %v: %d %s, want 400 invalid_input", amount, res.Status, res.Body)
		}
	}
	if n := w.bonusRows(t); n != 0 {
		t.Fatalf("bonus entries = %d, want 0", n)
	}
}

func TestManualBonus_OnMaturedPlanRefused(t *testing.T) {
	w := newAwardsWorld(t)
	w.api.Clock.Set(w.api.Clock.Now().AddDate(2, 0, 0))
	dad := w.api.LoginAs("dad", parentPassword) // the old session expired with the clock jump
	res := dad.Do("POST", w.bonusPath(), map[string]any{"amount_agorot": 100})
	if res.Status != http.StatusConflict || res.ErrorCode() != "plan_not_active" {
		t.Fatalf("matured plan: %d %s, want 409 plan_not_active", res.Status, res.Body)
	}
}

func TestAwardsAPI_ApproveDeclineAndList(t *testing.T) {
	w := newAwardsWorld(t)
	insert := func(achievementOffset int) int64 {
		var id int64
		err := w.api.DB.QueryRow(`INSERT INTO awards (kid_id, source_kind, achievement_id, title, recap_month, earned_on, bonus_agorot,
				status, waiting_reason, target_plan_id)
			VALUES ($1, 'achievement', (SELECT id FROM achievements ORDER BY id OFFSET $2 LIMIT 1), 'Saver', '2026-06-01', '2026-06-15',
				900, 'waiting', 'monthly_limit', $3) RETURNING id`, w.ann, achievementOffset, w.plan).Scan(&id)
		if err != nil {
			t.Fatal(err)
		}
		return id
	}
	approved, declined := insert(0), insert(1)

	list := w.dad.Do("GET", "/api/v1/rewards/awards?status=waiting&kid_id="+fmt.Sprint(w.ann), nil)
	var listed []map[string]any
	list.JSON(&listed)
	if list.Status != http.StatusOK || len(listed) != 2 {
		t.Fatalf("list: %d %s, want both waiting awards", list.Status, list.Body)
	}
	if res := w.dad.Do("GET", "/api/v1/rewards/awards?status=nonsense", nil); res.Status != http.StatusBadRequest {
		t.Fatalf("bad status filter: %d, want 400", res.Status)
	}

	res := w.dad.Do("POST", fmt.Sprintf("/api/v1/rewards/awards/%d/approve", approved), nil) // empty body: use the award's plan
	if res.Status != http.StatusOK {
		t.Fatalf("approve: %d %s", res.Status, res.Body)
	}
	if again := w.dad.Do("POST", fmt.Sprintf("/api/v1/rewards/awards/%d/approve", approved), nil); again.Status != http.StatusConflict || again.ErrorCode() != "award_not_waiting" {
		t.Fatalf("second approve: %d %s, want 409 award_not_waiting", again.Status, again.Body)
	}
	res = w.dad.Do("POST", fmt.Sprintf("/api/v1/rewards/awards/%d/decline", declined), nil)
	if res.Status != http.StatusOK {
		t.Fatalf("decline: %d %s", res.Status, res.Body)
	}
	if after := w.dad.Do("POST", fmt.Sprintf("/api/v1/rewards/awards/%d/approve", declined), nil); after.Status != http.StatusConflict || after.ErrorCode() != "award_not_waiting" {
		t.Fatalf("approve after decline: %d %s, want 409 award_not_waiting", after.Status, after.Body)
	}
	if n := w.bonusRows(t); n != 1 {
		t.Fatalf("bonus entries = %d, want 1 (the approved award)", n)
	}
	if res := w.dad.Do("POST", "/api/v1/rewards/awards/999999/approve", nil); res.Status != http.StatusNotFound {
		t.Fatalf("unknown award: %d, want 404", res.Status)
	}
	bad := w.dad.Do("POST", fmt.Sprintf("/api/v1/rewards/awards/%d/approve", approved), map[string]any{"plan_id": "x"})
	if bad.Status != http.StatusBadRequest {
		t.Fatalf("non-numeric plan_id: %d, want 400", bad.Status)
	}
}

func TestAwards_KidForbidden(t *testing.T) {
	w := newAwardsWorld(t)
	kid := w.api.LoginAs("ann", kidPassword)
	for _, route := range [][2]string{
		{"GET", "/api/v1/rewards/awards"},
		{"POST", "/api/v1/rewards/awards/1/approve"},
		{"POST", "/api/v1/rewards/awards/1/decline"},
		{"POST", w.bonusPath()},
	} {
		res := kid.Do(route[0], route[1], map[string]any{"amount_agorot": 100})
		if res.Status != http.StatusForbidden || res.ErrorCode() != "forbidden" {
			t.Errorf("%s %s as a kid: %d %s, want 403 forbidden", route[0], route[1], res.Status, res.Body)
		}
	}
	if n := w.bonusRows(t); n != 0 {
		t.Fatalf("bonus entries = %d after refused kid requests", n)
	}
}
