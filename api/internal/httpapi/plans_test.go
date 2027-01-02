package httpapi_test

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/testutil"
)

func setToday(t *testing.T, api *testutil.API, year int, month time.Month, day int) {
	t.Helper()
	loc, err := time.LoadLocation("Asia/Jerusalem")
	if err != nil {
		t.Fatal(err)
	}
	api.Clock.Set(time.Date(year, month, day, 9, 0, 0, 0, loc))
}

func openPlan(t *testing.T, parent *testutil.Client, body map[string]any) map[string]any {
	t.Helper()
	res := parent.Do("POST", "/api/v1/plans", body)
	if res.Status != http.StatusCreated {
		t.Fatalf("open plan: status %d body %s", res.Status, res.Body)
	}
	var out map[string]any
	res.JSON(&out)
	return out
}

func planPath(plan map[string]any) string {
	return fmt.Sprintf("/api/v1/plans/%d", int64(plan["id"].(float64)))
}

func TestOpenPlan_SnapshotsTermsAndDates(t *testing.T) {
	api := testutil.NewAPI(t)
	setToday(t, api, 2026, time.December, 4) // before sign-in so sessions stay valid
	dad := api.SeedParent("dad", parentPassword)
	kid := api.SeedKid("noa", kidPassword)
	body := validPlanType()
	body["bonus_months"], body["term_months"] = 6, 12
	pt := createPlanType(t, dad, body)

	plan := openPlan(t, dad, map[string]any{"kid_id": kid.UserID, "plan_type_id": pt["id"], "name": "Bike"})
	want := map[string]any{
		"opened_on": "2026-12-04", "bonus_until": "2027-06-04", "matures_on": "2027-12-04",
		"status": "active", "name": "Bike", "base_rate_bp": float64(1000), "tax_rate_bp": float64(2500),
		"monthly_cap_agorot": float64(50000), "withdrawal_rule": "penalty",
	}
	for k, v := range want {
		if plan[k] != v {
			t.Errorf("%s = %v, want %v", k, plan[k], v)
		}
	}
	rows, err := api.DB.Query(`SELECT action FROM audit_log WHERE subject_type = 'plan' AND subject_id = $1`, int64(plan["id"].(float64)))
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	if !rows.Next() {
		t.Fatal("opening a plan should write an audit row")
	}
}

func TestOpenPlan_EndOfMonthClamp(t *testing.T) {
	api := testutil.NewAPI(t)
	setToday(t, api, 2027, time.January, 31)
	dad := api.SeedParent("dad", parentPassword)
	kid := api.SeedKid("noa", kidPassword)
	body := validPlanType()
	body["term_months"], body["bonus_months"], body["penalty_months"] = 1, 0, 1
	pt := createPlanType(t, dad, body)
	plan := openPlan(t, dad, map[string]any{"kid_id": kid.UserID, "plan_type_id": pt["id"], "name": "Short"})
	if plan["matures_on"] != "2027-02-28" {
		t.Fatalf("matures_on = %v", plan["matures_on"])
	}
}

func TestOpenPlan_OverridesAreValidated(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	kid := api.SeedKid("noa", kidPassword)
	pt := createPlanType(t, dad, validPlanType())

	override := validPlanType()
	delete(override, "name")
	delete(override, "description")
	override["base_rate_bp"] = 2000
	override["term_months"], override["bonus_months"], override["penalty_months"] = 24, 0, 1
	plan := openPlan(t, dad, map[string]any{"kid_id": kid.UserID, "plan_type_id": pt["id"], "name": "Custom", "term_overrides": override})
	if plan["base_rate_bp"] != float64(2000) || plan["term_months"] != float64(24) {
		t.Fatalf("override not applied: %v", plan)
	}
	// The plan type itself is untouched.
	var got map[string]any
	dad.Do("GET", fmt.Sprintf("/api/v1/plan-types/%d", int64(pt["id"].(float64))), nil).JSON(&got)
	if got["base_rate_bp"] != float64(1000) {
		t.Fatalf("type changed: %v", got)
	}

	override["base_rate_bp"] = -5
	res := dad.Do("POST", "/api/v1/plans", map[string]any{"kid_id": kid.UserID, "plan_type_id": pt["id"], "name": "Bad", "term_overrides": override})
	if res.Status != 400 || res.ErrorCode() != "invalid_input" || !strings.Contains(string(res.Body), "base_rate_bp") {
		t.Fatalf("invalid override: %d %s", res.Status, res.Body)
	}
}

