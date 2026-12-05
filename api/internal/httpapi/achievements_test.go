package httpapi_test

import (
	"fmt"
	"net/http"
	"slices"
	"testing"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/rewards"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/testutil"
)

const achievementsPath = "/api/v1/rewards/achievements"

// starterAchievementCount is the nine achievements migrations 0005 and 0007 put in every fresh database.
const starterAchievementCount = 9

func achievementBody(kind string, extra map[string]any) map[string]any {
	body := map[string]any{"name": "Goal", "description": "well done", "icon": "star", "kind": kind}
	for k, v := range extra {
		body[k] = v
	}
	return body
}

func streakRuleID(t *testing.T, api *testutil.API) int64 {
	t.Helper()
	var id int64
	if err := api.DB.QueryRow(`SELECT id FROM streak_rules WHERE deleted_at IS NULL ORDER BY id LIMIT 1`).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return id
}

func createAchievement(t *testing.T, c *testutil.Client, body map[string]any) map[string]any {
	t.Helper()
	res := c.Do("POST", achievementsPath, body)
	if res.Status != http.StatusCreated {
		t.Fatalf("create achievement %v: status %d body %s", body, res.Status, res.Body)
	}
	var out map[string]any
	res.JSON(&out)
	return out
}

func achievementURL(created map[string]any) string {
	return fmt.Sprintf("%s/%d", achievementsPath, int64(created["id"].(float64)))
}

func TestAchievement_CreateEachKind(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	rule := streakRuleID(t, api)
	cases := []struct {
		kind  string
		extra map[string]any
	}{
		{"interest_total", map[string]any{"threshold_agorot": 500}},
		{"balance_multiple", map[string]any{"multiple_percent": 201}},
		{"plans_held_to_end", map[string]any{"target_count": 2}},
		{"goals_reached", map[string]any{"target_count": 1}},
		{"challenges_completed", map[string]any{"target_count": 5}},
		{"streak_completed", map[string]any{"target_count": 2, "streak_rule_id": rule}},
		{"parent_awarded", nil},
	}
	for _, c := range cases {
		t.Run(c.kind, func(t *testing.T) {
			created := createAchievement(t, dad, achievementBody(c.kind, c.extra))
			if created["kind"] != c.kind || created["name"] != "Goal" || created["icon"] != "star" {
				t.Fatalf("created = %v", created)
			}
			if created["active"] != true || created["hidden"] != false || created["bonus_agorot"] != float64(0) {
				t.Fatalf("defaults: active %v hidden %v bonus %v, want true false 0", created["active"], created["hidden"], created["bonus_agorot"])
			}
			for k, want := range c.extra {
				if fmt.Sprint(created[k]) != fmt.Sprint(want) {
					t.Errorf("%s = %v, want %v", k, created[k], want)
				}
			}
		})
	}
	var list []map[string]any
	res := dad.Do("GET", achievementsPath, nil)
	res.JSON(&list)
	if res.Status != 200 || len(list) != starterAchievementCount+len(cases) {
		t.Fatalf("list: status %d, %d rows, want %d: %s", res.Status, len(list), starterAchievementCount+len(cases), res.Body)
	}
}

