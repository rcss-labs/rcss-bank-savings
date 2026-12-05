package httpapi_test

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/testutil"
)

type recapItemOut struct {
	ID    int64  `json:"id"`
	Name  string `json:"name"`
	Icon  string `json:"icon"`
	Bonus int64  `json:"bonus_agorot"`
}

type recapOut struct {
	Month string `json:"month"`
	Seen  bool   `json:"seen"`
	Data  struct {
		PocketMoneyDeposited int64 `json:"pocket_money_deposited_agorot"`
		OtherDeposited       int64 `json:"other_deposited_agorot"`
		InterestEarned       int64 `json:"interest_earned_agorot"`
		BonusesPaid          int64 `json:"bonuses_paid_agorot"`
		RequestsMade         int   `json:"requests_made"`
		RequestsDeposited    int   `json:"requests_deposited"`
		Streaks              []struct {
			RuleID    int64  `json:"rule_id"`
			Name      string `json:"name"`
			Run       int    `json:"run"`
			Months    int    `json:"months"`
			Qualified bool   `json:"qualified"`
			Completed bool   `json:"completed"`
		} `json:"streaks"`
		ChallengesCompleted []recapItemOut `json:"challenges_completed"`
		AchievementsEarned  []recapItemOut `json:"achievements_earned"`
		Goals               []struct {
			PlanID     int64  `json:"plan_id"`
			Name       string `json:"name"`
			GoalAmount int64  `json:"goal_amount_agorot"`
			Balance    int64  `json:"balance_agorot"`
			Remaining  int64  `json:"remaining_agorot"`
			Reached    bool   `json:"reached"`
		} `json:"goals"`
	} `json:"data"`
}

// recapWorld is a parent, kid noa and noa's plan opened on 2026-06-15. The starter streak rules are
// switched off so each test sees only the rules it adds.
type recapWorld struct {
	t      *testing.T
	api    *testutil.API
	kidID  int64
	planID int64
}

func newRecapWorld(t *testing.T) *recapWorld {
	t.Helper()
	api := testutil.NewAPI(t)
	setToday(t, api, 2026, time.June, 15)
	dad := api.SeedParent("dad", parentPassword)
	kid := api.SeedKid("noa", kidPassword)
	body := validPlanType()
	body["withdrawal_rule"], body["penalty_months"] = "free", 0
	pt := createPlanType(t, dad, body)
	plan := openPlan(t, dad, map[string]any{"kid_id": kid.UserID, "plan_type_id": pt["id"], "name": "Savings"})
	w := &recapWorld{t: t, api: api, kidID: kid.UserID, planID: planID(plan)}
	w.exec(`UPDATE streak_rules SET active = false`)
	w.exec(`UPDATE users SET min_saving_agorot = 1000 WHERE id = $1`, w.kidID)
	return w
}

func (w *recapWorld) exec(query string, args ...any) {
	w.t.Helper()
	if _, err := w.api.DB.Exec(query, args...); err != nil {
		w.t.Fatal(err)
	}
}

func (w *recapWorld) entry(planID int64, kind, source, day string, amount int64) {
	w.t.Helper()
	var src any
	if source != "" {
		src = source
	}
	w.exec(`INSERT INTO ledger_entries (plan_id, kind, amount_agorot, source, effective_date) VALUES ($1, $2, $3, $4, $5)`,
		planID, kind, amount, src, day)
}

// addRule adds a one-time rule for every kid that counts from June 2026.
func (w *recapWorld) addRule(name string, amount int64, months int) int64 {
	w.t.Helper()
	var id int64
	err := w.api.DB.QueryRow(`INSERT INTO streak_rules (name, applies_to_all, amount_agorot, months, bonus_agorot, repeats, active, counts_from)
		VALUES ($1, true, $2, $3, 0, false, true, '2026-06-01') RETURNING id`, name, amount, months).Scan(&id)
	if err != nil {
		w.t.Fatal(err)
	}
	return id
}

func (w *recapWorld) setGoal(amount int64) {
	w.exec(`UPDATE plans SET is_goal = true, goal_name = 'Bike', goal_amount_agorot = $2 WHERE id = $1`, w.planID, amount)
}

// closeJune moves the clock to 2 July and runs the interest job, which closes the kid's June.
func (w *recapWorld) closeJune() {
	w.t.Helper()
	setToday(w.t, w.api, 2026, time.July, 2)
	w.api.RunJob()
}

func (w *recapWorld) kidClient() *testutil.Client { return w.api.LoginAs("noa", kidPassword) }
func (w *recapWorld) dadClient() *testutil.Client { return w.api.LoginAs("dad", parentPassword) }

