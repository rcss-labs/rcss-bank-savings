package httpapi_test

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/testutil"
)

const challengesPath = "/api/v1/rewards/challenges"

// challengeWorld has a parent, two kids, a plain plan and a goal plan for kid ann, and a plain plan for ben.
type challengeWorld struct {
	api                       *testutil.API
	dad                       *testutil.Client
	ann, ben                  int64
	annPlan, annGoal, benPlan int64
	dadID                     int64
}

func newChallengeWorld(t *testing.T) challengeWorld {
	t.Helper()
	api := testutil.NewAPI(t)
	w := challengeWorld{api: api, dad: api.SeedParent("dad", parentPassword)}
	w.dadID = w.dad.UserID
	w.ann = api.SeedKid("ann", kidPassword).UserID
	w.ben = api.SeedKid("ben", kidPassword).UserID
	plain := createPlanType(t, w.dad, matrixPlanType("Free"))
	goalType := matrixPlanType("Goal")
	goalType["is_goal"] = true
	goal := createPlanType(t, w.dad, goalType)
	open := func(kid int64, planType map[string]any, extra map[string]any) int64 {
		body := map[string]any{"kid_id": kid, "plan_type_id": planType["id"], "name": "Plan"}
		for k, v := range extra {
			body[k] = v
		}
		return int64(openPlan(t, w.dad, body)["id"].(float64))
	}
	w.annPlan = open(w.ann, plain, nil)
	w.annGoal = open(w.ann, goal, map[string]any{"goal_amount_agorot": 50000, "goal_name": "Bike"})
	w.benPlan = open(w.ben, plain, nil)
	return w
}

// challengeBody is a valid challenge of the given kind for kid ann; overrides replace or (with nil) remove fields.
func (w challengeWorld) challengeBody(kind string, overrides map[string]any) map[string]any {
	body := map[string]any{
		"name": "Save up", "description": "Put money aside", "applies_to_all": false, "kid_ids": []int64{w.ann},
		"starts_on": "2026-06-15", "ends_on": "2026-06-30", "kind": kind, "bonus_agorot": 500,
	}
	switch kind {
	case "deposit_total", "balance_at_least":
		body["amount_agorot"] = 10000
	case "goal_reached":
		body["condition_plan_id"] = w.annGoal
	}
	for k, v := range overrides {
		if v == nil {
			delete(body, k)
		} else {
			body[k] = v
		}
	}
	return body
}

func (w challengeWorld) create(t *testing.T, body map[string]any) map[string]any {
	t.Helper()
	res := w.dad.Do("POST", challengesPath, body)
	if res.Status != http.StatusCreated {
		t.Fatalf("create challenge: %d %s", res.Status, res.Body)
	}
	var out map[string]any
	res.JSON(&out)
	return out
}

func challengeURL(challenge map[string]any) string {
	return fmt.Sprintf("%s/%d", challengesPath, int64(challenge["id"].(float64)))
}

func TestChallenge_CreateEachKind(t *testing.T) {
	w := newChallengeWorld(t)
	for _, kind := range []string{"deposit_total", "no_withdrawals", "goal_reached", "balance_at_least", "parent_decides"} {
		t.Run(kind, func(t *testing.T) {
			got := w.create(t, w.challengeBody(kind, nil))
			if got["kind"] != kind || got["active"] != true || got["name"] != "Save up" {
				t.Errorf("created challenge = %v", got)
			}
			if ids, _ := got["kid_ids"].([]any); len(ids) != 1 || int64(ids[0].(float64)) != w.ann {
				t.Errorf("kid_ids = %v, want [%d]", got["kid_ids"], w.ann)
			}
		})
	}
	var list []map[string]any
	res := w.dad.Do("GET", challengesPath, nil)
	res.JSON(&list)
	if res.Status != http.StatusOK || len(list) != 5 {
		t.Errorf("list: %d, %d challenges, want 200 and 5", res.Status, len(list))
	}
}