func TestAchievement_ValidationByKind(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	rule := streakRuleID(t, api)
	deletedRule := int64(0)
	if err := api.DB.QueryRow(`INSERT INTO streak_rules (name, applies_to_all, amount_agorot, months, bonus_agorot, repeats, active, counts_from, deleted_at)
		VALUES ('gone', true, 1000, 3, 0, true, true, '2026-01-01', now()) RETURNING id`).Scan(&deletedRule); err != nil {
		t.Fatal(err)
	}
	cases := []struct {
		name  string
		kind  string
		extra map[string]any
	}{
		{"interest zero threshold", "interest_total", map[string]any{"threshold_agorot": 0}},
		{"interest negative threshold", "interest_total", map[string]any{"threshold_agorot": -5}},
		{"interest missing threshold", "interest_total", nil},
		{"interest with a count", "interest_total", map[string]any{"threshold_agorot": 100, "target_count": 2}},
		{"multiple of 100", "balance_multiple", map[string]any{"multiple_percent": 100}},
		{"multiple over 10000", "balance_multiple", map[string]any{"multiple_percent": 10001}},
		{"multiple missing", "balance_multiple", nil},
		{"multiple with a threshold", "balance_multiple", map[string]any{"multiple_percent": 200, "threshold_agorot": 5}},
		{"plans zero count", "plans_held_to_end", map[string]any{"target_count": 0}},
		{"goals count over 1000", "goals_reached", map[string]any{"target_count": 1001}},
		{"challenges missing count", "challenges_completed", nil},
		{"challenges with a streak rule", "challenges_completed", map[string]any{"target_count": 1, "streak_rule_id": rule}},
		{"streak missing rule", "streak_completed", map[string]any{"target_count": 1}},
		{"streak unknown rule", "streak_completed", map[string]any{"target_count": 1, "streak_rule_id": 999999}},
		{"streak deleted rule", "streak_completed", map[string]any{"target_count": 1, "streak_rule_id": deletedRule}},
		{"streak zero count", "streak_completed", map[string]any{"target_count": 0, "streak_rule_id": rule}},
		{"parent_awarded with a count", "parent_awarded", map[string]any{"target_count": 1}},
		{"parent_awarded with a percent", "parent_awarded", map[string]any{"multiple_percent": 200}},
		{"unknown kind", "bogus", nil},
		{"negative bonus", "parent_awarded", map[string]any{"bonus_agorot": -1}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			res := dad.Do("POST", achievementsPath, achievementBody(c.kind, c.extra))
			if res.Status != http.StatusBadRequest || res.ErrorCode() != "invalid_input" {
				t.Fatalf("want 400 invalid_input, got %d %s", res.Status, res.Body)
			}
		})
	}
	var count int
	if err := api.DB.QueryRow(`SELECT count(*) FROM achievements`).Scan(&count); err != nil {
		t.Fatal(err)
	}
	if count != starterAchievementCount {
		t.Fatalf("rejected requests stored rows: %d achievements, want %d", count, starterAchievementCount)
	}
}

func TestAchievement_ValidationOnUpdate(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	created := createAchievement(t, dad, achievementBody("goals_reached", map[string]any{"target_count": 2}))
	for name, patch := range map[string]map[string]any{
		"zero target":      {"target_count": 0},
		"stray parameter":  {"threshold_agorot": 100},
		"unknown field":    {"colour": "red"},
		"bad icon":         {"icon": "banana"},
		"empty name":       {"name": "  "},
		"kind without fit": {"kind": "interest_total"},
	} {
		res := dad.Do("PATCH", achievementURL(created), patch)
		if res.Status != http.StatusBadRequest || res.ErrorCode() != "invalid_input" {
			t.Errorf("%s: want 400 invalid_input, got %d %s", name, res.Status, res.Body)
		}
	}
	res := dad.Do("PATCH", achievementURL(created), map[string]any{"name": "Renamed", "hidden": true, "active": false, "bonus_agorot": 700})
	if res.Status != 200 {
		t.Fatalf("patch: %d %s", res.Status, res.Body)
	}
	var got map[string]any
	res.JSON(&got)
	if got["name"] != "Renamed" || got["hidden"] != true || got["active"] != false || got["bonus_agorot"] != float64(700) || got["target_count"] != float64(2) {
		t.Fatalf("patched = %v", got)
	}
	if res := dad.Do("PATCH", achievementsPath+"/999999", map[string]any{"name": "x"}); res.Status != 404 || res.ErrorCode() != "not_found" {
		t.Fatalf("unknown id: %d %s", res.Status, res.Body)
	}
}

func TestAchievement_IconMustBeBuiltIn(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	body := achievementBody("parent_awarded", map[string]any{"icon": "banana"})
	if res := dad.Do("POST", achievementsPath, body); res.Status != http.StatusBadRequest || res.ErrorCode() != "invalid_input" {
		t.Fatalf("create with unknown icon: %d %s", res.Status, res.Body)
	}
	body["icon"] = ""
	if res := dad.Do("POST", achievementsPath, body); res.Status != http.StatusBadRequest || res.ErrorCode() != "invalid_input" {
		t.Fatalf("create with empty icon: %d %s", res.Status, res.Body)
	}
	created := createAchievement(t, dad, achievementBody("parent_awarded", nil))
	if res := dad.Do("PATCH", achievementURL(created), map[string]any{"icon": "banana"}); res.Status != http.StatusBadRequest || res.ErrorCode() != "invalid_input" {
		t.Fatalf("patch to unknown icon: %d %s", res.Status, res.Body)
	}
	if res := dad.Do("PATCH", achievementURL(created), map[string]any{"icon": "crown"}); res.Status != 200 {
		t.Fatalf("patch to a built-in icon: %d %s", res.Status, res.Body)
	}
}

