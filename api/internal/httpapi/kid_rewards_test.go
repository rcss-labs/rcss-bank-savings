package httpapi_test

import (
	"fmt"
	"strings"
	"testing"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/testutil"
)

type kidRewardsOut struct {
	Features map[string]bool `json:"features"`
	Streaks  []struct {
		RuleID      int64  `json:"rule_id"`
		Name        string `json:"name"`
		Amount      int64  `json:"amount_agorot"`
		Months      int    `json:"months"`
		Bonus       int64  `json:"bonus_agorot"`
		Run         int    `json:"run"`
		Completions int    `json:"completions"`
		Repeats     bool   `json:"repeats"`
		MonthSoFar  int64  `json:"month_so_far_agorot"`
		Needed      int64  `json:"needed_agorot"`
	} `json:"streaks"`
	Challenges struct {
		Open []struct {
			ID       int64  `json:"id"`
			Name     string `json:"name"`
			Kind     string `json:"kind"`
			EndsOn   string `json:"ends_on"`
			DaysLeft int    `json:"days_left"`
			Current  int64  `json:"current_agorot"`
			Target   int64  `json:"target_agorot"`
			Bonus    int64  `json:"bonus_agorot"`
		} `json:"open"`
		Finished []struct {
			ID      int64  `json:"id"`
			Name    string `json:"name"`
			Outcome string `json:"outcome"`
			EndedOn string `json:"ended_on"`
			Bonus   int64  `json:"bonus_agorot"`
		} `json:"finished"`
	} `json:"challenges"`
	Achievements []struct {
		ID       int64  `json:"id"`
		Name     string `json:"name"`
		Icon     string `json:"icon"`
		Kind     string `json:"kind"`
		Earned   bool   `json:"earned"`
		EarnedOn string `json:"earned_on"`
		Current  int64  `json:"current"`
		Target   int64  `json:"target"`
	} `json:"achievements"`
	Awards []struct {
		ID            int64  `json:"id"`
		Title         string `json:"title"`
		SourceKind    string `json:"source_kind"`
		SourceID      int64  `json:"source_id"`
		Bonus         int64  `json:"bonus_agorot"`
		BonusStatus   string `json:"bonus_status"`
		BonusReversed bool   `json:"bonus_reversed"`
	} `json:"awards"`
}

// kidRewards reads the kid's rewards as client c and returns the parsed and the raw body.
func (w *recapWorld) kidRewards(c *testutil.Client, kidID int64) (kidRewardsOut, string) {
	w.t.Helper()
	res := c.Do("GET", fmt.Sprintf("/api/v1/kids/%d/rewards", kidID), nil)
	if res.Status != 200 {
		w.t.Fatalf("GET rewards: %d %s", res.Status, res.Body)
	}
	var out kidRewardsOut
	res.JSON(&out)
	return out, string(res.Body)
}

func (w *recapWorld) addChallenge(name, kind string, amount int64, startsOn, endsOn string, bonus int64) int64 {
	w.t.Helper()
	var id int64
	err := w.api.DB.QueryRow(`INSERT INTO challenges (name, description, applies_to_all, starts_on, ends_on, kind, amount_agorot, bonus_agorot, active, created_by)
		VALUES ($1, 'desc', true, $4, $5, $2, NULLIF($3, 0), $6, true, $7) RETURNING id`,
		name, kind, amount, startsOn, endsOn, bonus, w.parentID()).Scan(&id)
	if err != nil {
		w.t.Fatal(err)
	}
	return id
}

func (w *recapWorld) parentID() int64 {
	var id int64
	if err := w.api.DB.QueryRow(`SELECT id FROM users WHERE role = 'parent' LIMIT 1`).Scan(&id); err != nil {
		w.t.Fatal(err)
	}
	return id
}