func TestChallenge_AppliesToAllKids(t *testing.T) {
	w := newChallengeWorld(t)
	got := w.create(t, w.challengeBody("parent_decides", map[string]any{"applies_to_all": true, "kid_ids": nil}))
	if ids, _ := got["kid_ids"].([]any); got["applies_to_all"] != true || len(ids) != 0 {
		t.Errorf("created challenge = %v, want applies_to_all with no kid ids", got)
	}
}

func TestChallenge_ValidationByKind(t *testing.T) {
	w := newChallengeWorld(t)
	tooLong := func(n int) string { return strings.Repeat("x", n) }
	cases := map[string]struct {
		kind      string
		overrides map[string]any
	}{
		"deposit_total without amount":      {"deposit_total", map[string]any{"amount_agorot": nil}},
		"deposit_total zero amount":         {"deposit_total", map[string]any{"amount_agorot": 0}},
		"deposit_total unknown source":      {"deposit_total", map[string]any{"source": "bank"}},
		"no_withdrawals with amount":        {"no_withdrawals", map[string]any{"amount_agorot": 100}},
		"no_withdrawals with source":        {"no_withdrawals", map[string]any{"source": "external"}},
		"goal_reached with amount":          {"goal_reached", map[string]any{"amount_agorot": 100}},
		"goal_reached with source":          {"goal_reached", map[string]any{"source": "external"}},
		"goal_reached without plan":         {"goal_reached", map[string]any{"condition_plan_id": nil}},
		"balance_at_least without amount":   {"balance_at_least", map[string]any{"amount_agorot": nil}},
		"balance_at_least zero amount":      {"balance_at_least", map[string]any{"amount_agorot": 0}},
		"balance_at_least with source":      {"balance_at_least", map[string]any{"source": "external"}},
		"parent_decides with amount":        {"parent_decides", map[string]any{"amount_agorot": 100}},
		"parent_decides with source":        {"parent_decides", map[string]any{"source": "external"}},
		"parent_decides with condition":     {"parent_decides", map[string]any{"condition_plan_id": 1}},
		"unknown kind":                      {"streak", nil},
		"empty name":                        {"parent_decides", map[string]any{"name": "  "}},
		"name too long":                     {"parent_decides", map[string]any{"name": tooLong(101)}},
		"description too long":              {"parent_decides", map[string]any{"description": tooLong(501)}},
		"negative bonus":                    {"parent_decides", map[string]any{"bonus_agorot": -1}},
		"bonus above the maximum":           {"parent_decides", map[string]any{"bonus_agorot": 10_000_000_001}},
		"no kids and not applies to all":    {"parent_decides", map[string]any{"kid_ids": []int64{}}},
		"kids together with applies to all": {"parent_decides", map[string]any{"applies_to_all": true}},
		"parent as the kid":                 {"parent_decides", map[string]any{"kid_ids": []int64{w.dadID}}},
		"unknown kid":                       {"parent_decides", map[string]any{"kid_ids": []int64{1 << 40}}},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			res := w.dad.Do("POST", challengesPath, w.challengeBody(c.kind, c.overrides))
			if res.Status != http.StatusBadRequest || res.ErrorCode() != "invalid_input" {
				t.Errorf("want 400 invalid_input, got %d %s", res.Status, res.Body)
			}
		})
	}
	// boundary values are accepted
	for name, overrides := range map[string]map[string]any{
		"name of 100":        {"name": tooLong(100)},
		"description of 500": {"description": tooLong(500)},
		"maximum bonus":      {"bonus_agorot": 10_000_000_000},
	} {
		t.Run(name, func(t *testing.T) { w.create(t, w.challengeBody("parent_decides", overrides)) })
	}
}