func TestAchievement_ConditionLockedAfterFirstAward(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	api.SeedKid("ann", kidPassword)
	created := createAchievement(t, dad, achievementBody("goals_reached", map[string]any{"target_count": 2}))
	id := int64(created["id"].(float64))

	// Before any award the condition can change freely.
	if res := dad.Do("PATCH", achievementURL(created), map[string]any{"target_count": 3}); res.Status != 200 {
		t.Fatalf("change before award: %d %s", res.Status, res.Body)
	}
	if _, err := api.DB.Exec(`INSERT INTO awards (kid_id, source_kind, achievement_id, title, recap_month, earned_on, bonus_agorot, status)
		SELECT id, 'achievement', $1, 'Goal', '2026-01-01', '2026-01-15', 0, 'no_bonus' FROM users WHERE username = 'ann'`, id); err != nil {
		t.Fatal(err)
	}
	for name, patch := range map[string]map[string]any{
		"target_count":         {"target_count": 4},
		"kind":                 {"kind": "parent_awarded", "target_count": nil},
		"new parameter":        {"kind": "plans_held_to_end", "target_count": 3},
		"streak kind and rule": {"kind": "streak_completed", "target_count": 3, "streak_rule_id": streakRuleID(t, api)},
	} {
		res := dad.Do("PATCH", achievementURL(created), patch)
		if res.Status != http.StatusConflict || res.ErrorCode() != "conflict" {
			t.Errorf("%s: want 409 conflict, got %d %s", name, res.Status, res.Body)
		}
	}
	// Presentation and money fields stay editable, and resending the same condition is not a change.
	res := dad.Do("PATCH", achievementURL(created), map[string]any{"name": "Renamed", "bonus_agorot": 500, "hidden": true, "active": false, "target_count": 3, "kind": "goals_reached"})
	if res.Status != 200 {
		t.Fatalf("edit presentation after award: %d %s", res.Status, res.Body)
	}
	if res := dad.Do("DELETE", achievementURL(created), nil); res.Status != http.StatusNoContent {
		t.Fatalf("delete after award: %d %s", res.Status, res.Body)
	}
}

func TestAchievement_DeleteIsSoft(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	created := createAchievement(t, dad, achievementBody("parent_awarded", nil))
	if res := dad.Do("DELETE", achievementURL(created), nil); res.Status != http.StatusNoContent {
		t.Fatalf("delete: %d %s", res.Status, res.Body)
	}
	var list []map[string]any
	res := dad.Do("GET", achievementsPath, nil)
	res.JSON(&list)
	if len(list) != starterAchievementCount {
		t.Fatalf("list after delete has %d rows, want %d", len(list), starterAchievementCount)
	}
	var stillStored int
	if err := api.DB.QueryRow(`SELECT count(*) FROM achievements WHERE id = $1 AND deleted_at IS NOT NULL`, int64(created["id"].(float64))).Scan(&stillStored); err != nil || stillStored != 1 {
		t.Fatalf("soft-deleted row kept: %d, %v", stillStored, err)
	}
	if res := dad.Do("DELETE", achievementURL(created), nil); res.Status != 404 {
		t.Fatalf("second delete: %d %s", res.Status, res.Body)
	}
	if res := dad.Do("PATCH", achievementURL(created), map[string]any{"name": "x"}); res.Status != 404 {
		t.Fatalf("patch after delete: %d %s", res.Status, res.Body)
	}
}

// The starter achievements are ordinary rows: a parent can edit and remove them through the API.
func TestStarter_AchievementsAreEditableAndDeletableThroughTheAPI(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	var list []map[string]any
	res := dad.Do("GET", achievementsPath, nil)
	res.JSON(&list)
	if len(list) != starterAchievementCount {
		t.Fatalf("starter achievements = %d, want %d", len(list), starterAchievementCount)
	}
	first := list[0]
	if res := dad.Do("PATCH", achievementURL(first), map[string]any{"name": "renamed"}); res.Status != 200 {
		t.Fatalf("rename starter achievement: %d %s", res.Status, res.Body)
	}
	if res := dad.Do("DELETE", achievementURL(first), nil); res.Status != http.StatusNoContent {
		t.Fatalf("delete starter achievement: %d %s", res.Status, res.Body)
	}
	res = dad.Do("GET", achievementsPath, nil)
	res.JSON(&list)
	if len(list) != starterAchievementCount-1 {
		t.Fatalf("visible achievements after delete = %d, want %d", len(list), starterAchievementCount-1)
	}
}