func TestKidRewards_StreakProgressAndAmountNeeded(t *testing.T) {
	w := newRecapWorld(t)
	rule := w.addRule("Saver", 3000, 3)
	w.exec(`INSERT INTO streak_progress (rule_id, kid_id, run_count, completions) VALUES ($1, $2, 2, 1)`, rule, w.kidID)
	w.entry(w.planID, "deposit", "pocket_money", "2026-06-10", 2000)
	got, _ := w.kidRewards(w.kidClient(), w.kidID)
	if len(got.Streaks) != 1 {
		t.Fatalf("streaks = %+v, want exactly the one active rule", got.Streaks)
	}
	s := got.Streaks[0]
	if s.RuleID != rule || s.Run != 2 || s.Completions != 1 || s.Months != 3 || s.Amount != 3000 || s.MonthSoFar != 2000 || s.Needed != 1000 {
		t.Fatalf("streak = %+v, want run 2, completions 1, so far 2000, needed 1000", s)
	}
	w.entry(w.planID, "deposit", "pocket_money", "2026-06-11", 1000)
	got, _ = w.kidRewards(w.kidClient(), w.kidID)
	if got.Streaks[0].MonthSoFar != 3000 || got.Streaks[0].Needed != 0 {
		t.Fatalf("streak = %+v, want needed 0 once 3000 is saved", got.Streaks[0])
	}
}

func TestKidRewards_StreakSaysWhetherTheRuleRepeats(t *testing.T) {
	w := newRecapWorld(t)
	once := w.addRule("Once", 3000, 3)
	again := w.addRule("Again", 3000, 3)
	w.exec(`UPDATE streak_rules SET repeats = true WHERE id = $1`, again)
	w.exec(`INSERT INTO streak_progress (rule_id, kid_id, run_count, completions) VALUES ($1, $3, 0, 1), ($2, $3, 0, 1)`, once, again, w.kidID)
	got, _ := w.kidRewards(w.kidClient(), w.kidID)
	repeats := map[int64]bool{}
	for _, s := range got.Streaks {
		repeats[s.RuleID] = s.Repeats
	}
	if len(got.Streaks) != 2 || repeats[once] || !repeats[again] {
		t.Fatalf("streaks = %+v, want Once not repeating and Again repeating", got.Streaks)
	}
}

func TestKidRewards_StreakSkipsDeletedAndInactiveRules(t *testing.T) {
	w := newRecapWorld(t)
	w.addRule("Live", 3000, 3)
	inactive := w.addRule("Paused", 3000, 3)
	deleted := w.addRule("Gone", 3000, 3)
	w.exec(`UPDATE streak_rules SET active = false WHERE id = $1`, inactive)
	w.exec(`UPDATE streak_rules SET deleted_at = now() WHERE id = $1`, deleted)
	got, _ := w.kidRewards(w.kidClient(), w.kidID)
	if len(got.Streaks) != 1 || got.Streaks[0].Name != "Live" {
		t.Fatalf("streaks = %+v, want only Live", got.Streaks)
	}
}

func TestKidRewards_ChallengeOpenThenFinished(t *testing.T) {
	w := newRecapWorld(t)
	id := w.addChallenge("Save 100", "deposit_total", 10000, "2026-06-01", "2026-06-30", 2000)
	w.entry(w.planID, "deposit", "pocket_money", "2026-06-10", 4000)
	got, _ := w.kidRewards(w.kidClient(), w.kidID)
	if len(got.Challenges.Open) != 1 || len(got.Challenges.Finished) != 0 {
		t.Fatalf("challenges = %+v, want one open", got.Challenges)
	}
	o := got.Challenges.Open[0]
	if o.ID != id || o.Current != 4000 || o.Target != 10000 || o.Bonus != 2000 || o.DaysLeft != 16 || o.EndsOn != "2026-06-30" {
		t.Fatalf("open challenge = %+v", o)
	}
	w.entry(w.planID, "deposit", "pocket_money", "2026-06-12", 6000)
	w.exec(`INSERT INTO awards (kid_id, source_kind, challenge_id, title, recap_month, earned_on, bonus_agorot, status, waiting_reason)
		VALUES ($1, 'challenge', $2, 'Save 100', '2026-06-01', '2026-06-12', 2000, 'waiting', 'no_plan')`, w.kidID, id)
	got, _ = w.kidRewards(w.kidClient(), w.kidID)
	if len(got.Challenges.Open) != 0 || len(got.Challenges.Finished) != 1 {
		t.Fatalf("challenges = %+v, want one finished", got.Challenges)
	}
	f := got.Challenges.Finished[0]
	if f.ID != id || f.Outcome != "completed" || f.Bonus != 2000 {
		t.Fatalf("finished challenge = %+v", f)
	}
}

