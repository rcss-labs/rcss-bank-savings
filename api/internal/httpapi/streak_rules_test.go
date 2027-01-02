package httpapi_test

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/testutil"
)

const streakRulesPath = "/api/v1/rewards/streak-rules"

type streakRuleView struct {
	ID                 int64   `json:"id"`
	Name               string  `json:"name"`
	AppliesToAll       bool    `json:"applies_to_all"`
	KidIDs             []int64 `json:"kid_ids"`
	AmountAgorot       int64   `json:"amount_agorot"`
	Months             int     `json:"months"`
	BonusAgorot        int64   `json:"bonus_agorot"`
	Repeats            bool    `json:"repeats"`
	Active             bool    `json:"active"`
	CountsFrom         string  `json:"counts_from"`
	BelowMinimumKidIDs []int64 `json:"below_minimum_kid_ids"`
}

// streakWorld is a parent and two kids (default minimum saving 2000 agorot each).
type streakWorld struct {
	api        *testutil.API
	dad        *testutil.Client
	ann, ben   int64
	annClient  *testutil.Client
	benDisplay string
}

func newStreakWorld(t *testing.T) *streakWorld {
	t.Helper()
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	ann := api.SeedKid("ann", kidPassword)
	api.SeedKid("ben", kidPassword)
	w := &streakWorld{api: api, dad: dad, annClient: ann, ann: ann.UserID, benDisplay: "ben"}
	if err := api.DB.QueryRow(`SELECT id FROM users WHERE username = 'ben'`).Scan(&w.ben); err != nil {
		t.Fatal(err)
	}
	return w
}

func (w *streakWorld) setMinimum(t *testing.T, kidID, agorot int64) {
	t.Helper()
	if _, err := w.api.DB.Exec(`UPDATE users SET min_saving_agorot = $1 WHERE id = $2`, agorot, kidID); err != nil {
		t.Fatal(err)
	}
}

func validStreakRule(overrides map[string]any) map[string]any {
	body := map[string]any{"name": "Steady", "applies_to_all": true, "amount_agorot": 3000, "months": 3, "bonus_agorot": 1000, "repeats": true}
	for k, v := range overrides {
		body[k] = v
	}
	return body
}

func (w *streakWorld) create(t *testing.T, overrides map[string]any) streakRuleView {
	t.Helper()
	res := w.dad.Do("POST", streakRulesPath, validStreakRule(overrides))
	if res.Status != http.StatusCreated {
		t.Fatalf("create streak rule: %d %s", res.Status, res.Body)
	}
	var rule streakRuleView
	res.JSON(&rule)
	return rule
}

func (w *streakWorld) patch(t *testing.T, id int64, body map[string]any) *testutil.Response {
	t.Helper()
	return w.dad.Do("PATCH", fmt.Sprintf("%s/%d", streakRulesPath, id), body)
}

func (w *streakWorld) mustPatch(t *testing.T, id int64, body map[string]any) streakRuleView {
	t.Helper()
	res := w.patch(t, id, body)
	if res.Status != http.StatusOK {
		t.Fatalf("patch streak rule: %d %s", res.Status, res.Body)
	}
	var rule streakRuleView
	res.JSON(&rule)
	return rule
}

func (w *streakWorld) list(t *testing.T) []streakRuleView {
	t.Helper()
	res := w.dad.Do("GET", streakRulesPath, nil)
	if res.Status != http.StatusOK {
		t.Fatalf("list streak rules: %d %s", res.Status, res.Body)
	}
	var rules []streakRuleView
	res.JSON(&rules)
	return rules
}

func (w *streakWorld) find(t *testing.T, id int64) (streakRuleView, bool) {
	t.Helper()
	for _, r := range w.list(t) {
		if r.ID == id {
			return r, true
		}
	}
	return streakRuleView{}, false
}