func TestIcons_ListMatchesBuiltInSet(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	res := dad.Do("GET", "/api/v1/rewards/icons", nil)
	var got []string
	res.JSON(&got)
	if res.Status != 200 || !slices.Equal(got, rewards.Icons()) {
		t.Fatalf("icons: status %d, got %v, want %v", res.Status, got, rewards.Icons())
	}
}

func TestAchievement_KidForbidden(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	api.SeedKid("ann", kidPassword)
	kid := api.LoginAs("ann", kidPassword)
	created := createAchievement(t, dad, achievementBody("parent_awarded", nil))
	for _, c := range []struct{ method, path string }{
		{"GET", achievementsPath},
		{"POST", achievementsPath},
		{"PATCH", achievementURL(created)},
		{"DELETE", achievementURL(created)},
		{"GET", "/api/v1/rewards/icons"},
	} {
		res := kid.Do(c.method, c.path, map[string]any{})
		if res.Status != http.StatusForbidden || res.ErrorCode() != "forbidden" {
			t.Errorf("%s %s as kid: want 403 forbidden, got %d %s", c.method, c.path, res.Status, res.Body)
		}
	}
}

func TestAchievement_ChangesAreAudited(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	created := createAchievement(t, dad, achievementBody("parent_awarded", nil))
	dad.Do("PATCH", achievementURL(created), map[string]any{"name": "Renamed"})
	dad.Do("DELETE", achievementURL(created), nil)
	id := int64(created["id"].(float64))
	for _, action := range []string{"achievement.create", "achievement.update", "achievement.delete"} {
		var n int
		if err := api.DB.QueryRow(`SELECT count(*) FROM audit_log WHERE action = $1 AND subject_type = 'achievement' AND subject_id = $2 AND actor_id = $3`,
			action, id, dad.UserID).Scan(&n); err != nil || n != 1 {
			t.Errorf("%s audit rows = %d (%v), want 1", action, n, err)
		}
	}
}

func TestAchievement_AcceptedEdges(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	for name, c := range map[string]struct {
		kind  string
		extra map[string]any
	}{
		"multiple lowest":  {"balance_multiple", map[string]any{"multiple_percent": 101}},
		"multiple highest": {"balance_multiple", map[string]any{"multiple_percent": 10000}},
		"count highest":    {"goals_reached", map[string]any{"target_count": 1000}},
		"threshold lowest": {"interest_total", map[string]any{"threshold_agorot": 1}},
	} {
		if res := dad.Do("POST", achievementsPath, achievementBody(c.kind, c.extra)); res.Status != http.StatusCreated {
			t.Errorf("%s: want 201, got %d %s", name, res.Status, res.Body)
		}
	}
}

func TestAchievement_EditableAfterItsStreakRuleIsDeleted(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	rule := streakRuleID(t, api)
	created := createAchievement(t, dad, achievementBody("streak_completed", map[string]any{"target_count": 2, "streak_rule_id": rule}))
	if _, err := api.DB.Exec(`UPDATE streak_rules SET deleted_at = now() WHERE id = $1`, rule); err != nil {
		t.Fatal(err)
	}
	if res := dad.Do("PATCH", achievementURL(created), map[string]any{"active": false}); res.Status != 200 {
		t.Fatalf("switch off after rule deleted: %d %s", res.Status, res.Body)
	}
	if res := dad.Do("PATCH", achievementURL(created), map[string]any{"streak_rule_id": rule}); res.Status != 200 {
		t.Fatalf("resending the same rule is not a change: %d %s", res.Status, res.Body)
	}
}