func TestOpenPlan_NotOfferedTypeRefused(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	kid := api.SeedKid("noa", kidPassword)
	body := validPlanType()
	body["offered"] = false
	pt := createPlanType(t, dad, body)
	res := dad.Do("POST", "/api/v1/plans", map[string]any{"kid_id": kid.UserID, "plan_type_id": pt["id"], "name": "X"})
	if res.Status != 409 || res.ErrorCode() != "plan_type_not_offered" {
		t.Fatalf("status %d body %s", res.Status, res.Body)
	}
}

func TestOpenPlan_RefusesBadKidAndType(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	kid := api.SeedKid("noa", kidPassword)
	pt := createPlanType(t, dad, validPlanType())
	for name, body := range map[string]map[string]any{
		"parent as kid": {"kid_id": dad.UserID, "plan_type_id": pt["id"], "name": "X"},
		"unknown kid":   {"kid_id": 99999, "plan_type_id": pt["id"], "name": "X"},
		"empty name":    {"kid_id": kid.UserID, "plan_type_id": pt["id"], "name": " "},
	} {
		if res := dad.Do("POST", "/api/v1/plans", body); res.Status != 400 || res.ErrorCode() != "invalid_input" {
			t.Errorf("%s: %d %s", name, res.Status, res.Body)
		}
	}
	if res := dad.Do("POST", "/api/v1/plans", map[string]any{"kid_id": kid.UserID, "plan_type_id": 99999, "name": "X"}); res.Status != 404 {
		t.Errorf("unknown type: %d %s", res.Status, res.Body)
	}
	if res := dad.Do("PATCH", fmt.Sprintf("/api/v1/users/%d", kid.UserID), map[string]any{"active": false}); res.Status != 200 {
		t.Fatalf("deactivate: %d %s", res.Status, res.Body)
	}
	if res := dad.Do("POST", "/api/v1/plans", map[string]any{"kid_id": kid.UserID, "plan_type_id": pt["id"], "name": "X"}); res.Status != 400 {
		t.Errorf("inactive kid: %d %s", res.Status, res.Body)
	}
}

func TestOpenPlan_GoalRules(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	kid := api.SeedKid("noa", kidPassword)
	plain := createPlanType(t, dad, validPlanType())
	goalBody := validPlanType()
	goalBody["is_goal"] = true
	goal := createPlanType(t, dad, goalBody)

	open := func(pt map[string]any, extra map[string]any) *testutil.Response {
		body := map[string]any{"kid_id": kid.UserID, "plan_type_id": pt["id"], "name": "P"}
		for k, v := range extra {
			body[k] = v
		}
		return dad.Do("POST", "/api/v1/plans", body)
	}
	for name, res := range map[string]*testutil.Response{
		"goal name on plain plan":   open(plain, map[string]any{"goal_name": "Bike"}),
		"goal amount on plain plan": open(plain, map[string]any{"goal_amount_agorot": 1000}),
		"goal plan without amount":  open(goal, nil),
		"goal amount zero":          open(goal, map[string]any{"goal_amount_agorot": 0}),
		"goal amount too large":     open(goal, map[string]any{"goal_amount_agorot": 10_000_000_001}),
		"empty goal name":           open(goal, map[string]any{"goal_amount_agorot": 1000, "goal_name": " "}),
	} {
		if res.Status != 400 || res.ErrorCode() != "invalid_input" {
			t.Errorf("%s: %d %s", name, res.Status, res.Body)
		}
	}
	if res := open(goal, map[string]any{"goal_amount_agorot": 1000, "goal_name": "Bike"}); res.Status != 201 {
		t.Errorf("valid goal: %d %s", res.Status, res.Body)
	}
	if res := open(goal, map[string]any{"goal_amount_agorot": 1000}); res.Status != 201 {
		t.Errorf("goal without name: %d %s", res.Status, res.Body)
	}
	if res := open(plain, nil); res.Status != 201 {
		t.Errorf("plain: %d %s", res.Status, res.Body)
	}
}