// seedProgress gives both kids a progress row of the given run and completions.
func (w *streakWorld) seedProgress(t *testing.T, ruleID int64, run, completions int) {
	t.Helper()
	for _, kid := range []int64{w.ann, w.ben} {
		if _, err := w.api.DB.Exec(`INSERT INTO streak_progress (rule_id, kid_id, run_count, completions) VALUES ($1, $2, $3, $4)`,
			ruleID, kid, run, completions); err != nil {
			t.Fatal(err)
		}
	}
}

func (w *streakWorld) progress(t *testing.T, ruleID, kidID int64) [2]int {
	t.Helper()
	var p [2]int
	if err := w.api.DB.QueryRow(`SELECT run_count, completions FROM streak_progress WHERE rule_id = $1 AND kid_id = $2`, ruleID, kidID).Scan(&p[0], &p[1]); err != nil {
		t.Fatal(err)
	}
	return p
}

func (w *streakWorld) countsFrom(t *testing.T, ruleID int64) string {
	t.Helper()
	var s string
	if err := w.api.DB.QueryRow(`SELECT to_char(counts_from, 'YYYY-MM-DD') FROM streak_rules WHERE id = $1`, ruleID).Scan(&s); err != nil {
		t.Fatal(err)
	}
	return s
}

// moveClock sets the clock and signs the parent in again, as sessions do not survive a jump in time.
func (w *streakWorld) moveClock(t *testing.T, month time.Month, day int) {
	t.Helper()
	loc, err := time.LoadLocation("Asia/Jerusalem")
	if err != nil {
		t.Fatal(err)
	}
	w.api.Clock.Set(time.Date(2026, month, day, 9, 0, 0, 0, loc))
	w.dad = w.api.LoginAs("dad", parentPassword)
}

func TestStreakRule_CreateListUpdateDelete(t *testing.T) {
	w := newStreakWorld(t)
	created := w.create(t, map[string]any{"applies_to_all": false, "kid_ids": []int64{w.ann}})
	if created.Name != "Steady" || created.AmountAgorot != 3000 || created.Months != 3 || created.BonusAgorot != 1000 ||
		!created.Repeats || !created.Active || created.AppliesToAll || !slices.Equal(created.KidIDs, []int64{w.ann}) {
		t.Fatalf("created = %+v", created)
	}
	if created.CountsFrom != "2026-06-01" {
		t.Fatalf("counts_from = %q, want the first of today's month", created.CountsFrom)
	}
	if created.BelowMinimumKidIDs == nil || len(created.BelowMinimumKidIDs) != 0 {
		t.Fatalf("below_minimum_kid_ids = %v, want an empty list", created.BelowMinimumKidIDs)
	}

	listed := w.list(t)
	if len(listed) != 3 { // the two starter rules plus this one
		t.Fatalf("listed %d rules, want 3", len(listed))
	}
	if got, ok := w.find(t, created.ID); !ok || got.Name != "Steady" {
		t.Fatalf("created rule missing from the list: %+v", listed)
	}

	updated := w.mustPatch(t, created.ID, map[string]any{"name": "Steadier", "bonus_agorot": 1500, "repeats": false, "kid_ids": []int64{w.ann, w.ben}})
	if updated.Name != "Steadier" || updated.BonusAgorot != 1500 || updated.Repeats || !slices.Equal(updated.KidIDs, []int64{w.ann, w.ben}) {
		t.Fatalf("updated = %+v", updated)
	}
	switched := w.mustPatch(t, created.ID, map[string]any{"applies_to_all": true, "kid_ids": []int64{}})
	if !switched.AppliesToAll || len(switched.KidIDs) != 0 {
		t.Fatalf("switched to all kids = %+v", switched)
	}

	if res := w.dad.Do("DELETE", fmt.Sprintf("%s/%d", streakRulesPath, created.ID), nil); res.Status != http.StatusNoContent {
		t.Fatalf("delete: %d %s", res.Status, res.Body)
	}
	if _, ok := w.find(t, created.ID); ok {
		t.Fatal("deleted rule is still listed")
	}
	var deleted bool
	if err := w.api.DB.QueryRow(`SELECT deleted_at IS NOT NULL FROM streak_rules WHERE id = $1`, created.ID).Scan(&deleted); err != nil || !deleted {
		t.Fatalf("rule row should be soft-deleted, not removed: %v %v", deleted, err)
	}
	if res := w.dad.Do("DELETE", fmt.Sprintf("%s/%d", streakRulesPath, created.ID), nil); res.Status != http.StatusNotFound {
		t.Fatalf("second delete: %d %s", res.Status, res.Body)
	}
	if res := w.patch(t, created.ID, map[string]any{"name": "x"}); res.Status != http.StatusNotFound {
		t.Fatalf("patch a deleted rule: %d %s", res.Status, res.Body)
	}
	if res := w.dad.Do("PATCH", streakRulesPath+"/999999", map[string]any{"name": "x"}); res.Status != http.StatusNotFound || res.ErrorCode() != "not_found" {
		t.Fatalf("patch unknown id: %d %s", res.Status, res.Body)
	}
}