func (w *recapWorld) recaps(c *testutil.Client, kidID int64) []recapOut {
	w.t.Helper()
	var out []recapOut
	get(w.t, c, fmt.Sprintf("/api/v1/kids/%d/recaps", kidID), &out)
	return out
}

func (w *recapWorld) rowCount() int {
	w.t.Helper()
	var n int
	if err := w.api.DB.QueryRow(`SELECT count(*) FROM monthly_recaps WHERE kid_id = $1`, w.kidID).Scan(&n); err != nil {
		w.t.Fatal(err)
	}
	return n
}

func (w *recapWorld) juneInterest() int64 {
	w.t.Helper()
	var n int64
	err := w.api.DB.QueryRow(`SELECT coalesce(sum(amount_agorot), 0) FROM ledger_entries
		WHERE plan_id = $1 AND kind = 'interest' AND interest_month = '2026-06-01'`, w.planID).Scan(&n)
	if err != nil {
		w.t.Fatal(err)
	}
	return n
}

func TestRecap_WrittenWhenTheMonthCloses_WithTheMonthsFigures(t *testing.T) {
	w := newRecapWorld(t)
	w.setGoal(66740)
	rule := w.addRule("Three thousand", 3000, 1)
	w.entry(w.planID, "deposit", "pocket_money", "2026-06-16", 3000)
	w.entry(w.planID, "deposit", "external", "2026-06-20", 5000)
	w.closeJune()

	interest := w.juneInterest()
	if interest <= 0 {
		t.Fatalf("test setup: June interest = %d, want some", interest)
	}
	recaps := w.recaps(w.kidClient(), w.kidID)
	if len(recaps) != 1 || recaps[0].Month != "2026-06-01" || recaps[0].Seen {
		t.Fatalf("recaps = %+v, want one unseen recap for 2026-06-01", recaps)
	}
	data := recaps[0].Data
	if data.PocketMoneyDeposited != 3000 || data.OtherDeposited != 5000 || data.InterestEarned != interest || data.BonusesPaid != 0 {
		t.Errorf("figures = pocket %d other %d interest %d bonus %d, want 3000 5000 %d 0",
			data.PocketMoneyDeposited, data.OtherDeposited, data.InterestEarned, data.BonusesPaid, interest)
	}
	if len(data.Streaks) != 1 || data.Streaks[0].RuleID != rule || data.Streaks[0].Name != "Three thousand" ||
		!data.Streaks[0].Completed || !data.Streaks[0].Qualified || data.Streaks[0].Months != 1 {
		t.Errorf("streaks = %+v, want the one completed rule", data.Streaks)
	}
	// June's interest is dated after the month's last day, so the balance that day is the deposits alone.
	const balance = 8000
	if len(data.Goals) != 1 || data.Goals[0].PlanID != w.planID || data.Goals[0].Name != "Bike" ||
		data.Goals[0].GoalAmount != 66740 || data.Goals[0].Balance != balance || data.Goals[0].Remaining != 66740-balance || data.Goals[0].Reached {
		t.Errorf("goals = %+v, want the bike goal %d away", data.Goals, 66740-balance)
	}
}

func TestRecap_OncePerMonth_AndNotRewrittenByLaterRuns(t *testing.T) {
	w := newRecapWorld(t)
	w.entry(w.planID, "deposit", "pocket_money", "2026-06-16", 3000)
	w.closeJune()
	var before string
	if err := w.api.DB.QueryRow(`SELECT data::text || created_at::text FROM monthly_recaps WHERE kid_id = $1`, w.kidID).Scan(&before); err != nil {
		t.Fatal(err)
	}
	w.entry(w.planID, "deposit", "pocket_money", "2026-06-25", 9000) // a late June deposit must not reach the stored recap
	w.api.RunJob()
	setToday(t, w.api, 2026, time.July, 20)
	w.api.RunJob()
	var after string
	if err := w.api.DB.QueryRow(`SELECT data::text || created_at::text FROM monthly_recaps WHERE kid_id = $1 AND month = '2026-06-01'`, w.kidID).Scan(&after); err != nil {
		t.Fatal(err)
	}
	if w.rowCount() != 1 || after != before {
		t.Errorf("recap rows = %d, stored recap changed: %v", w.rowCount(), after != before)
	}
}

