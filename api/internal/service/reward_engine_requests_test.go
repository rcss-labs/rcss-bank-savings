package service_test

import (
	"fmt"
	"testing"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/service"
)

// requestWorld is an achievementWorld (plan opened 2027-06-01, starter achievements off) that can
// insert deposit requests directly, so the engine is tested without the request service.
type requestWorld struct{ *achievementWorld }

func newRequestWorld(t *testing.T) *requestWorld {
	t.Helper()
	return &requestWorld{newAchievementWorld(t)}
}

// request inserts a request that never produced a deposit. createdOn is a calendar day in Jerusalem.
func (w *requestWorld) request(status, createdOn string) {
	w.api.T.Helper()
	decided := "now()"
	if status == "pending" {
		decided = "NULL"
	}
	w.exec(fmt.Sprintf(`INSERT INTO deposit_requests (kid_id, plan_id, amount_agorot, source, status, created_at, decided_at)
		VALUES ($1, $2, 1000, 'external', $3, ($4 || ' 12:00')::timestamp AT TIME ZONE 'Asia/Jerusalem', %s)`, decided),
		w.kidID, w.planID, status, createdOn)
}

// depositedRequest inserts a deposited request linked to a real deposit entry dated depositedOn and
// returns the entry's id, so a test can reverse it.
func (w *requestWorld) depositedRequest(createdOn, depositedOn string) int64 {
	w.api.T.Helper()
	var entryID int64
	err := w.api.DB.QueryRow(`INSERT INTO ledger_entries (plan_id, kind, amount_agorot, source, effective_date, created_by)
		VALUES ($1, 'deposit', 1000, 'pocket_money', $2, $3) RETURNING id`, w.planID, depositedOn, w.dadID).Scan(&entryID)
	if err != nil {
		w.api.T.Fatal(err)
	}
	w.exec(`INSERT INTO deposit_requests (kid_id, plan_id, amount_agorot, source, status, created_at, decided_at, decided_by, ledger_entry_id)
		VALUES ($1, $2, 1000, 'pocket_money', 'deposited', ($3 || ' 12:00')::timestamp AT TIME ZONE 'Asia/Jerusalem', now(), $4, $5)`,
		w.kidID, w.planID, createdOn, w.dadID, entryID)
	return entryID
}

func (w *requestWorld) reverse(entryID int64, day string) {
	w.api.T.Helper()
	w.exec(`INSERT INTO ledger_entries (plan_id, kind, amount_agorot, effective_date, reverses_entry_id, created_by)
		VALUES ($1, 'reversal', -1000, $2, $3, $4)`, w.planID, day, entryID, w.dadID)
}

// addRequestAchievement inserts an active requests_deposited (day nil) or requests_on_time achievement.
func (w *requestWorld) addRequestAchievement(kind string, count int, day any) int64 {
	w.api.T.Helper()
	var id int64
	err := w.api.DB.QueryRow(`INSERT INTO achievements (name, description, icon, kind, target_count, day_of_month, bonus_agorot, hidden, active, created_by)
		VALUES ($1, '', 'star', $2, $3, $4, 0, false, true, $5) RETURNING id`,
		"Req "+kind, kind, count, day, w.dadID).Scan(&id)
	if err != nil {
		w.api.T.Fatal(err)
	}
	return id
}

func (w *requestWorld) addRequestChallenge(starts, ends string, day int, bonus int64) int64 {
	w.api.T.Helper()
	var id int64
	err := w.api.DB.QueryRow(`INSERT INTO challenges (name, description, applies_to_all, starts_on, ends_on, kind, day_of_month,
			bonus_agorot, active, created_by)
		VALUES ('Every month', '', true, $1, $2, 'requests_every_month', $3, $4, true, $5) RETURNING id`,
		starts, ends, day, bonus, w.dadID).Scan(&id)
	if err != nil {
		w.api.T.Fatal(err)
	}
	return id
}