func TestKidRewards_FailedChallengeShowsAsFinishedFailed(t *testing.T) {
	w := newRecapWorld(t)
	id := w.addChallenge("No spending", "no_withdrawals", 0, "2026-06-01", "2026-06-30", 1500)
	w.entry(w.planID, "withdrawal", "", "2026-06-12", -500)
	got, _ := w.kidRewards(w.kidClient(), w.kidID)
	if len(got.Challenges.Open) != 0 || len(got.Challenges.Finished) != 1 {
		t.Fatalf("challenges = %+v, want one finished", got.Challenges)
	}
	f := got.Challenges.Finished[0]
	if f.ID != id || f.Outcome != "failed" || f.Bonus != 0 {
		t.Fatalf("finished challenge = %+v, want failed with no bonus", f)
	}
}

func TestKidRewards_HiddenAchievementAbsentUntilEarned(t *testing.T) {
	w := newRecapWorld(t)
	var id int64
	if err := w.api.DB.QueryRow(`INSERT INTO achievements (name, description, icon, kind, bonus_agorot, hidden, active)
		VALUES ('Secret Squirrel', 'psst', 'sprout', 'parent_awarded', 0, true, true) RETURNING id`).Scan(&id); err != nil {
		t.Fatal(err)
	}
	got, raw := w.kidRewards(w.kidClient(), w.kidID)
	if strings.Contains(raw, "Secret Squirrel") {
		t.Fatalf("hidden achievement leaked before it was earned: %s", raw)
	}
	for _, a := range got.Achievements {
		if a.ID == id {
			t.Fatalf("hidden achievement id %d listed before it was earned", id)
		}
	}
	listed := len(got.Achievements)
	w.exec(`INSERT INTO awards (kid_id, source_kind, achievement_id, title, recap_month, earned_on, bonus_agorot, status)
		VALUES ($1, 'achievement', $2, 'Secret Squirrel', '2026-06-01', '2026-06-15', 0, 'no_bonus')`, w.kidID, id)
	got, raw = w.kidRewards(w.kidClient(), w.kidID)
	if !strings.Contains(raw, "Secret Squirrel") || len(got.Achievements) != listed+1 {
		t.Fatalf("earned hidden achievement missing: %s", raw)
	}
	found := false
	for _, a := range got.Awards {
		if a.Title == "Secret Squirrel" {
			found = true
			if a.SourceKind != "achievement" || a.SourceID != id {
				t.Fatalf("award source = %q/%d, want achievement/%d", a.SourceKind, a.SourceID, id)
			}
		}
	}
	if !found {
		t.Fatalf("earned achievement award missing from awards: %s", raw)
	}
	for _, a := range got.Achievements {
		if a.ID == id && (!a.Earned || a.EarnedOn != "2026-06-15") {
			t.Fatalf("achievement = %+v, want earned on 2026-06-15", a)
		}
		if a.ID == id && a.Kind != "parent_awarded" {
			t.Fatalf("achievement kind = %q, want parent_awarded", a.Kind)
		}
	}
	for _, a := range got.Achievements {
		if a.Kind == "" {
			t.Fatalf("achievement %d has no kind: %s", a.ID, raw)
		}
	}
}

func TestKidRewards_FeatureOffEmptiesItsSection(t *testing.T) {
	w := newRecapWorld(t)
	w.addRule("Saver", 3000, 3)
	w.addChallenge("Save 100", "deposit_total", 10000, "2026-06-01", "2026-06-30", 0)
	w.exec(`INSERT INTO reward_settings (kid_id, streaks_enabled, challenges_enabled, achievements_enabled) VALUES ($1, false, false, false)`, w.kidID)
	got, _ := w.kidRewards(w.kidClient(), w.kidID)
	if got.Features["streaks"] || got.Features["challenges"] || got.Features["achievements"] {
		t.Fatalf("features = %+v, want streaks, challenges and achievements off", got.Features)
	}
	if len(got.Streaks) != 0 || len(got.Challenges.Open) != 0 || len(got.Challenges.Finished) != 0 || len(got.Achievements) != 0 {
		t.Fatalf("sections not empty: %+v", got)
	}
}