func TestRecap_IsASnapshot(t *testing.T) {
	w := newRecapWorld(t)
	w.setGoal(66740)
	rule := w.addRule("Original rule", 3000, 1)
	w.entry(w.planID, "deposit", "pocket_money", "2026-06-16", 3000)
	w.closeJune()
	kid := w.kidClient()
	before := w.recaps(kid, w.kidID)

	w.exec(`UPDATE plans SET name = 'Renamed', goal_name = 'Car' WHERE id = $1`, w.planID)
	w.exec(`UPDATE streak_rules SET name = 'Renamed rule' WHERE id = $1`, rule)
	after := w.recaps(kid, w.kidID)
	if fmt.Sprint(before) != fmt.Sprint(after) {
		t.Errorf("recap changed after renames:\nbefore %+v\nafter  %+v", before, after)
	}
	if after[0].Data.Goals[0].Name != "Bike" || after[0].Data.Streaks[0].Name != "Original rule" {
		t.Errorf("names = %q / %q, want the names as they were", after[0].Data.Goals[0].Name, after[0].Data.Streaks[0].Name)
	}
}

func TestRecap_UnseenUntilTheKidMarksIt(t *testing.T) {
	w := newRecapWorld(t)
	w.entry(w.planID, "deposit", "pocket_money", "2026-06-16", 3000)
	w.closeJune()
	dad, kid := w.dadClient(), w.kidClient()
	path := fmt.Sprintf("/api/v1/kids/%d/recaps/2026-06/seen", w.kidID)

	if got := w.recaps(dad, w.kidID); len(got) != 1 || got[0].Seen {
		t.Fatalf("parent's list = %+v, want one unseen recap", got)
	}
	if got := w.recaps(dad, w.kidID); got[0].Seen {
		t.Fatal("a parent's GET marked the recap as seen")
	}
	if res := kid.Do("POST", path, nil); res.Status != http.StatusNoContent {
		t.Fatalf("first mark: %d %s", res.Status, res.Body)
	}
	if got := w.recaps(kid, w.kidID); !got[0].Seen {
		t.Fatal("recap not seen after the kid marked it")
	}
	var firstSeen string
	if err := w.api.DB.QueryRow(`SELECT seen_at::text FROM monthly_recaps WHERE kid_id = $1`, w.kidID).Scan(&firstSeen); err != nil {
		t.Fatal(err)
	}
	setToday(t, w.api, 2026, time.July, 3)
	if res := w.kidClient().Do("POST", path, nil); res.Status != http.StatusNoContent {
		t.Fatalf("second mark: %d %s", res.Status, res.Body)
	}
	var secondSeen string
	if err := w.api.DB.QueryRow(`SELECT seen_at::text FROM monthly_recaps WHERE kid_id = $1`, w.kidID).Scan(&secondSeen); err != nil {
		t.Fatal(err)
	}
	if secondSeen != firstSeen {
		t.Errorf("seen_at changed from %s to %s on a repeat mark", firstSeen, secondSeen)
	}
}

func TestRecap_MarkSeen_ParentForbidden_OtherKidNotFound_UnknownMonthNotFound(t *testing.T) {
	w := newRecapWorld(t)
	w.entry(w.planID, "deposit", "pocket_money", "2026-06-16", 3000)
	w.closeJune()
	ben := w.api.SeedKid("ben", kidPassword)
	path := func(kidID int64, month string) string {
		return fmt.Sprintf("/api/v1/kids/%d/recaps/%s/seen", kidID, month)
	}
	kid := w.kidClient()

	if res := w.dadClient().Do("POST", path(w.kidID, "2026-06"), nil); res.Status != http.StatusForbidden || res.ErrorCode() != "forbidden" {
		t.Errorf("parent: %d %s, want 403 forbidden", res.Status, res.Body)
	}
	if res := kid.Do("POST", path(ben.UserID, "2026-06"), nil); res.Status != http.StatusNotFound || res.ErrorCode() != "not_found" {
		t.Errorf("other kid: %d %s, want 404 not_found", res.Status, res.Body)
	}
	if res := kid.Do("POST", path(w.kidID, "2026-05"), nil); res.Status != http.StatusNotFound || res.ErrorCode() != "not_found" {
		t.Errorf("unknown month: %d %s, want 404 not_found", res.Status, res.Body)
	}
	var seen int
	if err := w.api.DB.QueryRow(`SELECT count(*) FROM monthly_recaps WHERE seen_at IS NOT NULL`).Scan(&seen); err != nil || seen != 0 {
		t.Errorf("refused calls marked %d recaps as seen (err %v)", seen, err)
	}
}

func TestRecap_MarkSeen_BadMonthFormatIsInvalidInput(t *testing.T) {
	w := newRecapWorld(t)
	kid := w.kidClient()
	for _, month := range []string{"2026-6", "2026-06-01", "june", "2026-13", "20260"} {
		res := kid.Do("POST", fmt.Sprintf("/api/v1/kids/%d/recaps/%s/seen", w.kidID, month), nil)
		if res.Status != http.StatusBadRequest || res.ErrorCode() != "invalid_input" {
			t.Errorf("month %q: %d %s, want 400 invalid_input", month, res.Status, res.Body)
		}
	}
}