func TestPlan_TermsImmutable(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	kid := api.SeedKid("noa", kidPassword)
	goalBody := validPlanType()
	goalBody["is_goal"] = true
	pt := createPlanType(t, dad, goalBody)
	plan := openPlan(t, dad, map[string]any{"kid_id": kid.UserID, "plan_type_id": pt["id"], "name": "Old", "goal_name": "Bike", "goal_amount_agorot": 5000})
	path := planPath(plan)

	for _, field := range []string{"base_rate_bp", "term_months", "tax_rate_bp", "status", "kid_id", "matures_on", "is_goal", "bogus"} {
		if res := dad.Do("PATCH", path, map[string]any{field: 1}); res.Status != 400 || res.ErrorCode() != "invalid_input" {
			t.Errorf("patch %s: %d %s", field, res.Status, res.Body)
		}
	}
	res := dad.Do("PATCH", path, map[string]any{"name": "New", "goal_name": "Car", "goal_amount_agorot": 9000})
	if res.Status != 200 {
		t.Fatalf("patch: %d %s", res.Status, res.Body)
	}
	var got map[string]any
	res.JSON(&got)
	if got["name"] != "New" || got["goal_name"] != "Car" || got["goal_amount_agorot"] != float64(9000) || got["base_rate_bp"] != float64(1000) {
		t.Fatalf("unexpected: %v", got)
	}
	if res := dad.Do("PATCH", path, map[string]any{"goal_amount_agorot": 0}); res.Status != 400 {
		t.Errorf("goal amount zero: %d %s", res.Status, res.Body)
	}
	if res := dad.Do("PATCH", planPath(map[string]any{"id": float64(99999)}), map[string]any{"name": "x"}); res.Status != 404 {
		t.Errorf("unknown plan: %d", res.Status)
	}
	var before, after string
	err := api.DB.QueryRow(`SELECT detail::text FROM audit_log WHERE action = 'plan.update' AND subject_id = $1`, int64(plan["id"].(float64))).Scan(&after)
	if err != nil || !strings.Contains(after, "Old") || !strings.Contains(after, "New") {
		t.Fatalf("audit before/after missing: %v %s %s", err, before, after)
	}

	// Goal fields on a non-goal plan are refused on patch too.
	plain := openPlan(t, dad, map[string]any{"kid_id": kid.UserID, "plan_type_id": createPlanType(t, dad, validPlanType())["id"], "name": "Plain"})
	if res := dad.Do("PATCH", planPath(plain), map[string]any{"goal_name": "x"}); res.Status != 400 {
		t.Errorf("goal field on plain plan: %d %s", res.Status, res.Body)
	}
}

func TestPlan_KidSeesOnlyOwn(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	noa := api.SeedKid("noa", kidPassword)
	eli := api.SeedKid("eli", kidPassword)
	pt := createPlanType(t, dad, validPlanType())
	noaPlan := openPlan(t, dad, map[string]any{"kid_id": noa.UserID, "plan_type_id": pt["id"], "name": "Noa"})
	eliPlan := openPlan(t, dad, map[string]any{"kid_id": eli.UserID, "plan_type_id": pt["id"], "name": "Eli"})

	var list []map[string]any
	res := noa.Do("GET", fmt.Sprintf("/api/v1/plans?kid_id=%d", eli.UserID), nil)
	res.JSON(&list)
	if res.Status != 200 || len(list) != 1 || list[0]["name"] != "Noa" {
		t.Fatalf("kid list: %d %s", res.Status, res.Body)
	}
	if res := noa.Do("GET", planPath(noaPlan), nil); res.Status != 200 {
		t.Errorf("own plan: %d", res.Status)
	}
	if res := noa.Do("GET", planPath(eliPlan), nil); res.Status != 404 || res.ErrorCode() != "not_found" {
		t.Errorf("other kid's plan: %d %s", res.Status, res.Body)
	}

	res = dad.Do("GET", "/api/v1/plans", nil)
	res.JSON(&list)
	if len(list) != 2 {
		t.Fatalf("parent list all: %s", res.Body)
	}
	res = dad.Do("GET", fmt.Sprintf("/api/v1/plans?kid_id=%d", eli.UserID), nil)
	res.JSON(&list)
	if len(list) != 1 || list[0]["name"] != "Eli" {
		t.Fatalf("parent filter: %s", res.Body)
	}
	if res := dad.Do("GET", "/api/v1/plans?kid_id=abc", nil); res.Status != 400 {
		t.Errorf("bad kid_id: %d", res.Status)
	}
}