func TestKidRewards_WaitingBonusShownAsWaiting(t *testing.T) {
	w := newRecapWorld(t)
	w.exec(`INSERT INTO awards (kid_id, source_kind, title, recap_month, earned_on, bonus_agorot, status, waiting_reason)
		VALUES ($1, 'manual', 'Over the limit', '2026-06-01', '2026-06-14', 500, 'waiting', 'monthly_limit'),
		       ($1, 'manual', 'No plan yet', '2026-06-01', '2026-06-13', 700, 'waiting', 'no_plan'),
		       ($1, 'manual', 'Nice', '2026-06-01', '2026-06-12', 0, 'no_bonus', NULL)`, w.kidID)
	got, raw := w.kidRewards(w.kidClient(), w.kidID)
	status := map[string]string{}
	for _, a := range got.Awards {
		status[a.Title] = a.BonusStatus
	}
	if status["Over the limit"] != "waiting" || status["No plan yet"] != "waiting" || status["Nice"] != "none" {
		t.Fatalf("statuses = %v", status)
	}
	for _, a := range got.Awards {
		if a.SourceKind == "manual" && a.SourceID != 0 {
			t.Fatalf("manual award %q has source_id %d, want 0", a.Title, a.SourceID)
		}
	}
	if strings.Contains(raw, "monthly_limit") || strings.Contains(raw, "no_plan") {
		t.Fatalf("waiting reason leaked to the kid: %s", raw)
	}
}

func TestKidRewards_ReversedBonusIsFlagged(t *testing.T) {
	w := newRecapWorld(t)
	w.entry(w.planID, "bonus", "", "2026-06-12", 500)
	w.exec(`INSERT INTO awards (kid_id, source_kind, title, recap_month, earned_on, bonus_agorot, status, ledger_entry_id)
		SELECT $1, 'manual', 'Reversed', '2026-06-01', '2026-06-12', 500, 'paid', id FROM ledger_entries WHERE kind = 'bonus' AND plan_id = $2`, w.kidID, w.planID)
	w.exec(`INSERT INTO ledger_entries (plan_id, kind, amount_agorot, effective_date, reverses_entry_id)
		SELECT plan_id, 'reversal', -500, '2026-06-13', id FROM ledger_entries WHERE kind = 'bonus' AND plan_id = $1`, w.planID)
	got, _ := w.kidRewards(w.kidClient(), w.kidID)
	if len(got.Awards) != 1 || got.Awards[0].BonusStatus != "paid" || !got.Awards[0].BonusReversed {
		t.Fatalf("awards = %+v, want a paid award flagged bonus_reversed", got.Awards)
	}
}

func TestKidRewards_KidOwnOnly(t *testing.T) {
	w := newRecapWorld(t)
	other := w.api.SeedKid("ben", kidPassword)
	dad := w.dadClient()
	kid := w.kidClient()
	path := func(id int64) string { return fmt.Sprintf("/api/v1/kids/%d/rewards", id) }
	for _, c := range []struct {
		name string
		path string
	}{{"another kid", path(other.UserID)}, {"a parent's id", path(w.parentID())}} {
		res := kid.Do("GET", c.path, nil)
		if res.Status != 404 || !strings.Contains(string(res.Body), `"not_found"`) {
			t.Fatalf("kid on %s: %d %s, want 404 not_found", c.name, res.Status, res.Body)
		}
	}
	for _, id := range []int64{w.kidID, other.UserID} {
		if res := dad.Do("GET", path(id), nil); res.Status != 200 {
			t.Fatalf("parent on kid %d: %d %s", id, res.Status, res.Body)
		}
	}
	if res := dad.Do("GET", path(w.parentID()), nil); res.Status != 404 {
		t.Fatalf("parent on a parent id: %d, want 404", res.Status)
	}
}

func TestKidRewards_ChallengeEndedBeforeFirstPlanIsNotShown(t *testing.T) {
	w := newRecapWorld(t)
	w.addChallenge("Long gone", "deposit_total", 10000, "2026-01-01", "2026-01-31", 0)
	current := w.addChallenge("This month", "deposit_total", 10000, "2026-06-01", "2026-06-30", 0)
	got, _ := w.kidRewards(w.kidClient(), w.kidID)
	if len(got.Challenges.Finished) != 0 || len(got.Challenges.Open) != 1 || got.Challenges.Open[0].ID != current {
		t.Fatalf("challenges = %+v, want only the current one open", got.Challenges)
	}
}

