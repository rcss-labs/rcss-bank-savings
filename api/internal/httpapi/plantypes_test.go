package httpapi_test

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/testutil"
)

// validPlanType is a locked savings type with a bonus; tests tweak single fields.
func validPlanType() map[string]any {
	return map[string]any{
		"name": "Piggy", "description": "keep it safe",
		"accepts_pocket_money": true, "accepts_external": true, "accepts_rollover": false,
		"bonus_rate_bp": 3000, "bonus_months": 3, "base_rate_bp": 1000, "term_months": 12,
		"monthly_cap_agorot": 50000, "total_cap_agorot": 500000,
		"withdrawal_rule": "penalty", "penalty_months": 2, "tax_rate_bp": 2500, "is_goal": false,
	}
}

func createPlanType(t *testing.T, c *testutil.Client, body map[string]any) map[string]any {
	t.Helper()
	res := c.Do("POST", "/api/v1/plan-types", body)
	if res.Status != http.StatusCreated {
		t.Fatalf("create plan type: status %d body %s", res.Status, res.Body)
	}
	var out map[string]any
	res.JSON(&out)
	return out
}

func TestPlanType_CreateAndGet(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	created := createPlanType(t, dad, validPlanType())
	if created["offered"] != true {
		t.Fatalf("offered should default to true: %v", created)
	}
	id := int64(created["id"].(float64))
	res := dad.Do("GET", fmt.Sprintf("/api/v1/plan-types/%d", id), nil)
	if res.Status != 200 {
		t.Fatalf("get: %d %s", res.Status, res.Body)
	}
	var got map[string]any
	res.JSON(&got)
	for k, want := range validPlanType() {
		if fmt.Sprint(got[k]) != fmt.Sprint(want) {
			t.Errorf("%s = %v, want %v", k, got[k], want)
		}
	}
	var list []map[string]any
	res = dad.Do("GET", "/api/v1/plan-types", nil)
	res.JSON(&list)
	if res.Status != 200 || len(list) != 1 {
		t.Fatalf("list: %d %s", res.Status, res.Body)
	}
	if res := dad.Do("GET", "/api/v1/plan-types/999999", nil); res.Status != 404 || res.ErrorCode() != "not_found" {
		t.Fatalf("unknown id: %d %s", res.Status, res.Body)
	}
}

func TestPlanType_NullCapsMeanUncapped(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	body := validPlanType()
	body["monthly_cap_agorot"], body["total_cap_agorot"] = nil, nil
	created := createPlanType(t, dad, body)
	if created["monthly_cap_agorot"] != nil || created["total_cap_agorot"] != nil {
		t.Fatalf("caps should be null: %v", created)
	}
}

func TestPlanType_Validation(t *testing.T) {
	cases := []struct {
		name   string
		mutate func(m map[string]any)
		field  string
	}{
		{"empty name", func(m map[string]any) { m["name"] = "  " }, "name"},
		{"base rate negative", func(m map[string]any) { m["base_rate_bp"] = -1 }, "base_rate_bp"},
		{"base rate too high", func(m map[string]any) { m["base_rate_bp"] = 100001 }, "base_rate_bp"},
		{"bonus rate too high", func(m map[string]any) { m["bonus_rate_bp"] = 100001 }, "bonus_rate_bp"},
		{"tax rate too high", func(m map[string]any) { m["tax_rate_bp"] = 10001 }, "tax_rate_bp"},
		{"tax rate negative", func(m map[string]any) { m["tax_rate_bp"] = -1 }, "tax_rate_bp"},
		{"term zero", func(m map[string]any) { m["term_months"] = 0 }, "term_months"},
		{"term too long", func(m map[string]any) { m["term_months"] = 241 }, "term_months"},
		{"bonus months negative", func(m map[string]any) { m["bonus_months"] = -1 }, "bonus_months"},
		{"bonus months beyond term", func(m map[string]any) { m["bonus_months"] = 13 }, "bonus_months"},
		{"no source", func(m map[string]any) {
			m["accepts_pocket_money"], m["accepts_external"], m["accepts_rollover"] = false, false, false
		}, "accepts_"},
		{"monthly cap zero", func(m map[string]any) { m["monthly_cap_agorot"] = 0 }, "monthly_cap_agorot"},
		{"total cap above max", func(m map[string]any) { m["total_cap_agorot"] = 10_000_000_001 }, "total_cap_agorot"},
		{"monthly cap above total", func(m map[string]any) { m["monthly_cap_agorot"] = 500001 }, "monthly_cap_agorot"},
		{"penalty without months", func(m map[string]any) { m["penalty_months"] = 0 }, "penalty_months"},
		{"penalty months beyond term", func(m map[string]any) { m["penalty_months"] = 13 }, "penalty_months"},
		{"months with locked rule", func(m map[string]any) { m["withdrawal_rule"] = "locked" }, "penalty_months"},
		{"months with free rule", func(m map[string]any) { m["withdrawal_rule"] = "free" }, "penalty_months"},
		{"bonus rate negative", func(m map[string]any) { m["bonus_rate_bp"] = -1 }, "bonus_rate_bp"},
		{"total cap zero", func(m map[string]any) { m["total_cap_agorot"] = 0 }, "total_cap_agorot"},
		{"total cap negative", func(m map[string]any) { m["total_cap_agorot"] = -5 }, "total_cap_agorot"},
		{"penalty months negative", func(m map[string]any) { m["penalty_months"] = -1 }, "penalty_months"},
		{"description too long", func(m map[string]any) { m["description"] = strings.Repeat("x", 1001) }, "description"},
		{"unknown rule", func(m map[string]any) { m["withdrawal_rule"] = "maybe" }, "withdrawal_rule"},
	}
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			body := validPlanType()
			tc.mutate(body)
			res := dad.Do("POST", "/api/v1/plan-types", body)
			if res.Status != 400 || res.ErrorCode() != "invalid_input" {
				t.Fatalf("status %d body %s", res.Status, res.Body)
			}
			if !strings.Contains(string(res.Body), tc.field) {
				t.Fatalf("message should name %q: %s", tc.field, res.Body)
			}
		})
	}
}