func TestRecap_FeatureOff_NoneWritten(t *testing.T) {
	cases := map[string]string{
		"off for the bank": `UPDATE reward_settings SET recap_enabled = false WHERE kid_id IS NULL`,
		"off for the kid":  `INSERT INTO reward_settings (kid_id, recap_enabled) VALUES ((SELECT id FROM users WHERE username = 'noa'), false)`,
	}
	for name, query := range cases {
		t.Run(name, func(t *testing.T) {
			w := newRecapWorld(t)
			w.entry(w.planID, "deposit", "pocket_money", "2026-06-16", 3000)
			w.exec(query)
			w.closeJune()
			var months int
			if err := w.api.DB.QueryRow(`SELECT count(*) FROM kid_months WHERE kid_id = $1`, w.kidID).Scan(&months); err != nil || months == 0 {
				t.Fatalf("test setup: kid_months = %d (err %v), the month should still close", months, err)
			}
			if n := w.rowCount(); n != 0 {
				t.Errorf("recap rows = %d, want 0", n)
			}
		})
	}
}

func TestRecap_KidWithNoOpenPlan_NoneWritten(t *testing.T) {
	w := newRecapWorld(t)
	// The only plan was closed in May: May is a month the kid held it, June is not.
	w.exec(`UPDATE plans SET opened_on = '2026-05-10', bonus_until = '2026-08-10', matures_on = '2027-05-10', status = 'closed' WHERE id = $1`, w.planID)
	w.entry(w.planID, "deposit", "pocket_money", "2026-05-12", 2000)
	w.entry(w.planID, "payout", "", "2026-05-20", -2000)
	w.closeJune()
	var months []string
	rows, err := w.api.DB.Query(`SELECT month::text FROM monthly_recaps WHERE kid_id = $1 ORDER BY month`, w.kidID)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	for rows.Next() {
		var m string
		if err := rows.Scan(&m); err != nil {
			t.Fatal(err)
		}
		months = append(months, m)
	}
	if fmt.Sprint(months) != "[2026-05-01]" {
		t.Errorf("recap months = %v, want only 2026-05-01 (June has no open plan)", months)
	}
}

// R-P8: an inactive kid's months still close, but no recap is written.
func TestRecap_InactiveKid_NoneWritten(t *testing.T) {
	w := newRecapWorld(t)
	w.entry(w.planID, "deposit", "pocket_money", "2026-06-16", 3000)
	w.exec(`UPDATE users SET active = false WHERE id = $1`, w.kidID)
	w.closeJune()
	var months int
	if err := w.api.DB.QueryRow(`SELECT count(*) FROM kid_months WHERE kid_id = $1`, w.kidID).Scan(&months); err != nil || months == 0 {
		t.Fatalf("test setup: kid_months = %d (err %v), the month should still close", months, err)
	}
	if n := w.rowCount(); n != 0 {
		t.Errorf("recap rows = %d, want 0 for an inactive kid", n)
	}
}

func TestRecap_StreaksSkipDeletedAndInactiveRules(t *testing.T) {
	w := newRecapWorld(t)
	live := w.addRule("Live", 3000, 3)
	deleted := w.addRule("Deleted", 3000, 3)
	inactive := w.addRule("Inactive", 3000, 3)
	w.exec(`UPDATE streak_rules SET deleted_at = now() WHERE id = $1`, deleted)
	w.exec(`UPDATE streak_rules SET active = false WHERE id = $1`, inactive)
	w.entry(w.planID, "deposit", "pocket_money", "2026-06-16", 3000)
	w.closeJune()
	data := w.recaps(w.kidClient(), w.kidID)[0].Data
	if len(data.Streaks) != 1 || data.Streaks[0].RuleID != live || data.Streaks[0].Run != 1 || data.Streaks[0].Completed {
		t.Errorf("streaks = %+v, want only the live rule at run 1", data.Streaks)
	}
}