func TestKidRewards_KidWithoutPlansSeesNoEndedChallenges(t *testing.T) {
	w := newRecapWorld(t)
	ben := w.api.SeedKid("ben", kidPassword)
	w.addChallenge("Ended", "deposit_total", 10000, "2026-05-01", "2026-05-31", 0)
	upcoming := w.addChallenge("Running", "deposit_total", 10000, "2026-06-01", "2026-06-30", 0)
	got, _ := w.kidRewards(w.dadClient(), ben.UserID)
	if len(got.Challenges.Finished) != 0 || len(got.Challenges.Open) != 1 || got.Challenges.Open[0].ID != upcoming {
		t.Fatalf("challenges = %+v, want only the running one", got.Challenges)
	}
}

func TestKidRewards_EarnedRewardsStayAfterDeactivatedOrDeleted(t *testing.T) {
	w := newRecapWorld(t)
	var achievementID int64
	if err := w.api.DB.QueryRow(`INSERT INTO achievements (name, description, icon, kind, bonus_agorot, hidden, active, deleted_at)
		VALUES ('Old badge', 'x', 'sprout', 'parent_awarded', 0, false, false, now()) RETURNING id`).Scan(&achievementID); err != nil {
		t.Fatal(err)
	}
	w.exec(`INSERT INTO awards (kid_id, source_kind, achievement_id, title, recap_month, earned_on, bonus_agorot, status)
		VALUES ($1, 'achievement', $2, 'Old badge', '2026-06-01', '2026-06-01', 0, 'no_bonus')`, w.kidID, achievementID)
	challengeID := w.addChallenge("Old challenge", "deposit_total", 10000, "2026-06-01", "2026-06-30", 0)
	w.exec(`INSERT INTO awards (kid_id, source_kind, challenge_id, title, recap_month, earned_on, bonus_agorot, status)
		VALUES ($1, 'challenge', $2, 'Old challenge', '2026-06-01', '2026-06-02', 0, 'no_bonus')`, w.kidID, challengeID)
	w.exec(`UPDATE challenges SET active = false, deleted_at = now() WHERE id = $1`, challengeID)
	got, _ := w.kidRewards(w.kidClient(), w.kidID)
	foundAchievement := false
	for _, a := range got.Achievements {
		foundAchievement = foundAchievement || (a.ID == achievementID && a.Earned)
	}
	if !foundAchievement {
		t.Fatalf("earned achievement vanished after it was deleted: %+v", got.Achievements)
	}
	if len(got.Challenges.Finished) != 1 || got.Challenges.Finished[0].ID != challengeID || got.Challenges.Finished[0].Outcome != "completed" {
		t.Fatalf("awarded challenge vanished after it was deleted: %+v", got.Challenges)
	}
}

func TestKidRewards_InactiveKidHasRewardSectionsOff(t *testing.T) {
	w := newRecapWorld(t)
	w.addRule("Saver", 3000, 3)
	w.addChallenge("Running", "deposit_total", 10000, "2026-06-01", "2026-06-30", 0)
	w.exec(`UPDATE users SET active = false WHERE id = $1`, w.kidID)
	got, _ := w.kidRewards(w.dadClient(), w.kidID)
	if got.Features["streaks"] || got.Features["challenges"] || got.Features["achievements"] {
		t.Fatalf("features = %+v, want the three sections off", got.Features)
	}
	if len(got.Streaks) != 0 || len(got.Challenges.Open) != 0 || len(got.Achievements) != 0 {
		t.Fatalf("sections not empty: %+v", got)
	}
}

func TestKidRewards_UnawardedChallengeFailsOnceItsMonthIsClosed(t *testing.T) {
	w := newRecapWorld(t)
	id := w.addChallenge("Save 100", "deposit_total", 10000, "2026-06-01", "2026-06-30", 500)
	w.exec(`INSERT INTO kid_months (kid_id, month, pocket_money_agorot, closed_at) VALUES ($1, '2026-06-01', 0, now())`, w.kidID)
	got, _ := w.kidRewards(w.kidClient(), w.kidID)
	if len(got.Challenges.Open) != 0 || len(got.Challenges.Finished) != 1 ||
		got.Challenges.Finished[0].ID != id || got.Challenges.Finished[0].Outcome != "failed" {
		t.Fatalf("challenges = %+v, want finished failed", got.Challenges)
	}
}