func TestPlanType_PatchMergesAndRevalidates(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	created := createPlanType(t, dad, validPlanType())
	path := fmt.Sprintf("/api/v1/plan-types/%d", int64(created["id"].(float64)))

	res := dad.Do("PATCH", path, map[string]any{"offered": false, "total_cap_agorot": nil})
	if res.Status != 200 {
		t.Fatalf("patch: %d %s", res.Status, res.Body)
	}
	var got map[string]any
	res.JSON(&got)
	if got["offered"] != false || got["total_cap_agorot"] != nil || got["name"] != "Piggy" {
		t.Fatalf("unexpected merge: %v", got)
	}
	// The merged result is invalid (rule locked but penalty_months still 2).
	if res := dad.Do("PATCH", path, map[string]any{"withdrawal_rule": "locked"}); res.Status != 400 || res.ErrorCode() != "invalid_input" {
		t.Fatalf("invalid merge: %d %s", res.Status, res.Body)
	}
	if res := dad.Do("PATCH", "/api/v1/plan-types/999999", map[string]any{"offered": false}); res.Status != 404 {
		t.Fatalf("unknown id: %d", res.Status)
	}
}

func TestPlanType_PatchDoesNotAffectExistingPlans(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	kid := api.SeedKid("noa", "kid-pass-123")
	pt := createPlanType(t, dad, validPlanType())
	plan := openPlan(t, dad, map[string]any{"kid_id": kid.UserID, "plan_type_id": pt["id"], "name": "Saver"})

	typePath := fmt.Sprintf("/api/v1/plan-types/%d", int64(pt["id"].(float64)))
	if res := dad.Do("PATCH", typePath, map[string]any{"base_rate_bp": 5000, "tax_rate_bp": 0}); res.Status != 200 {
		t.Fatalf("patch type: %d %s", res.Status, res.Body)
	}
	var got map[string]any
	dad.Do("GET", planPath(plan), nil).JSON(&got)
	if got["base_rate_bp"] != float64(1000) || got["tax_rate_bp"] != float64(2500) {
		t.Fatalf("plan terms changed with its type: %v", got)
	}
}

func TestPlanType_KidForbidden(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	kid := api.SeedKid("noa", "kid-pass-123")
	created := createPlanType(t, dad, validPlanType())
	path := fmt.Sprintf("/api/v1/plan-types/%d", int64(created["id"].(float64)))
	for _, req := range []struct{ method, path string }{
		{"GET", "/api/v1/plan-types"}, {"POST", "/api/v1/plan-types"},
		{"GET", path}, {"PATCH", path},
	} {
		var body any
		if req.method == "POST" || req.method == "PATCH" {
			body = validPlanType()
		}
		if res := kid.Do(req.method, req.path, body); res.Status != 403 {
			t.Errorf("%s %s: status %d body %s", req.method, req.path, res.Status, res.Body)
		}
	}
}

func TestPlanType_ChangeIsAudited(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	created := createPlanType(t, dad, validPlanType())
	id := int64(created["id"].(float64))
	if res := dad.Do("PATCH", fmt.Sprintf("/api/v1/plan-types/%d", id), map[string]any{"offered": false}); res.Status != 200 {
		t.Fatalf("patch: %d %s", res.Status, res.Body)
	}
	rows, err := api.DB.Query(`SELECT actor_id, action FROM audit_log WHERE subject_type = 'plan_type' AND subject_id = $1 ORDER BY id`, id)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var actions []string
	for rows.Next() {
		var actor int64
		var action string
		if err := rows.Scan(&actor, &action); err != nil {
			t.Fatal(err)
		}
		if actor != dad.UserID {
			t.Errorf("actor %d, want %d", actor, dad.UserID)
		}
		actions = append(actions, action)
	}
	if strings.Join(actions, ",") != "plan_type.create,plan_type.update" {
		t.Fatalf("audit actions: %v", actions)
	}
}

func TestPlanType_AuditKeepsBeforeAndAfterCaps(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	created := createPlanType(t, dad, validPlanType())
	id := int64(created["id"].(float64))
	if res := dad.Do("PATCH", fmt.Sprintf("/api/v1/plan-types/%d", id), map[string]any{"monthly_cap_agorot": 40000}); res.Status != 200 {
		t.Fatalf("patch: %d %s", res.Status, res.Body)
	}
	var before, after float64
	err := api.DB.QueryRow(`SELECT (detail->'before'->>'monthly_cap_agorot')::float8, (detail->'after'->>'monthly_cap_agorot')::float8
		FROM audit_log WHERE action = 'plan_type.update' AND subject_id = $1`, id).Scan(&before, &after)
	if err != nil {
		t.Fatal(err)
	}
	if before != 50000 || after != 40000 {
		t.Fatalf("before %v after %v, want 50000 and 40000", before, after)
	}
}