func TestStreakRule_AmountMustExceedEveryKidsMinimum(t *testing.T) {
	w := newStreakWorld(t)
	w.setMinimum(t, w.ann, 2000)
	w.setMinimum(t, w.ben, 2000)

	res := w.dad.Do("POST", streakRulesPath, validStreakRule(map[string]any{"amount_agorot": 2000}))
	if res.Status != http.StatusConflict || res.ErrorCode() != "streak_amount_too_low" {
		t.Fatalf("amount equal to the minimum: %d %s", res.Status, res.Body)
	}
	rule := w.create(t, map[string]any{"amount_agorot": 2001})

	w.setMinimum(t, w.ben, 4000)
	res = w.dad.Do("POST", streakRulesPath, validStreakRule(map[string]any{"amount_agorot": 3000}))
	if res.Status != http.StatusConflict || res.ErrorCode() != "streak_amount_too_low" || !strings.Contains(string(res.Body), w.benDisplay) {
		t.Fatalf("all kids, one with a higher minimum: %d %s", res.Status, res.Body)
	}
	limited := w.create(t, map[string]any{"amount_agorot": 3000, "applies_to_all": false, "kid_ids": []int64{w.ann}})

	// Updates that change the amount or the kids are checked too.
	if res := w.patch(t, limited.ID, map[string]any{"kid_ids": []int64{w.ann, w.ben}}); res.Status != http.StatusConflict || res.ErrorCode() != "streak_amount_too_low" {
		t.Fatalf("adding a kid whose minimum is too high: %d %s", res.Status, res.Body)
	}
	if res := w.patch(t, limited.ID, map[string]any{"applies_to_all": true, "kid_ids": []int64{}}); res.Status != http.StatusConflict {
		t.Fatalf("switching to all kids: %d %s", res.Status, res.Body)
	}
	if res := w.patch(t, limited.ID, map[string]any{"amount_agorot": 2000}); res.Status != http.StatusConflict {
		t.Fatalf("lowering the amount to the minimum: %d %s", res.Status, res.Body)
	}
	// An update that touches neither is not re-checked, so a rule a kid's minimum has overtaken can still be renamed.
	w.setMinimum(t, w.ann, 5000)
	w.mustPatch(t, rule.ID, map[string]any{"name": "Still editable"})
}