func TestAchievement_KindChangeClearsUnmentionedParameters(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	created := createAchievement(t, dad, achievementBody("goals_reached", map[string]any{"target_count": 2}))
	res := dad.Do("PATCH", achievementURL(created), map[string]any{"kind": "interest_total", "threshold_agorot": 300})
	if res.Status != 200 {
		t.Fatalf("change kind sending only the new parameter: %d %s", res.Status, res.Body)
	}
	var got map[string]any
	res.JSON(&got)
	if got["kind"] != "interest_total" || got["threshold_agorot"] != float64(300) || got["target_count"] != nil {
		t.Fatalf("patched = %v", got)
	}
	// A parameter sent explicitly that does not fit the new kind is still refused.
	res = dad.Do("PATCH", achievementURL(created), map[string]any{"kind": "goals_reached", "target_count": 1, "threshold_agorot": 5})
	if res.Status != http.StatusBadRequest || res.ErrorCode() != "invalid_input" {
		t.Fatalf("explicit stray parameter: %d %s", res.Status, res.Body)
	}
}

func grantPath(created map[string]any) string { return achievementURL(created) + "/grants" }

func TestGrant_PaysTheBonusAndIsAudited(t *testing.T) {
	w := newAwardsWorld(t)
	// Pocket money on the plan gives the bonus a place to go.
	if _, err := w.api.DB.Exec(`INSERT INTO ledger_entries (plan_id, kind, amount_agorot, source, effective_date, created_by)
		SELECT id, 'deposit', 10000, 'pocket_money', opened_on, $2 FROM plans WHERE id = $1`, w.plan, w.dad.UserID); err != nil {
		t.Fatal(err)
	}
	created := createAchievement(t, w.dad, achievementBody("parent_awarded", map[string]any{"bonus_agorot": 700}))
	res := w.dad.Do("POST", grantPath(created), map[string]any{"kid_id": w.ann})
	if res.Status != http.StatusCreated {
		t.Fatalf("grant: status %d body %s", res.Status, res.Body)
	}
	var award map[string]any
	res.JSON(&award)
	if award["status"] != "paid" || award["source_kind"] != "achievement" || award["bonus_agorot"] != float64(700) || award["ledger_entry_id"] == nil {
		t.Fatalf("award = %v, want a paid achievement award with a ledger entry", award)
	}
	if n := w.bonusRows(t); n != 1 {
		t.Fatalf("bonus entries = %d, want 1", n)
	}
	var audited int
	if err := w.api.DB.QueryRow(`SELECT count(*) FROM audit_log WHERE action = 'achievement.grant' AND subject_id = $1 AND actor_id = $2`,
		int64(created["id"].(float64)), w.dad.UserID).Scan(&audited); err != nil || audited != 1 {
		t.Fatalf("grant audit rows = %d (%v), want 1", audited, err)
	}
}

func TestGrant_OnlyParentAwardedKind(t *testing.T) {
	w := newAwardsWorld(t)
	automatic := createAchievement(t, w.dad, achievementBody("interest_total", map[string]any{"threshold_agorot": 500}))
	res := w.dad.Do("POST", grantPath(automatic), map[string]any{"kid_id": w.ann})
	if res.Status != http.StatusConflict || res.ErrorCode() != "conflict" {
		t.Fatalf("grant of an automatic achievement: %d %s, want 409 conflict", res.Status, res.Body)
	}
}

func TestGrant_TwiceRefused(t *testing.T) {
	w := newAwardsWorld(t)
	created := createAchievement(t, w.dad, achievementBody("parent_awarded", nil))
	if res := w.dad.Do("POST", grantPath(created), map[string]any{"kid_id": w.ann}); res.Status != http.StatusCreated {
		t.Fatalf("first grant: %d %s", res.Status, res.Body)
	}
	res := w.dad.Do("POST", grantPath(created), map[string]any{"kid_id": w.ann})
	if res.Status != http.StatusConflict || res.ErrorCode() != "already_awarded" {
		t.Fatalf("second grant: %d %s, want 409 already_awarded", res.Status, res.Body)
	}
}

func TestGrant_BadRequests(t *testing.T) {
	w := newAwardsWorld(t)
	created := createAchievement(t, w.dad, achievementBody("parent_awarded", nil))
	for name, c := range map[string]struct {
		path string
		body map[string]any
		want int
	}{
		"missing kid_id":      {grantPath(created), map[string]any{}, http.StatusBadRequest},
		"unknown kid":         {grantPath(created), map[string]any{"kid_id": 999999}, http.StatusNotFound},
		"a parent as the kid": {grantPath(created), map[string]any{"kid_id": w.dad.UserID}, http.StatusNotFound},
		"unknown achievement": {achievementsPath + "/999999/grants", map[string]any{"kid_id": w.ann}, http.StatusNotFound},
		"unknown body field":  {grantPath(created), map[string]any{"kid_id": w.ann, "x": 1}, http.StatusBadRequest},
	} {
		if res := w.dad.Do("POST", c.path, c.body); res.Status != c.want {
			t.Errorf("%s: status %d body %s, want %d", name, res.Status, res.Body, c.want)
		}
	}
}