func (w *requestWorld) kidRewards() service.KidRewards {
	w.api.T.Helper()
	settings := service.NewRewardSettings(w.api.Store, w.api.Clock, w.loc)
	views := service.NewRewardViews(w.api.Store, w.api.Clock, w.loc, settings)
	out, err := views.ForKid(w.api.T.Context(), service.Principal{UserID: w.dadID, Role: service.RoleParent}, w.kidID)
	if err != nil {
		w.api.T.Fatal(err)
	}
	return out
}

func (k achievementView) find(id int64) (service.KidAchievement, bool) {
	for _, a := range k.Achievements {
		if a.ID == id {
			return a, true
		}
	}
	return service.KidAchievement{}, false
}

type achievementView struct{ service.KidRewards }

func (w *requestWorld) achievementView() achievementView { return achievementView{w.kidRewards()} }

func (w *requestWorld) wantEarned(ids ...int64) {
	w.api.T.Helper()
	var got []int64
	for _, a := range w.achievementAwards() {
		got = append(got, a.AchievementID)
	}
	if fmt.Sprint(got) != fmt.Sprint(ids) {
		w.api.T.Fatalf("earned achievements = %v, want %v", got, ids)
	}
}

func TestEngineRequests_FirstRequestEarnedOnTheFirstDeposited(t *testing.T) {
	w := newRequestWorld(t)
	first := w.addRequestAchievement("requests_deposited", 1, nil)
	w.today("2027-07-10")
	for _, status := range []string{"pending", "declined", "cancelled", "expired"} {
		w.request(status, "2027-07-05")
	}
	w.evaluateKid()
	w.wantEarned()

	w.depositedRequest("2027-07-06", "2027-07-07")
	w.wantEarned() // nothing runs between the deposit and the next evaluation
	w.evaluateKid()
	w.wantEarned(first)
}

func TestEngineRequests_OnTimeCountsByCreationDay(t *testing.T) {
	w := newRequestWorld(t)
	onTime := w.addRequestAchievement("requests_on_time", 3, 20)
	w.today("2027-10-25")
	w.depositedRequest("2027-07-20", "2027-07-21") // the deposit day does not matter
	w.depositedRequest("2027-07-05", "2027-07-06") // the same month again
	w.depositedRequest("2027-08-20", "2027-08-20")
	w.depositedRequest("2027-09-21", "2027-09-21") // one day late
	w.evaluateKid()
	w.wantEarned()
	if a, _ := w.achievementView().find(onTime); a.Current != 2 || a.Target != 3 {
		t.Fatalf("progress = %d of %d, want 2 of 3", a.Current, a.Target)
	}

	w.depositedRequest("2027-09-20", "2027-09-25")
	w.evaluateKid()
	w.wantEarned(onTime)
}

func TestEngineRequests_ReversedDepositStopsCounting_AwardStays(t *testing.T) {
	t.Run("progress drops", func(t *testing.T) {
		w := newRequestWorld(t)
		two := w.addRequestAchievement("requests_deposited", 2, nil)
		w.today("2027-08-10")
		w.depositedRequest("2027-07-05", "2027-07-06")
		second := w.depositedRequest("2027-08-05", "2027-08-06")
		w.reverse(second, "2027-08-07")
		w.evaluateKid()
		w.wantEarned()
		if a, _ := w.achievementView().find(two); a.Current != 1 || a.Target != 2 || a.Earned {
			t.Fatalf("achievement = %+v, want 1 of 2 and not earned", a)
		}
	})
	t.Run("earned award stays", func(t *testing.T) {
		w := newRequestWorld(t)
		one := w.addRequestAchievement("requests_deposited", 1, nil)
		w.today("2027-08-10")
		entry := w.depositedRequest("2027-07-05", "2027-07-06")
		w.evaluateKid()
		w.wantEarned(one)
		w.reverse(entry, "2027-08-07")
		w.evaluateKid()
		w.wantEarned(one)
		if a, _ := w.achievementView().find(one); !a.Earned {
			t.Fatalf("achievement = %+v, want still earned", a)
		}
	})
}

func finishedOutcome(k service.KidRewards, id int64) string {
	for _, f := range k.Challenges.Finished {
		if f.ID == id {
			return f.Outcome
		}
	}
	return ""
}