func TestPlan_KidCannotOpenOrPatch(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	kid := api.SeedKid("noa", kidPassword)
	pt := createPlanType(t, dad, validPlanType())
	plan := openPlan(t, dad, map[string]any{"kid_id": kid.UserID, "plan_type_id": pt["id"], "name": "Noa"})
	if res := kid.Do("POST", "/api/v1/plans", map[string]any{"kid_id": kid.UserID, "plan_type_id": pt["id"], "name": "Mine"}); res.Status != 403 {
		t.Errorf("open: %d %s", res.Status, res.Body)
	}
	if res := kid.Do("PATCH", planPath(plan), map[string]any{"name": "Mine"}); res.Status != 403 {
		t.Errorf("patch: %d %s", res.Status, res.Body)
	}
}

func TestOpenPlan_OverrideKeepsOmittedFields(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	kid := api.SeedKid("noa", kidPassword)
	pt := createPlanType(t, dad, validPlanType())
	plan := openPlan(t, dad, map[string]any{"kid_id": kid.UserID, "plan_type_id": pt["id"], "name": "Partial",
		"term_overrides": map[string]any{"base_rate_bp": 500}})
	want := map[string]any{
		"base_rate_bp": float64(500), "tax_rate_bp": float64(2500), "monthly_cap_agorot": float64(50000),
		"total_cap_agorot": float64(500000), "term_months": float64(12), "bonus_months": float64(3),
	}
	for k, v := range want {
		if plan[k] != v {
			t.Errorf("%s = %v, want %v", k, plan[k], v)
		}
	}
}

func TestOpenPlan_OverrideNullClearsCap(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	kid := api.SeedKid("noa", kidPassword)
	pt := createPlanType(t, dad, validPlanType())
	plan := openPlan(t, dad, map[string]any{"kid_id": kid.UserID, "plan_type_id": pt["id"], "name": "Uncapped",
		"term_overrides": map[string]any{"monthly_cap_agorot": nil}})
	if plan["monthly_cap_agorot"] != nil {
		t.Errorf("monthly cap = %v, want null", plan["monthly_cap_agorot"])
	}
	if plan["total_cap_agorot"] != float64(500000) {
		t.Errorf("total cap = %v, want kept", plan["total_cap_agorot"])
	}
}

func TestOpenPlan_OverrideUnknownFieldRejected(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	kid := api.SeedKid("noa", kidPassword)
	pt := createPlanType(t, dad, validPlanType())
	res := dad.Do("POST", "/api/v1/plans", map[string]any{"kid_id": kid.UserID, "plan_type_id": pt["id"], "name": "X",
		"term_overrides": map[string]any{"bogus": 1}})
	if res.Status != 400 || res.ErrorCode() != "invalid_input" {
		t.Fatalf("unknown override field: %d %s", res.Status, res.Body)
	}
}

func TestOpenPlan_MergedTermsAreValidated(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	kid := api.SeedKid("noa", kidPassword)
	pt := createPlanType(t, dad, validPlanType()) // term 12, bonus 3
	res := dad.Do("POST", "/api/v1/plans", map[string]any{"kid_id": kid.UserID, "plan_type_id": pt["id"], "name": "X",
		"term_overrides": map[string]any{"bonus_months": 24}})
	if res.Status != 400 || res.ErrorCode() != "invalid_input" || !strings.Contains(string(res.Body), "bonus_months") {
		t.Fatalf("bonus beyond term: %d %s", res.Status, res.Body)
	}
	plan := openPlan(t, dad, map[string]any{"kid_id": kid.UserID, "plan_type_id": pt["id"], "name": "Ok",
		"term_overrides": map[string]any{"bonus_months": 6}})
	if plan["bonus_months"] != float64(6) || plan["term_months"] != float64(12) {
		t.Fatalf("valid override: %v", plan)
	}
}

func TestOpenPlan_OverrideExplicitZeroes(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	kid := api.SeedKid("noa", kidPassword)
	pt := createPlanType(t, dad, validPlanType())
	plan := openPlan(t, dad, map[string]any{"kid_id": kid.UserID, "plan_type_id": pt["id"], "name": "Zero",
		"term_overrides": map[string]any{"tax_rate_bp": 0, "penalty_months": 0, "withdrawal_rule": "free"}})
	if plan["tax_rate_bp"] != float64(0) || plan["penalty_months"] != float64(0) || plan["base_rate_bp"] != float64(1000) {
		t.Fatalf("zero override: %v", plan)
	}
}