func TestChallenge_DatesValidated(t *testing.T) {
	w := newChallengeWorld(t) // today is 2026-06-15
	for name, overrides := range map[string]map[string]any{
		"ends before it starts": {"starts_on": "2026-06-20", "ends_on": "2026-06-19"},
		"ends in the past":      {"starts_on": "2026-06-01", "ends_on": "2026-06-14"},
		"not a date":            {"starts_on": "soon"},
		"missing starts_on":     {"starts_on": nil},
		"missing ends_on":       {"ends_on": nil},
	} {
		t.Run(name, func(t *testing.T) {
			res := w.dad.Do("POST", challengesPath, w.challengeBody("parent_decides", overrides))
			if res.Status != http.StatusBadRequest || res.ErrorCode() != "invalid_input" {
				t.Errorf("want 400 invalid_input, got %d %s", res.Status, res.Body)
			}
		})
	}
	// on update the past is refused only when ends_on itself changes
	open := w.create(t, w.challengeBody("parent_decides", map[string]any{"starts_on": "2026-06-01", "ends_on": "2026-06-20"}))
	if res := w.dad.Do("PATCH", challengeURL(open), map[string]any{"ends_on": "2026-06-10"}); res.Status != http.StatusBadRequest {
		t.Errorf("moving ends_on into the past: want 400, got %d %s", res.Status, res.Body)
	}
	if _, err := w.api.DB.Exec(`UPDATE challenges SET ends_on = '2026-06-10' WHERE id = $1`, int64(open["id"].(float64))); err != nil {
		t.Fatal(err)
	}
	if res := w.dad.Do("PATCH", challengeURL(open), map[string]any{"name": "Still editable"}); res.Status != http.StatusOK {
		t.Errorf("rename after the end date: want 200, got %d %s", res.Status, res.Body)
	}
	w.create(t, w.challengeBody("parent_decides", map[string]any{"starts_on": "2026-06-01", "ends_on": "2026-06-15"})) // ends today
	w.create(t, w.challengeBody("parent_decides", map[string]any{"starts_on": "2026-06-20", "ends_on": "2026-06-20"})) // one day, in the future
}

func TestChallenge_PlanMustBelongToTheOnlyKid(t *testing.T) {
	w := newChallengeWorld(t)
	for _, field := range []string{"condition_plan_id", "bonus_plan_id"} {
		kind := "balance_at_least"
		t.Run(field, func(t *testing.T) {
			bad := map[string]map[string]any{
				"another kid's plan":  {field: w.benPlan},
				"unknown plan":        {field: 999999},
				"applies to all kids": {field: w.annPlan, "applies_to_all": true, "kid_ids": nil},
				"two kids":            {field: w.annPlan, "kid_ids": []int64{w.ann, w.ben}},
			}
			for name, overrides := range bad {
				res := w.dad.Do("POST", challengesPath, w.challengeBody(kind, overrides))
				if res.Status != http.StatusBadRequest || res.ErrorCode() != "invalid_input" {
					t.Errorf("%s: want 400 invalid_input, got %d %s", name, res.Status, res.Body)
				}
			}
			got := w.create(t, w.challengeBody(kind, map[string]any{field: w.annPlan}))
			if int64(got[field].(float64)) != w.annPlan {
				t.Errorf("%s = %v, want %d", field, got[field], w.annPlan)
			}
		})
	}
}

func TestChallenge_GoalKindNeedsGoalPlan(t *testing.T) {
	w := newChallengeWorld(t)
	res := w.dad.Do("POST", challengesPath, w.challengeBody("goal_reached", map[string]any{"condition_plan_id": w.annPlan}))
	if res.Status != http.StatusBadRequest || res.ErrorCode() != "invalid_input" {
		t.Errorf("plain plan: want 400 invalid_input, got %d %s", res.Status, res.Body)
	}
	w.create(t, w.challengeBody("goal_reached", nil)) // the goal plan is accepted
}

func TestChallenge_ZeroBonusAllowed(t *testing.T) {
	w := newChallengeWorld(t)
	got := w.create(t, w.challengeBody("parent_decides", map[string]any{"bonus_agorot": 0}))
	if got["bonus_agorot"] != float64(0) {
		t.Errorf("bonus_agorot = %v, want 0", got["bonus_agorot"])
	}
}