func TestStreakRule_Validation(t *testing.T) {
	w := newStreakWorld(t)
	long := func(n int) string { return strings.Repeat("a", n) }
	invalid := []struct {
		name      string
		overrides map[string]any
	}{
		{"empty name", map[string]any{"name": ""}},
		{"blank name", map[string]any{"name": "   "}},
		{"name over 100", map[string]any{"name": long(101)}},
		{"amount zero", map[string]any{"amount_agorot": 0}},
		{"amount negative", map[string]any{"amount_agorot": -5}},
		{"amount over max", map[string]any{"amount_agorot": 10_000_000_001}},
		{"months zero", map[string]any{"months": 0}},
		{"months negative", map[string]any{"months": -1}},
		{"months 37", map[string]any{"months": 37}},
		{"bonus negative", map[string]any{"bonus_agorot": -1}},
		{"bonus over max", map[string]any{"bonus_agorot": 10_000_000_001}},
		{"neither all nor kids", map[string]any{"applies_to_all": false}},
		{"empty kid list", map[string]any{"applies_to_all": false, "kid_ids": []int64{}}},
		{"all and kids", map[string]any{"applies_to_all": true, "kid_ids": []int64{w.ann}}},
		{"unknown kid", map[string]any{"applies_to_all": false, "kid_ids": []int64{999999}}},
		{"parent as kid", map[string]any{"applies_to_all": false, "kid_ids": []int64{w.dad.UserID}}},
	}
	for _, tc := range invalid {
		t.Run(tc.name, func(t *testing.T) {
			res := w.dad.Do("POST", streakRulesPath, validStreakRule(tc.overrides))
			if res.Status != http.StatusBadRequest || res.ErrorCode() != "invalid_input" {
				t.Fatalf("want 400 invalid_input, got %d %s", res.Status, res.Body)
			}
		})
	}
	valid := []struct {
		name      string
		overrides map[string]any
	}{
		{"name of 100", map[string]any{"name": long(100)}},
		{"amount at max", map[string]any{"amount_agorot": 10_000_000_000}},
		{"months 1", map[string]any{"months": 1}},
		{"months 36", map[string]any{"months": 36}},
		{"bonus zero", map[string]any{"bonus_agorot": 0}},
		{"bonus at max", map[string]any{"bonus_agorot": 10_000_000_000}},
	}
	for _, tc := range valid {
		t.Run(tc.name, func(t *testing.T) { w.create(t, tc.overrides) })
	}

	rule := w.create(t, nil)
	for name, patch := range map[string]map[string]any{
		"patch months zero":   {"months": 0},
		"patch empty name":    {"name": ""},
		"patch unknown key":   {"colour": "red"},
		"patch kids with all": {"kid_ids": []int64{w.ann}},
	} {
		if res := w.patch(t, rule.ID, patch); res.Status != http.StatusBadRequest || res.ErrorCode() != "invalid_input" {
			t.Errorf("%s: %d %s", name, res.Status, res.Body)
		}
	}
}

func TestStreakRule_EditAmountOrLengthRestartsProgress(t *testing.T) {
	for _, tc := range []struct {
		name  string
		patch map[string]any
	}{
		{"amount", map[string]any{"amount_agorot": 3500}},
		{"months", map[string]any{"months": 4}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			w := newStreakWorld(t)
			rule := w.create(t, nil)
			w.seedProgress(t, rule.ID, 2, 1)
			w.moveClock(t, time.August, 10)

			updated := w.mustPatch(t, rule.ID, tc.patch)
			for _, kid := range []int64{w.ann, w.ben} {
				if got := w.progress(t, rule.ID, kid); got != [2]int{0, 1} {
					t.Errorf("kid %d progress {run, completions} = %v, want {0, 1}", kid, got)
				}
			}
			if updated.CountsFrom != "2026-08-01" || w.countsFrom(t, rule.ID) != "2026-08-01" {
				t.Errorf("counts_from = %q, want 2026-08-01", updated.CountsFrom)
			}
		})
	}
}