func TestOpenPlan_NoOverridesCopiesType(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	kid := api.SeedKid("noa", kidPassword)
	pt := createPlanType(t, dad, validPlanType())
	plan := openPlan(t, dad, map[string]any{"kid_id": kid.UserID, "plan_type_id": pt["id"], "name": "Copy"})
	for _, k := range []string{"base_rate_bp", "tax_rate_bp", "monthly_cap_agorot", "total_cap_agorot", "term_months", "bonus_months", "penalty_months"} {
		if plan[k] != pt[k] {
			t.Errorf("%s = %v, want %v", k, plan[k], pt[k])
		}
	}
}

func TestPlan_PatchReportsEffectiveStatusOnMaturityDay(t *testing.T) {
	api := testutil.NewAPI(t)
	setToday(t, api, 2026, time.December, 4)
	dad := api.SeedParent("dad", parentPassword)
	kid := api.SeedKid("noa", kidPassword)
	pt := createPlanType(t, dad, validPlanType())
	plan := openPlan(t, dad, map[string]any{"kid_id": kid.UserID, "plan_type_id": pt["id"], "name": "Due"})
	// Maturity day has arrived but the 00:10 job has not run: the stored status is still active.
	if _, err := api.DB.Exec(`UPDATE plans SET matures_on = '2026-12-04' WHERE id = $1`, int64(plan["id"].(float64))); err != nil {
		t.Fatal(err)
	}
	res := dad.Do("PATCH", planPath(plan), map[string]any{"name": "Due soon"})
	var got map[string]any
	res.JSON(&got)
	if res.Status != 200 || got["status"] != "matured" {
		t.Fatalf("patch: %d status %v", res.Status, got["status"])
	}
}

func TestOpenPlan_Emblem(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	kid := api.SeedKid("noa", kidPassword)
	pt := createPlanType(t, dad, validPlanType())
	base := map[string]any{"kid_id": kid.UserID, "plan_type_id": pt["id"], "name": "Bike"}

	chosen := openPlan(t, dad, withField(base, "emblem", "rocket"))
	if chosen["emblem"] != "rocket" {
		t.Fatalf("POST emblem = %v, want rocket", chosen["emblem"])
	}
	var got map[string]any
	get(t, dad, planPath(chosen), &got)
	if got["emblem"] != "rocket" {
		t.Fatalf("GET emblem = %v, want rocket", got["emblem"])
	}

	for _, plan := range []map[string]any{openPlan(t, dad, base), openPlan(t, dad, withField(base, "emblem", nil))} {
		if emblem, ok := plan["emblem"]; !ok || emblem != nil {
			t.Fatalf("automatic plan emblem = %v (present %v), want null", emblem, ok)
		}
	}

	before := len(listPlans(t, dad))
	for _, bad := range []any{"dragon", "", 5} {
		res := dad.Do("POST", "/api/v1/plans", withField(base, "emblem", bad))
		if res.Status != http.StatusBadRequest || !strings.Contains(string(res.Body), "invalid_input") {
			t.Fatalf("emblem %v: status %d body %s", bad, res.Status, res.Body)
		}
	}
	if after := len(listPlans(t, dad)); after != before {
		t.Fatalf("refused stamps created plans: %d before, %d after", before, after)
	}
}

func withField(body map[string]any, key string, value any) map[string]any {
	out := map[string]any{}
	for k, v := range body {
		out[k] = v
	}
	out[key] = value
	return out
}

func listPlans(t *testing.T, c *testutil.Client) []map[string]any {
	t.Helper()
	var out []map[string]any
	res := c.Do("GET", "/api/v1/plans", nil)
	if res.Status != http.StatusOK {
		t.Fatalf("list plans: %d %s", res.Status, res.Body)
	}
	res.JSON(&out)
	return out
}