func TestChallenge_TermsLockedAfterFirstAward(t *testing.T) {
	w := newChallengeWorld(t)
	challenge := w.create(t, w.challengeBody("balance_at_least", map[string]any{"condition_plan_id": w.annPlan}))
	url := challengeURL(challenge)

	// before any award every term can change
	if res := w.dad.Do("PATCH", url, map[string]any{"amount_agorot": 20000}); res.Status != http.StatusOK {
		t.Fatalf("patch before an award: %d %s", res.Status, res.Body)
	}
	if _, err := w.api.DB.Exec(`INSERT INTO awards (kid_id, source_kind, challenge_id, title, recap_month, earned_on, bonus_agorot, status)
		VALUES ($1, 'challenge', $2, 'Save up', '2026-06-01', '2026-06-20', 0, 'no_bonus')`, w.ann, int64(challenge["id"].(float64))); err != nil {
		t.Fatal(err)
	}

	locked := map[string]map[string]any{
		"kind":           {"kind": "parent_decides", "amount_agorot": nil, "condition_plan_id": nil},
		"starts_on":      {"starts_on": "2026-06-16"},
		"ends_on":        {"ends_on": "2026-07-31"},
		"amount":         {"amount_agorot": 30000},
		"condition plan": {"condition_plan_id": nil},
		"bonus plan":     {"bonus_plan_id": w.annPlan},
	}
	for name, patch := range locked {
		res := w.dad.Do("PATCH", url, patch)
		if res.Status != http.StatusConflict || res.ErrorCode() != "conflict" {
			t.Errorf("changing %s: want 409 conflict, got %d %s", name, res.Status, res.Body)
		}
	}
	deposits := w.create(t, w.challengeBody("deposit_total", map[string]any{"source": "external"}))
	if _, err := w.api.DB.Exec(`INSERT INTO awards (kid_id, source_kind, challenge_id, title, recap_month, earned_on, bonus_agorot, status)
		VALUES ($1, 'challenge', $2, 'Save up', '2026-06-01', '2026-06-20', 0, 'no_bonus')`, w.ann, int64(deposits["id"].(float64))); err != nil {
		t.Fatal(err)
	}
	if res := w.dad.Do("PATCH", challengeURL(deposits), map[string]any{"source": "pocket_money"}); res.Status != http.StatusConflict {
		t.Errorf("changing source: want 409 conflict, got %d %s", res.Status, res.Body)
	}
	res := w.dad.Do("PATCH", url, map[string]any{"name": "Renamed", "description": "New text", "bonus_agorot": 900, "active": false, "amount_agorot": 20000})
	var got map[string]any
	res.JSON(&got)
	if res.Status != http.StatusOK || got["name"] != "Renamed" || got["description"] != "New text" || got["bonus_agorot"] != float64(900) || got["active"] != false {
		t.Errorf("editable fields: %d %s", res.Status, res.Body)
	}
}

func TestChallenge_PatchRevalidatesAndMissingIsNotFound(t *testing.T) {
	w := newChallengeWorld(t)
	challenge := w.create(t, w.challengeBody("deposit_total", nil))
	if res := w.dad.Do("PATCH", challengeURL(challenge), map[string]any{"kind": "parent_decides"}); res.Status != http.StatusBadRequest {
		t.Errorf("kind switch leaving an amount behind: want 400, got %d %s", res.Status, res.Body)
	}
	if res := w.dad.Do("PATCH", challengeURL(challenge), map[string]any{"ends_on": "2026-06-01"}); res.Status != http.StatusBadRequest {
		t.Errorf("ends before it starts: want 400, got %d %s", res.Status, res.Body)
	}
	if res := w.dad.Do("PATCH", challengesPath+"/999999", map[string]any{"name": "x"}); res.Status != http.StatusNotFound {
		t.Errorf("unknown id: want 404, got %d", res.Status)
	}
}

func TestChallenge_DeleteIsSoft(t *testing.T) {
	w := newChallengeWorld(t)
	challenge := w.create(t, w.challengeBody("parent_decides", nil))
	url := challengeURL(challenge)
	if res := w.dad.Do("DELETE", url, nil); res.Status != http.StatusNoContent {
		t.Fatalf("delete: %d %s", res.Status, res.Body)
	}
	var list []map[string]any
	w.dad.Do("GET", challengesPath, nil).JSON(&list)
	if len(list) != 0 {
		t.Errorf("deleted challenge still listed: %v", list)
	}
	var rows int
	if err := w.api.DB.QueryRow(`SELECT count(*) FROM challenges WHERE deleted_at IS NOT NULL`).Scan(&rows); err != nil || rows != 1 {
		t.Errorf("soft-deleted rows = %d (%v), want 1", rows, err)
	}
	if res := w.dad.Do("DELETE", url, nil); res.Status != http.StatusNotFound {
		t.Errorf("second delete: want 404, got %d", res.Status)
	}
	if res := w.dad.Do("PATCH", url, map[string]any{"name": "x"}); res.Status != http.StatusNotFound {
		t.Errorf("patch after delete: want 404, got %d", res.Status)
	}
}