func TestStreakRule_EditNameOrBonusKeepsProgress(t *testing.T) {
	w := newStreakWorld(t)
	rule := w.create(t, nil)
	w.seedProgress(t, rule.ID, 2, 1)
	w.moveClock(t, time.August, 10)

	updated := w.mustPatch(t, rule.ID, map[string]any{"name": "Renamed", "bonus_agorot": 2000, "repeats": false})
	for _, kid := range []int64{w.ann, w.ben} {
		if got := w.progress(t, rule.ID, kid); got != [2]int{2, 1} {
			t.Errorf("kid %d progress = %v, want {2, 1}", kid, got)
		}
	}
	if updated.CountsFrom != "2026-06-01" {
		t.Errorf("counts_from = %q, want it unchanged", updated.CountsFrom)
	}
	w.mustPatch(t, rule.ID, map[string]any{"applies_to_all": false, "kid_ids": []int64{w.ann}})
	if got := w.progress(t, rule.ID, w.ann); got != [2]int{2, 1} {
		t.Errorf("progress after changing the kids = %v, want {2, 1}", got)
	}
}

func TestStreakRule_DeactivateResetsRun_ReactivateMovesCountsFrom(t *testing.T) {
	w := newStreakWorld(t)
	rule := w.create(t, nil)
	w.seedProgress(t, rule.ID, 2, 1)

	w.moveClock(t, time.July, 5)
	off := w.mustPatch(t, rule.ID, map[string]any{"active": false})
	if off.Active || off.CountsFrom != "2026-06-01" {
		t.Fatalf("deactivated = %+v", off)
	}
	for _, kid := range []int64{w.ann, w.ben} {
		if got := w.progress(t, rule.ID, kid); got != [2]int{0, 1} {
			t.Errorf("kid %d progress after deactivating = %v, want {0, 1}", kid, got)
		}
	}

	w.moveClock(t, time.September, 20)
	on := w.mustPatch(t, rule.ID, map[string]any{"active": true})
	if !on.Active || on.CountsFrom != "2026-09-01" {
		t.Fatalf("reactivated = %+v", on)
	}
	// Saving the same value again is not a reactivation.
	w.moveClock(t, time.October, 3)
	if again := w.mustPatch(t, rule.ID, map[string]any{"active": true}); again.CountsFrom != "2026-09-01" {
		t.Errorf("counts_from after a no-op active=true = %q, want 2026-09-01", again.CountsFrom)
	}
}

func TestStreakRule_FlagsKidsWhoseMinimumCaughtUp(t *testing.T) {
	w := newStreakWorld(t)
	rule := w.create(t, map[string]any{"amount_agorot": 3000})
	w.setMinimum(t, w.ben, 3000)
	got, ok := w.find(t, rule.ID)
	if !ok || !slices.Equal(got.BelowMinimumKidIDs, []int64{w.ben}) {
		t.Fatalf("below_minimum_kid_ids = %v, want [%d]", got.BelowMinimumKidIDs, w.ben)
	}
	limited := w.mustPatch(t, rule.ID, map[string]any{"applies_to_all": false, "kid_ids": []int64{w.ann}})
	if len(limited.BelowMinimumKidIDs) != 0 {
		t.Fatalf("a rule limited to ann should flag nobody, got %v", limited.BelowMinimumKidIDs)
	}
}

func TestStreakRule_DeleteKeepsAwardHistory(t *testing.T) {
	w := newStreakWorld(t)
	rule := w.create(t, nil)
	if _, err := w.api.DB.Exec(`INSERT INTO awards (kid_id, source_kind, streak_rule_id, title, period_month, recap_month, earned_on, bonus_agorot, status)
		VALUES ($1, 'streak', $2, 'Steady', '2026-05-01', '2026-06-01', '2026-06-01', 1000, 'due')`, w.ann, rule.ID); err != nil {
		t.Fatal(err)
	}
	if res := w.dad.Do("DELETE", fmt.Sprintf("%s/%d", streakRulesPath, rule.ID), nil); res.Status != http.StatusNoContent {
		t.Fatalf("delete: %d %s", res.Status, res.Body)
	}
	var title string
	var status string
	if err := w.api.DB.QueryRow(`SELECT title, status FROM awards WHERE streak_rule_id = $1`, rule.ID).Scan(&title, &status); err != nil {
		t.Fatalf("award should survive its rule: %v", err)
	}
	if title != "Steady" || status != "due" {
		t.Fatalf("award = %q %q", title, status)
	}
}