func TestEngineRequestChallenge_CompletesAfterTheLastFullMonth(t *testing.T) {
	w := newRequestWorld(t)
	id := w.addRequestChallenge("2027-07-01", "2027-08-31", 20, 1000)
	w.depositedRequest("2027-07-10", "2027-07-12")
	w.depositedRequest("2027-08-10", "2027-08-12")
	w.runOn("2027-08-31")
	if got := w.challengeAwards(id); len(got) != 0 {
		t.Fatalf("awards on the last day = %+v, want none", got)
	}
	wantBonuses(t, w.bonuses())

	w.runOn("2027-09-01")
	if got := w.challengeAwards(id); len(got) != 1 {
		t.Fatalf("awards after the last month = %+v, want 1", got)
	}
	wantBonuses(t, w.bonuses(), bonusRow{1000, "2027-09-01"})
}

func TestEngineRequestChallenge_FailsEarlyWhenAMonthPassesWithoutOne(t *testing.T) {
	w := newRequestWorld(t)
	id := w.addRequestChallenge("2027-07-01", "2027-08-31", 20, 1000)
	w.today("2027-08-01")
	if got := finishedOutcome(w.kidRewards(), id); got != "failed" {
		t.Fatalf("outcome on 2027-08-01 = %q, want failed", got)
	}
	w.depositedRequest("2027-08-10", "2027-08-12")
	w.runOn("2027-09-01")
	if got := finishedOutcome(w.kidRewards(), id); got != "failed" {
		t.Fatalf("outcome after August = %q, want failed", got)
	}
	if got := w.challengeAwards(id); len(got) != 0 {
		t.Fatalf("awards = %+v, want none", got)
	}
}

func TestEngineRequestChallenge_ApprovedNextMonthLosesTheMonth(t *testing.T) {
	w := newRequestWorld(t)
	id := w.addRequestChallenge("2027-07-01", "2027-07-31", 20, 1000)
	w.depositedRequest("2027-07-10", "2027-08-02")
	w.runOn("2027-08-05")
	if got := finishedOutcome(w.kidRewards(), id); got != "failed" {
		t.Fatalf("outcome = %q, want failed", got)
	}
	if got := w.challengeAwards(id); len(got) != 0 {
		t.Fatalf("awards = %+v, want none", got)
	}
}

func TestEngineRequests_FeatureOff_NotEvaluated_EarnedStays(t *testing.T) {
	w := newRequestWorld(t)
	earned := w.addRequestAchievement("requests_deposited", 1, nil)
	w.today("2027-07-10")
	w.depositedRequest("2027-07-05", "2027-07-06")
	w.evaluateKid()
	w.wantEarned(earned)

	w.exec(`INSERT INTO reward_settings (kid_id, requests_enabled) VALUES ($1, false)`, w.kidID)
	later := w.addRequestAchievement("requests_on_time", 1, 28)
	challenge := w.addRequestChallenge("2027-07-01", "2027-07-31", 20, 0)
	w.evaluateKid()
	w.wantEarned(earned)
	view := w.achievementView()
	if _, ok := view.find(later); ok {
		t.Fatal("unearned request achievement shown with requests off")
	}
	if a, ok := view.find(earned); !ok || !a.Earned {
		t.Fatalf("earned request achievement = %+v (found %v), want listed", a, ok)
	}
	for _, c := range view.Challenges.Open {
		if c.ID == challenge {
			t.Fatal("unawarded request challenge shown with requests off")
		}
	}
	if view.Features.Requests {
		t.Fatal("features.requests = true, want false")
	}

	w.exec(`UPDATE reward_settings SET requests_enabled = true WHERE kid_id = $1`, w.kidID)
	w.evaluateKid()
	w.wantEarned(earned, later)
}

func TestEngineRequests_AchievementsSwitchStillGoverns(t *testing.T) {
	w := newRequestWorld(t)
	w.addRequestAchievement("requests_deposited", 1, nil)
	w.today("2027-07-10")
	w.depositedRequest("2027-07-05", "2027-07-06")
	w.exec(`UPDATE reward_settings SET achievements_enabled = false WHERE kid_id IS NULL`)
	w.evaluateKid()
	w.wantEarned()
}