func TestChallenge_KidForbidden(t *testing.T) {
	w := newChallengeWorld(t)
	challenge := w.create(t, w.challengeBody("parent_decides", nil))
	kid := w.api.LoginAs("ann", kidPassword)
	for _, call := range []struct {
		method, path string
		body         any
	}{
		{"GET", challengesPath, nil},
		{"POST", challengesPath, w.challengeBody("parent_decides", nil)},
		{"PATCH", challengeURL(challenge), map[string]any{"name": "x"}},
		{"DELETE", challengeURL(challenge), nil},
	} {
		res := kid.Do(call.method, call.path, call.body)
		if res.Status != http.StatusForbidden || res.ErrorCode() != "forbidden" {
			t.Errorf("%s %s as a kid: want 403 forbidden, got %d %s", call.method, call.path, res.Status, res.Body)
		}
	}
}

func TestChallenge_ChangesAreAudited(t *testing.T) {
	w := newChallengeWorld(t)
	challenge := w.create(t, w.challengeBody("parent_decides", nil))
	id := int64(challenge["id"].(float64))
	w.dad.Do("PATCH", challengeURL(challenge), map[string]any{"name": "Renamed"})
	w.dad.Do("DELETE", challengeURL(challenge), nil)
	rows, err := w.api.DB.Query(`SELECT action FROM audit_log WHERE subject_type = 'challenge' AND subject_id = $1 AND actor_id IS NOT NULL ORDER BY id`, id)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var actions []string
	for rows.Next() {
		var action string
		if err := rows.Scan(&action); err != nil {
			t.Fatal(err)
		}
		actions = append(actions, action)
	}
	if got, want := strings.Join(actions, ","), "challenge.create,challenge.update,challenge.delete"; got != want {
		t.Errorf("audit actions = %q, want %q", got, want)
	}
}

func TestChallenge_PlansMustBeActive(t *testing.T) {
	w := newChallengeWorld(t)
	if _, err := w.api.DB.Exec(`UPDATE plans SET status = 'closed' WHERE id = $1`, w.annPlan); err != nil {
		t.Fatal(err)
	}
	for _, field := range []string{"condition_plan_id", "bonus_plan_id"} {
		res := w.dad.Do("POST", challengesPath, w.challengeBody("balance_at_least", map[string]any{field: w.annPlan}))
		if res.Status != http.StatusBadRequest || res.ErrorCode() != "invalid_input" {
			t.Errorf("%s on an inactive plan: want 400 invalid_input, got %d %s", field, res.Status, res.Body)
		}
	}
}

func TestChallenge_InactiveKidAlreadyListedCanStay(t *testing.T) {
	w := newChallengeWorld(t)
	challenge := w.create(t, w.challengeBody("parent_decides", map[string]any{"kid_ids": []int64{w.ann, w.ben}}))
	if _, err := w.api.DB.Exec(`UPDATE users SET active = false WHERE id = $1`, w.ann); err != nil {
		t.Fatal(err)
	}
	if res := w.dad.Do("PATCH", challengeURL(challenge), map[string]any{"active": false}); res.Status != http.StatusOK {
		t.Errorf("deactivating the challenge with an inactive kid listed: want 200, got %d %s", res.Status, res.Body)
	}
	if res := w.dad.Do("PATCH", challengeURL(challenge), map[string]any{"kid_ids": []int64{w.ann, w.ben, w.dadID}}); res.Status != http.StatusBadRequest {
		t.Errorf("adding a non-kid: want 400, got %d %s", res.Status, res.Body)
	}
}

func (w challengeWorld) complete(challengeID, kidID int64) *testutil.Response {
	return w.dad.Do("POST", fmt.Sprintf("%s/%d/completions", challengesPath, challengeID), map[string]any{"kid_id": kidID})
}