func TestKidRewards_ChallengeNotStartedYetIsHidden(t *testing.T) {
	w := newRecapWorld(t)
	w.addChallenge("Next month", "deposit_total", 10000, "2026-07-01", "2026-07-31", 0)
	got, _ := w.kidRewards(w.kidClient(), w.kidID)
	if len(got.Challenges.Open) != 0 || len(got.Challenges.Finished) != 0 {
		t.Fatalf("challenges = %+v, want none", got.Challenges)
	}
}

// request inserts a deposit request of the world's kid created on the given day. With depositedOn
// set it is a deposited request linked to a deposit entry dated that day; with reverse also set, that
// deposit is reversed.
func (w *recapWorld) request(status, createdOn, depositedOn string, reverse bool) {
	w.t.Helper()
	var entryID any
	if depositedOn != "" {
		var id int64
		err := w.api.DB.QueryRow(`INSERT INTO ledger_entries (plan_id, kind, amount_agorot, source, effective_date, created_by)
			VALUES ($1, 'deposit', 1000, 'pocket_money', $2, $3) RETURNING id`, w.planID, depositedOn, w.parentID()).Scan(&id)
		if err != nil {
			w.t.Fatal(err)
		}
		entryID = id
		if reverse {
			w.entryReversing(id, depositedOn)
		}
	}
	decided := "now()"
	if status == "pending" {
		decided = "NULL"
	}
	w.exec(`INSERT INTO deposit_requests (kid_id, plan_id, amount_agorot, source, status, created_at, decided_at, ledger_entry_id)
		VALUES ($1, $2, 1000, 'pocket_money', $3, ($4 || ' 12:00')::timestamp AT TIME ZONE 'Asia/Jerusalem', `+decided+`, $5)`,
		w.kidID, w.planID, status, createdOn, entryID)
}

func (w *recapWorld) entryReversing(entryID int64, day string) {
	w.t.Helper()
	w.exec(`INSERT INTO ledger_entries (plan_id, kind, amount_agorot, effective_date, reverses_entry_id)
		VALUES ($1, 'reversal', -1000, $2, $3)`, w.planID, day, entryID)
}

func TestKidRewards_RequestKindsShowCounts(t *testing.T) {
	w := newRecapWorld(t)
	w.exec(`UPDATE achievements SET active = false`)
	var achievementID int64
	if err := w.api.DB.QueryRow(`INSERT INTO achievements (name, description, icon, kind, target_count, day_of_month, bonus_agorot, hidden, active, created_by)
		VALUES ('On time x3', '', 'star', 'requests_on_time', 3, 20, 0, false, true, $1) RETURNING id`, w.parentID()).Scan(&achievementID); err != nil {
		t.Fatal(err)
	}
	var challengeID int64
	if err := w.api.DB.QueryRow(`INSERT INTO challenges (name, description, applies_to_all, starts_on, ends_on, kind, day_of_month, bonus_agorot, active, created_by)
		VALUES ('Every month', '', true, '2026-06-01', '2026-07-31', 'requests_every_month', 20, 500, true, $1) RETURNING id`, w.parentID()).Scan(&challengeID); err != nil {
		t.Fatal(err)
	}
	w.request("deposited", "2026-05-10", "2026-05-12", false)
	w.request("deposited", "2026-06-10", "2026-06-12", false)
	w.request("deposited", "2026-06-22", "2026-06-23", false) // late in June: June already counted

	got, _ := w.kidRewards(w.kidClient(), w.kidID)
	if !got.Features["requests"] {
		t.Fatalf("features = %v, want requests on", got.Features)
	}
	var found bool
	for _, a := range got.Achievements {
		if a.ID == achievementID {
			found = true
			if a.Kind != "requests_on_time" || a.Earned || a.Current != 2 || a.Target != 3 {
				t.Fatalf("achievement = %+v, want 2 of 3 not earned", a)
			}
		}
	}
	if !found {
		t.Fatalf("achievements = %+v, want the on-time one", got.Achievements)
	}
	if len(got.Challenges.Open) != 1 || got.Challenges.Open[0].ID != challengeID {
		t.Fatalf("challenges = %+v, want the one open", got.Challenges)
	}
	if o := got.Challenges.Open[0]; o.Kind != "requests_every_month" || o.Current != 1 || o.Target != 2 {
		t.Fatalf("open challenge = %+v, want 1 of 2 months", o)
	}
}