// emblemWorld is a parent, two kids and one plan each.
func emblemWorld(t *testing.T) (api *testutil.API, dad, noa, eli *testutil.Client, noaPlan, eliPlan map[string]any) {
	t.Helper()
	api = testutil.NewAPI(t)
	dad = api.SeedParent("dad", parentPassword)
	noa = api.SeedKid("noa", kidPassword)
	eli = api.SeedKid("eli", kidPassword)
	goalBody := validPlanType()
	goalBody["is_goal"] = true
	pt := createPlanType(t, dad, goalBody)
	open := func(kid int64) map[string]any {
		return openPlan(t, dad, map[string]any{"kid_id": kid, "plan_type_id": pt["id"], "name": "Bike", "goal_name": "Red bike", "goal_amount_agorot": 5000})
	}
	return api, dad, noa, eli, open(noa.UserID), open(eli.UserID)
}

func setStatus(t *testing.T, api *testutil.API, plan map[string]any, status string) {
	t.Helper()
	if _, err := api.DB.Exec(`UPDATE plans SET status = $2 WHERE id = $1`, int64(plan["id"].(float64)), status); err != nil {
		t.Fatal(err)
	}
}

// planNow is the plan as a parent reads it.
func planNow(t *testing.T, parent *testutil.Client, plan map[string]any) map[string]any {
	t.Helper()
	var out map[string]any
	get(t, parent, planPath(plan), &out)
	return out
}

func auditRows(t *testing.T, api *testutil.API) (count int) {
	t.Helper()
	if err := api.DB.QueryRow(`SELECT count(*) FROM audit_log`).Scan(&count); err != nil {
		t.Fatal(err)
	}
	return count
}

// setEmblem expects 200 and checks that the answer and a later read differ from before in the stamp only.
func setEmblem(t *testing.T, who, parent *testutil.Client, plan map[string]any, emblem any) {
	t.Helper()
	want := planNow(t, parent, plan)
	want["emblem"] = emblem
	res := who.Do("PUT", planPath(plan)+"/emblem", map[string]any{"emblem": emblem})
	if res.Status != http.StatusOK {
		t.Fatalf("set emblem %v: %d %s", emblem, res.Status, res.Body)
	}
	var answer map[string]any
	res.JSON(&answer)
	if !reflect.DeepEqual(answer, want) {
		t.Fatalf("answer = %v, want %v", answer, want)
	}
	if got := planNow(t, parent, plan); !reflect.DeepEqual(got, want) {
		t.Fatalf("stored = %v, want %v", got, want)
	}
}

func TestSetEmblem_ParentAnyPlan(t *testing.T) {
	api, dad, _, _, plan, _ := emblemWorld(t)
	for _, status := range []string{"active", "closed"} {
		setStatus(t, api, plan, status)
		setEmblem(t, dad, dad, plan, "rocket")
		setEmblem(t, dad, dad, plan, nil)
	}
	if res := dad.Do("PUT", "/api/v1/plans/999999/emblem", map[string]any{"emblem": "rocket"}); res.Status != 404 || res.ErrorCode() != "not_found" {
		t.Errorf("unknown plan: %d %s", res.Status, res.Body)
	}
	for _, id := range []string{"abc", "0", "-1"} {
		if res := dad.Do("PUT", "/api/v1/plans/"+id+"/emblem", map[string]any{"emblem": "rocket"}); res.Status != 400 || res.ErrorCode() != "invalid_input" {
			t.Errorf("id %q: %d %s", id, res.Status, res.Body)
		}
	}
}

func TestSetEmblem_KidOwnOpenPlan(t *testing.T) {
	api, dad, noa, _, plan, _ := emblemWorld(t)
	setEmblem(t, noa, dad, plan, "rocket")
	setEmblem(t, noa, dad, plan, nil)
	setStatus(t, api, plan, "matured")
	setEmblem(t, noa, dad, plan, "gift")

	setStatus(t, api, plan, "closed")
	before, rows := planNow(t, dad, plan), auditRows(t, api)
	for _, emblem := range []any{"rocket", nil} {
		res := noa.Do("PUT", planPath(plan)+"/emblem", map[string]any{"emblem": emblem})
		if res.Status != http.StatusConflict || res.ErrorCode() != "plan_not_active" {
			t.Errorf("closed plan: %d %s", res.Status, res.Body)
		}
	}
	if got := planNow(t, dad, plan); !reflect.DeepEqual(got, before) {
		t.Errorf("closed plan changed: %v, want %v", got, before)
	}
	if got := auditRows(t, api); got != rows {
		t.Errorf("refused requests added audit rows: %d -> %d", rows, got)
	}
}