func TestStreakRule_KidForbidden(t *testing.T) {
	w := newStreakWorld(t)
	rule := w.create(t, nil)
	for _, c := range []struct{ method, path string }{
		{"GET", streakRulesPath}, {"POST", streakRulesPath},
		{"PATCH", fmt.Sprintf("%s/%d", streakRulesPath, rule.ID)}, {"DELETE", fmt.Sprintf("%s/%d", streakRulesPath, rule.ID)},
	} {
		res := w.annClient.Do(c.method, c.path, validStreakRule(nil))
		if res.Status != http.StatusForbidden || res.ErrorCode() != "forbidden" {
			t.Errorf("%s %s as a kid: %d %s", c.method, c.path, res.Status, res.Body)
		}
	}
	if _, ok := w.find(t, rule.ID); !ok {
		t.Fatal("the rule should be untouched")
	}
}

func TestStreakRule_ChangesAreAudited(t *testing.T) {
	w := newStreakWorld(t)
	rule := w.create(t, nil)
	w.mustPatch(t, rule.ID, map[string]any{"name": "Renamed"})
	if res := w.dad.Do("DELETE", fmt.Sprintf("%s/%d", streakRulesPath, rule.ID), nil); res.Status != http.StatusNoContent {
		t.Fatalf("delete: %d %s", res.Status, res.Body)
	}
	for _, action := range []string{"streak_rule.create", "streak_rule.update", "streak_rule.delete"} {
		var count int
		if err := w.api.DB.QueryRow(`SELECT count(*) FROM audit_log WHERE action = $1 AND subject_type = 'streak_rule' AND subject_id = $2 AND actor_id = $3`,
			action, rule.ID, w.dad.UserID).Scan(&count); err != nil {
			t.Fatal(err)
		}
		if count != 1 {
			t.Errorf("%s audit rows = %d, want 1", action, count)
		}
	}
	// A refused change is not audited.
	var before, after int
	if err := w.api.DB.QueryRow(`SELECT count(*) FROM audit_log`).Scan(&before); err != nil {
		t.Fatal(err)
	}
	w.dad.Do("POST", streakRulesPath, validStreakRule(map[string]any{"months": 0}))
	if err := w.api.DB.QueryRow(`SELECT count(*) FROM audit_log`).Scan(&after); err != nil {
		t.Fatal(err)
	}
	if before != after {
		t.Errorf("a refused create wrote %d audit rows", after-before)
	}
}

func TestStreakRule_DeactivatedKidDoesNotBlockEditingTheRule(t *testing.T) {
	w := newStreakWorld(t)
	rule := w.create(t, map[string]any{"applies_to_all": false, "kid_ids": []int64{w.ann, w.ben}})
	if _, err := w.api.DB.Exec(`UPDATE users SET active = false WHERE id = $1`, w.ben); err != nil {
		t.Fatal(err)
	}
	updated := w.mustPatch(t, rule.ID, map[string]any{"amount_agorot": 3500})
	if updated.AmountAgorot != 3500 {
		t.Fatalf("amount = %d, want 3500", updated.AmountAgorot)
	}
	// Adding a deactivated kid is still refused.
	other := w.create(t, map[string]any{"applies_to_all": false, "kid_ids": []int64{w.ann}})
	if res := w.patch(t, other.ID, map[string]any{"kid_ids": []int64{w.ann, w.ben}}); res.Status != http.StatusBadRequest {
		t.Fatalf("adding an inactive kid: %d %s", res.Status, res.Body)
	}
}

func TestStreakRule_SameIdempotencyKeyCreatesOnce(t *testing.T) {
	w := newStreakWorld(t)
	assertRepeatSafeCreate(t, w.api, w.dad, streakRulesPath,
		validStreakRule(nil), validStreakRule(map[string]any{"bonus_agorot": 2000}), "streak_rules")
}