func TestGrant_KidForbidden(t *testing.T) {
	w := newAwardsWorld(t)
	kid := w.api.LoginAs("ann", kidPassword)
	created := createAchievement(t, w.dad, achievementBody("parent_awarded", nil))
	res := kid.Do("POST", grantPath(created), map[string]any{"kid_id": w.ann})
	if res.Status != http.StatusForbidden || res.ErrorCode() != "forbidden" {
		t.Fatalf("kid grant: %d %s, want 403 forbidden", res.Status, res.Body)
	}
}

func TestGrant_GatesAreConflicts(t *testing.T) {
	w := newAwardsWorld(t)
	inactive := createAchievement(t, w.dad, achievementBody("parent_awarded", map[string]any{"active": false}))
	if res := w.dad.Do("POST", grantPath(inactive), map[string]any{"kid_id": w.ann}); res.Status != http.StatusConflict || res.ErrorCode() != "conflict" {
		t.Errorf("inactive achievement: %d %s, want 409 conflict", res.Status, res.Body)
	}
	created := createAchievement(t, w.dad, achievementBody("parent_awarded", nil))
	if _, err := w.api.DB.Exec(`UPDATE users SET active = false WHERE id = $1`, w.ann); err != nil {
		t.Fatal(err)
	}
	if res := w.dad.Do("POST", grantPath(created), map[string]any{"kid_id": w.ann}); res.Status != http.StatusConflict || res.ErrorCode() != "conflict" {
		t.Errorf("inactive kid: %d %s, want 409 conflict", res.Status, res.Body)
	}
	if _, err := w.api.DB.Exec(`UPDATE users SET active = true WHERE id = $1`, w.ann); err != nil {
		t.Fatal(err)
	}
	if _, err := w.api.DB.Exec(`UPDATE reward_settings SET achievements_enabled = false WHERE kid_id IS NULL`); err != nil {
		t.Fatal(err)
	}
	if res := w.dad.Do("POST", grantPath(created), map[string]any{"kid_id": w.ann}); res.Status != http.StatusConflict || res.ErrorCode() != "feature_disabled" {
		t.Errorf("feature off: %d %s, want 409 feature_disabled", res.Status, res.Body)
	}
}

func TestGrant_OverTheMonthlyLimit_AwardWaits(t *testing.T) {
	w := newAwardsWorld(t) // limit 5000
	if _, err := w.api.DB.Exec(`INSERT INTO ledger_entries (plan_id, kind, amount_agorot, source, effective_date, created_by)
		SELECT id, 'deposit', 10000, 'pocket_money', opened_on, $2 FROM plans WHERE id = $1`, w.plan, w.dad.UserID); err != nil {
		t.Fatal(err)
	}
	created := createAchievement(t, w.dad, achievementBody("parent_awarded", map[string]any{"bonus_agorot": 6000}))
	res := w.dad.Do("POST", grantPath(created), map[string]any{"kid_id": w.ann})
	if res.Status != http.StatusCreated {
		t.Fatalf("grant: %d %s", res.Status, res.Body)
	}
	var award map[string]any
	res.JSON(&award)
	if award["status"] != "waiting" || award["waiting_reason"] != "monthly_limit" {
		t.Fatalf("award = %v, want waiting for monthly_limit", award)
	}
	if n := w.bonusRows(t); n != 0 {
		t.Fatalf("bonus entries = %d, want 0", n)
	}
}

func TestAchievement_CreateRequestKinds(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	cases := []struct {
		kind  string
		extra map[string]any
		day   any
	}{
		{"requests_deposited", map[string]any{"target_count": 1}, nil},
		{"requests_on_time", map[string]any{"target_count": 3, "day_of_month": 20}, float64(20)},
	}
	for _, c := range cases {
		t.Run(c.kind, func(t *testing.T) {
			created := createAchievement(t, dad, achievementBody(c.kind, c.extra))
			if created["day_of_month"] != c.day {
				t.Fatalf("day_of_month = %v, want %v", created["day_of_month"], c.day)
			}
		})
	}
}