func TestSetEmblem_KidForeignPlanLooksMissing(t *testing.T) {
	api, dad, noa, _, _, foreign := emblemWorld(t)
	for _, status := range []string{"active", "closed"} {
		setStatus(t, api, foreign, status)
		before, rows := planNow(t, dad, foreign), auditRows(t, api)
		body := map[string]any{"emblem": "rocket"}
		other := noa.Do("PUT", planPath(foreign)+"/emblem", body)
		missing := noa.Do("PUT", "/api/v1/plans/999999/emblem", body)
		if other.Status != http.StatusNotFound || other.ErrorCode() != "not_found" {
			t.Errorf("%s foreign plan: %d %s", status, other.Status, other.Body)
		}
		if other.Status != missing.Status || !bytes.Equal(other.Body, missing.Body) {
			t.Errorf("%s: foreign %d %q differs from missing %d %q", status, other.Status, other.Body, missing.Status, missing.Body)
		}
		if got := planNow(t, dad, foreign); !reflect.DeepEqual(got, before) {
			t.Errorf("foreign plan changed: %v, want %v", got, before)
		}
		if got := auditRows(t, api); got != rows {
			t.Errorf("refused requests added audit rows: %d -> %d", rows, got)
		}
	}
}

func TestSetEmblem_AcceptsOnlyTheEmblem(t *testing.T) {
	api, dad, noa, _, plan, _ := emblemWorld(t)
	setEmblem(t, noa, dad, plan, "gift")
	before, rows := planNow(t, dad, plan), auditRows(t, api)
	path := planPath(plan) + "/emblem"
	refused := func(name string, res *testutil.Response) {
		t.Helper()
		if res.Status != http.StatusBadRequest || res.ErrorCode() != "invalid_input" {
			t.Errorf("%s: %d %s", name, res.Status, res.Body)
		}
	}
	for name, body := range map[string]any{
		"extra name":   map[string]any{"emblem": "rocket", "name": "x"},
		"extra status": map[string]any{"emblem": "rocket", "status": "closed"},
		"only a name":  map[string]any{"name": "x"},
		"unknown":      map[string]any{"emblem": "dragon"},
		"empty":        map[string]any{"emblem": ""},
		"number":       map[string]any{"emblem": 5},
		"array":        []any{"rocket"},
		"no body":      nil,
	} {
		refused(name, noa.Do("PUT", path, body))
	}
	refused("form content type", noa.DoRaw("PUT", path, map[string]any{"emblem": "rocket"}, "application/x-www-form-urlencoded"))
	if got := planNow(t, dad, plan); !reflect.DeepEqual(got, before) {
		t.Errorf("refused requests changed the plan: %v, want %v", got, before)
	}
	if got := auditRows(t, api); got != rows {
		t.Errorf("refused requests added audit rows: %d -> %d", rows, got)
	}

	// {} is the same as null.
	res := noa.Do("PUT", path, map[string]any{})
	if got := planNow(t, dad, plan); res.Status != http.StatusOK || got["emblem"] != nil {
		t.Errorf("empty object: %d %s, stored %v", res.Status, res.Body, got["emblem"])
	}
}

func TestSetEmblem_Audited(t *testing.T) {
	api, dad, noa, _, plan, _ := emblemWorld(t)
	setEmblem(t, noa, dad, plan, "rocket")
	setEmblem(t, dad, dad, plan, nil)

	rows, err := api.DB.Query(`SELECT actor_id, subject_type, subject_id, detail::text FROM audit_log WHERE action = 'plan.emblem' ORDER BY id`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	type entry struct {
		actor   int64
		subject string
		id      int64
		detail  map[string]any
	}
	var got []entry
	for rows.Next() {
		var e entry
		var detail string
		if err := rows.Scan(&e.actor, &e.subject, &e.id, &detail); err != nil {
			t.Fatal(err)
		}
		if err := json.Unmarshal([]byte(detail), &e.detail); err != nil {
			t.Fatal(err)
		}
		got = append(got, e)
	}
	change := func(before, after any) map[string]any {
		return map[string]any{"before": map[string]any{"emblem": before}, "after": map[string]any{"emblem": after}}
	}
	id := int64(plan["id"].(float64))
	want := []entry{
		{noa.UserID, "plan", id, change(nil, "rocket")},
		{dad.UserID, "plan", id, change("rocket", nil)},
	}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("audit rows = %+v, want %+v", got, want)
	}
}