func TestChallenge_CompleteByParent(t *testing.T) {
	w := newChallengeWorld(t)
	decides := w.create(t, w.challengeBody("parent_decides", map[string]any{"applies_to_all": true, "kid_ids": nil}))
	id := int64(decides["id"].(float64))
	res := w.complete(id, w.ann)
	if res.Status != http.StatusCreated {
		t.Fatalf("complete: %d %s", res.Status, res.Body)
	}
	var award map[string]any
	res.JSON(&award)
	if award["source_kind"] != "challenge" || int64(award["kid_id"].(float64)) != w.ann || award["bonus_agorot"].(float64) != 500 {
		t.Errorf("award = %v, want a challenge award of 500 for ann", award)
	}
	again := w.complete(id, w.ann)
	if again.Status != http.StatusConflict || again.ErrorCode() != "already_awarded" {
		t.Errorf("second completion: want 409 already_awarded, got %d %s", again.Status, again.Body)
	}
	other := w.complete(id, w.ben) // another kid is a separate award
	if other.Status != http.StatusCreated {
		t.Errorf("completion for ben: want 201, got %d %s", other.Status, other.Body)
	}
	plain := w.create(t, w.challengeBody("no_withdrawals", nil))
	if res := w.complete(int64(plain["id"].(float64)), w.ann); res.Status != http.StatusConflict || res.ErrorCode() != "conflict" {
		t.Errorf("completing a no_withdrawals challenge: want 409 conflict, got %d %s", res.Status, res.Body)
	}
	if res := w.complete(999999, w.ann); res.Status != http.StatusNotFound {
		t.Errorf("unknown challenge: want 404, got %d", res.Status)
	}
	if res := w.dad.Do("POST", fmt.Sprintf("%s/%d/completions", challengesPath, id), map[string]any{}); res.Status != http.StatusBadRequest {
		t.Errorf("missing kid_id: want 400, got %d", res.Status)
	}
}

func TestMarkCompleted_KidForbidden(t *testing.T) {
	w := newChallengeWorld(t)
	challenge := w.create(t, w.challengeBody("parent_decides", nil))
	kid := w.api.LoginAs("ann", kidPassword)
	res := kid.Do("POST", challengeURL(challenge)+"/completions", map[string]any{"kid_id": w.ann})
	if res.Status != http.StatusForbidden || res.ErrorCode() != "forbidden" {
		t.Errorf("kid completing: want 403 forbidden, got %d %s", res.Status, res.Body)
	}
}

func TestChallenge_CompleteRefusals(t *testing.T) {
	w := newChallengeWorld(t)
	forAnn := w.create(t, w.challengeBody("parent_decides", nil))
	id := int64(forAnn["id"].(float64))
	if res := w.complete(id, 999999); res.Status != http.StatusBadRequest {
		t.Errorf("unknown kid: want 400, got %d %s", res.Status, res.Body)
	}
	if res := w.complete(id, w.ben); res.Status != http.StatusConflict || res.ErrorCode() != "conflict" {
		t.Errorf("kid not on the challenge: want 409 conflict, got %d %s", res.Status, res.Body)
	}
}

// everyMonthBody is a requests_every_month challenge over July and August 2026 for kid ann.
func (w challengeWorld) everyMonthBody(overrides map[string]any) map[string]any {
	body := w.challengeBody("requests_every_month", map[string]any{"starts_on": "2026-07-01", "ends_on": "2026-08-31", "day_of_month": 20})
	for k, v := range overrides {
		if v == nil {
			delete(body, k)
		} else {
			body[k] = v
		}
	}
	return body
}

func TestChallenge_CreateRequestsEveryMonth(t *testing.T) {
	w := newChallengeWorld(t)
	got := w.create(t, w.everyMonthBody(nil))
	if got["kind"] != "requests_every_month" || got["day_of_month"] != float64(20) {
		t.Fatalf("created = %v, want requests_every_month with day_of_month 20", got)
	}
}