func TestRecap_ListsTheMonthsAwards_IncludingAHiddenAchievement(t *testing.T) {
	w := newRecapWorld(t)
	w.entry(w.planID, "deposit", "pocket_money", "2026-06-16", 3000)
	var achievementID, challengeID int64
	if err := w.api.DB.QueryRow(`INSERT INTO achievements (name, description, icon, kind, bonus_agorot, hidden, active)
		VALUES ('Secret', 'shh', 'star', 'parent_awarded', 0, true, true) RETURNING id`).Scan(&achievementID); err != nil {
		t.Fatal(err)
	}
	if err := w.api.DB.QueryRow(`INSERT INTO challenges (name, description, applies_to_all, starts_on, ends_on, kind, bonus_agorot, active, created_by)
		VALUES ('June saver', 'save', true, '2026-06-01', '2026-06-30', 'parent_decides', 0, true, (SELECT id FROM users WHERE username = 'dad'))
		RETURNING id`).Scan(&challengeID); err != nil {
		t.Fatal(err)
	}
	w.exec(`INSERT INTO awards (kid_id, source_kind, achievement_id, title, recap_month, earned_on, bonus_agorot, status)
		VALUES ($1, 'achievement', $2, 'Secret', '2026-06-01', '2026-06-20', 0, 'no_bonus')`, w.kidID, achievementID)
	w.exec(`INSERT INTO awards (kid_id, source_kind, challenge_id, title, recap_month, earned_on, bonus_agorot, status)
		VALUES ($1, 'challenge', $2, 'June saver', '2026-06-01', '2026-06-30', 0, 'no_bonus')`, w.kidID, challengeID)
	w.exec(`INSERT INTO awards (kid_id, source_kind, title, recap_month, earned_on, bonus_agorot, status)
		VALUES ($1, 'manual', 'Other month', '2026-05-01', '2026-05-20', 0, 'no_bonus')`, w.kidID)
	w.closeJune()
	data := w.recaps(w.kidClient(), w.kidID)[0].Data
	if len(data.AchievementsEarned) != 1 || data.AchievementsEarned[0].ID != achievementID || data.AchievementsEarned[0].Name != "Secret" ||
		data.AchievementsEarned[0].Icon != "star" {
		t.Errorf("achievements = %+v, want the hidden one with its icon", data.AchievementsEarned)
	}
	if len(data.ChallengesCompleted) != 1 || data.ChallengesCompleted[0].ID != challengeID || data.ChallengesCompleted[0].Name != "June saver" {
		t.Errorf("challenges = %+v, want the June challenge", data.ChallengesCompleted)
	}
}

func TestRecap_ListKidOwnOnly(t *testing.T) {
	w := newRecapWorld(t)
	w.entry(w.planID, "deposit", "pocket_money", "2026-06-16", 3000)
	w.closeJune()
	ben := w.api.SeedKid("ben", kidPassword)
	w.exec(`INSERT INTO monthly_recaps (kid_id, month, data) VALUES ($1, '2026-06-01', '{}')`, ben.UserID)

	kid := w.kidClient()
	if got := w.recaps(kid, w.kidID); len(got) != 1 {
		t.Errorf("own recaps = %d, want 1", len(got))
	}
	if res := kid.Do("GET", fmt.Sprintf("/api/v1/kids/%d/recaps", ben.UserID), nil); res.Status != http.StatusNotFound {
		t.Errorf("another kid's recaps: %d %s, want 404", res.Status, res.Body)
	}
	if got := w.recaps(w.dadClient(), ben.UserID); len(got) != 1 || got[0].Data.Streaks == nil {
		t.Errorf("parent sees ben's recaps = %+v, want one with empty (not null) lists", got)
	}
}

func TestRecap_CountsRequestsOfTheMonth(t *testing.T) {
	for name, tc := range map[string]struct {
		off             bool
		made, deposited int
	}{"requests on": {false, 3, 1}, "requests off": {true, 0, 0}} {
		t.Run(name, func(t *testing.T) {
			w := newRecapWorld(t)
			if tc.off {
				w.exec(`INSERT INTO reward_settings (kid_id, requests_enabled) VALUES ($1, false)`, w.kidID)
			}
			w.entry(w.planID, "deposit", "pocket_money", "2026-06-16", 3000)
			w.request("deposited", "2026-06-16", "2026-06-17", false)
			w.request("declined", "2026-06-18", "", false)
			w.request("deposited", "2026-06-19", "2026-06-20", true)  // deposited, then reversed
			w.request("deposited", "2026-05-20", "2026-05-21", false) // another month
			w.closeJune()
			recaps := w.recaps(w.kidClient(), w.kidID)
			if len(recaps) != 1 {
				t.Fatalf("recaps = %+v, want one", recaps)
			}
			if d := recaps[0].Data; d.RequestsMade != tc.made || d.RequestsDeposited != tc.deposited {
				t.Fatalf("requests made %d deposited %d, want %d and %d", d.RequestsMade, d.RequestsDeposited, tc.made, tc.deposited)
			}
		})
	}
}