func TestAchievement_RequestKindValidation(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	cases := []struct {
		name  string
		kind  string
		extra map[string]any
	}{
		{"deposited missing count", "requests_deposited", nil},
		{"deposited with a day", "requests_deposited", map[string]any{"target_count": 1, "day_of_month": 20}},
		{"deposited with a threshold", "requests_deposited", map[string]any{"target_count": 1, "threshold_agorot": 100}},
		{"on time missing count", "requests_on_time", map[string]any{"day_of_month": 20}},
		{"on time missing day", "requests_on_time", map[string]any{"target_count": 3}},
		{"on time day zero", "requests_on_time", map[string]any{"target_count": 3, "day_of_month": 0}},
		{"on time day 29", "requests_on_time", map[string]any{"target_count": 3, "day_of_month": 29}},
		{"on time with a threshold", "requests_on_time", map[string]any{"target_count": 3, "day_of_month": 20, "threshold_agorot": 100}},
		{"parent awarded with a day", "parent_awarded", map[string]any{"day_of_month": 20}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			res := dad.Do("POST", achievementsPath, achievementBody(c.kind, c.extra))
			if res.Status != http.StatusBadRequest || res.ErrorCode() != "invalid_input" {
				t.Fatalf("want 400 invalid_input, got %d %s", res.Status, res.Body)
			}
		})
	}
}

func TestAchievement_DayOfMonthLockedAfterFirstAward(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	api.SeedKid("ann", kidPassword)
	created := createAchievement(t, dad, achievementBody("requests_on_time", map[string]any{"target_count": 3, "day_of_month": 20}))
	id := int64(created["id"].(float64))
	if _, err := api.DB.Exec(`INSERT INTO awards (kid_id, source_kind, achievement_id, title, recap_month, earned_on, bonus_agorot, status)
		SELECT id, 'achievement', $1, 'Goal', '2026-01-01', '2026-01-15', 0, 'no_bonus' FROM users WHERE username = 'ann'`, id); err != nil {
		t.Fatal(err)
	}
	if res := dad.Do("PATCH", achievementURL(created), map[string]any{"day_of_month": 21}); res.Status != http.StatusConflict || res.ErrorCode() != "conflict" {
		t.Fatalf("change day after award: want 409 conflict, got %d %s", res.Status, res.Body)
	}
	if res := dad.Do("PATCH", achievementURL(created), map[string]any{"name": "Renamed", "day_of_month": 20}); res.Status != http.StatusOK {
		t.Fatalf("edit presentation and resend day after award: %d %s", res.Status, res.Body)
	}
}

// The two starter request achievements from migration 0007 are ordinary rows: a parent can rename
// them, the on-time day stays, and both can be deleted through the API.
func TestStarter_RequestAchievementsAreEditableAndDeletableThroughTheAPI(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	var list []map[string]any
	res := dad.Do("GET", achievementsPath, nil)
	res.JSON(&list)
	byName := map[string]map[string]any{}
	for _, a := range list {
		byName[a["name"].(string)] = a
	}
	first, onTime := byName["בקשה ראשונה"], byName["בזמן ×3"]
	if first == nil || onTime == nil {
		t.Fatalf("starter request achievements missing from %v", list)
	}
	if onTime["day_of_month"] != float64(20) {
		t.Fatalf("starter on-time day = %v, want 20", onTime["day_of_month"])
	}
	if res := dad.Do("PATCH", achievementURL(onTime), map[string]any{"name": "renamed"}); res.Status != 200 {
		t.Fatalf("rename on-time starter: %d %s", res.Status, res.Body)
	}
	var renamed map[string]any
	res = dad.Do("PATCH", achievementURL(onTime), map[string]any{"description": "kept"})
	res.JSON(&renamed)
	if res.Status != 200 || renamed["day_of_month"] != float64(20) || renamed["target_count"] != float64(3) {
		t.Fatalf("day or count after patch: %d %s", res.Status, res.Body)
	}
	for _, a := range []map[string]any{first, onTime} {
		if res := dad.Do("DELETE", achievementURL(a), nil); res.Status != http.StatusNoContent {
			t.Fatalf("delete starter %v: %d %s", a["name"], res.Status, res.Body)
		}
	}
	res = dad.Do("GET", achievementsPath, nil)
	res.JSON(&list)
	if len(list) != starterAchievementCount-2 {
		t.Fatalf("visible achievements after deletes = %d, want %d", len(list), starterAchievementCount-2)
	}
}