func TestChallenge_RequestsEveryMonthNeedsAFullMonth(t *testing.T) {
	w := newChallengeWorld(t)
	const message = "the period must include at least one full calendar month"
	for name, period := range map[string][2]string{
		"starts on the 2nd, ends on the 31st": {"2026-07-02", "2026-07-31"},
		"straddles two partial months":        {"2026-07-15", "2026-08-14"},
	} {
		t.Run(name, func(t *testing.T) {
			res := w.dad.Do("POST", challengesPath, w.everyMonthBody(map[string]any{"starts_on": period[0], "ends_on": period[1]}))
			if res.Status != http.StatusBadRequest || res.ErrorCode() != "invalid_input" || !strings.Contains(string(res.Body), message) {
				t.Fatalf("want 400 invalid_input with %q, got %d %s", message, res.Status, res.Body)
			}
		})
	}
	valid := w.create(t, w.everyMonthBody(map[string]any{"starts_on": "2026-07-15", "ends_on": "2026-09-10"}))
	res := w.dad.Do("PATCH", challengeURL(valid), map[string]any{"ends_on": "2026-07-20"})
	if res.Status != http.StatusBadRequest || res.ErrorCode() != "invalid_input" || !strings.Contains(string(res.Body), message) {
		t.Fatalf("shorten to no full month: want 400 invalid_input with %q, got %d %s", message, res.Status, res.Body)
	}
}

func TestChallenge_RequestsEveryMonthValidation(t *testing.T) {
	w := newChallengeWorld(t)
	cases := map[string]struct {
		kind      string
		overrides map[string]any
	}{
		"no day":                 {"requests_every_month", map[string]any{"day_of_month": nil}},
		"day zero":               {"requests_every_month", map[string]any{"day_of_month": 0}},
		"day 29":                 {"requests_every_month", map[string]any{"day_of_month": 29}},
		"with an amount":         {"requests_every_month", map[string]any{"amount_agorot": 100}},
		"with a source":          {"requests_every_month", map[string]any{"source": "external"}},
		"with a condition plan":  {"requests_every_month", map[string]any{"condition_plan_id": w.annGoal}},
		"deposit_total with day": {"deposit_total", map[string]any{"day_of_month": 20}},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			body := w.challengeBody(c.kind, map[string]any{"starts_on": "2026-07-01", "ends_on": "2026-08-31", "day_of_month": 20})
			for k, v := range c.overrides {
				if v == nil {
					delete(body, k)
				} else {
					body[k] = v
				}
			}
			res := w.dad.Do("POST", challengesPath, body)
			if res.Status != http.StatusBadRequest || res.ErrorCode() != "invalid_input" {
				t.Fatalf("want 400 invalid_input, got %d %s", res.Status, res.Body)
			}
		})
	}
}

func TestChallenge_DayOfMonthLockedAfterFirstAward(t *testing.T) {
	w := newChallengeWorld(t)
	challenge := w.create(t, w.everyMonthBody(nil))
	if _, err := w.api.DB.Exec(`INSERT INTO awards (kid_id, source_kind, challenge_id, title, recap_month, earned_on, bonus_agorot, status)
		VALUES ($1, 'challenge', $2, 'Save up', '2026-07-01', '2026-07-20', 0, 'no_bonus')`, w.ann, int64(challenge["id"].(float64))); err != nil {
		t.Fatal(err)
	}
	if res := w.dad.Do("PATCH", challengeURL(challenge), map[string]any{"day_of_month": 21}); res.Status != http.StatusConflict || res.ErrorCode() != "conflict" {
		t.Fatalf("change day after award: want 409 conflict, got %d %s", res.Status, res.Body)
	}
	if res := w.dad.Do("PATCH", challengeURL(challenge), map[string]any{"name": "Renamed", "day_of_month": 20}); res.Status != http.StatusOK {
		t.Fatalf("edit name and resend day after award: %d %s", res.Status, res.Body)
	}
}

func TestChallenge_SameIdempotencyKeyCreatesOnce(t *testing.T) {
	w := newChallengeWorld(t)
	assertRepeatSafeCreate(t, w.api, w.dad, challengesPath,
		w.challengeBody("deposit_total", nil), w.challengeBody("deposit_total", map[string]any{"bonus_agorot": 900}), "challenges")
}
