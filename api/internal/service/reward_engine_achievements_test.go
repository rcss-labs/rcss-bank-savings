package service_test

import (
	"context"
	"errors"
	"fmt"
	"testing"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/service"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
)

// achievementWorld is an engineWorld whose starter achievements are switched off, so each test sees
// only the achievements it adds. The kid has 10000 agorot of pocket money on the plan from 1 June 2027,
// which earns 500 agorot of interest when June closes.
type achievementWorld struct{ *engineWorld }

func newAchievementWorld(t *testing.T) *achievementWorld {
	t.Helper()
	w := &achievementWorld{newEngineWorld(t)}
	w.exec(`UPDATE achievements SET active = false`)
	w.pocket(w.planID, "2027-06-01", 10000)
	return w
}

// addAchievement inserts an active achievement; the parameter arguments are nil when the kind has none.
func (w *achievementWorld) addAchievement(kind string, bonus int64, threshold, multiple, count, rule any) int64 {
	w.api.T.Helper()
	var id int64
	err := w.api.DB.QueryRow(`INSERT INTO achievements (name, description, icon, kind, threshold_agorot, multiple_percent,
			target_count, streak_rule_id, bonus_agorot, hidden, active, created_by)
		VALUES ($1, '', 'star', $2, $3, $4, $5, $6, $7, false, true, $8) RETURNING id`,
		"Ach "+kind, kind, threshold, multiple, count, rule, bonus, w.dadID).Scan(&id)
	if err != nil {
		w.api.T.Fatal(err)
	}
	return id
}

type achievementAward struct {
	AchievementID int64
	EarnedOn      string
	RecapMonth    string
	Status        string
	Bonus         int64
	Reason        string
}

func (w *achievementWorld) achievementAwards() []achievementAward {
	w.api.T.Helper()
	rows, err := w.api.DB.Query(`SELECT achievement_id, earned_on::text, recap_month::text, status, bonus_agorot,
			coalesce(waiting_reason, '')
		FROM awards WHERE source_kind = 'achievement' AND kid_id = $1 ORDER BY id`, w.kidID)
	if err != nil {
		w.api.T.Fatal(err)
	}
	defer rows.Close()
	var out []achievementAward
	for rows.Next() {
		var a achievementAward
		if err := rows.Scan(&a.AchievementID, &a.EarnedOn, &a.RecapMonth, &a.Status, &a.Bonus, &a.Reason); err != nil {
			w.api.T.Fatal(err)
		}
		out = append(out, a)
	}
	return out
}

func wantAchievementAwards(t *testing.T, got []achievementAward, want ...achievementAward) {
	t.Helper()
	if fmt.Sprint(got) != fmt.Sprint(want) {
		t.Fatalf("achievement awards = %+v, want %+v", got, want)
	}
}

func TestEngineAchievement_InterestTotalEarnedAtMonthClose(t *testing.T) {
	w := newAchievementWorld(t)
	exact := w.addAchievement("interest_total", 0, 500, nil, nil, nil)
	w.addAchievement("interest_total", 0, 501, nil, nil, nil) // one agora more than June earns
	w.runOn("2027-06-20")
	wantAchievementAwards(t, w.achievementAwards())
	w.runOn("2027-07-01")
	wantAchievementAwards(t, w.achievementAwards(),
		achievementAward{exact, "2027-07-01", "2027-06-01", "no_bonus", 0, ""})
}

func TestEngineAchievement_EarnedOnceEvenWhenConditionKeepsHolding(t *testing.T) {
	w := newAchievementWorld(t)
	id := w.addAchievement("interest_total", 1000, 500, nil, nil, nil)
	w.runOn("2027-07-01")
	w.runOn("2027-08-01")
	w.runOn("2027-09-01")
	wantAchievementAwards(t, w.achievementAwards(), achievementAward{id, "2027-07-01", "2027-06-01", "paid", 1000, ""})
	wantBonuses(t, w.bonuses(), bonusRow{1000, "2027-07-01"})
}

func TestEngineAchievement_StaysAfterConditionStopsHolding(t *testing.T) {
	w := newAchievementWorld(t)
	id := w.addAchievement("balance_multiple", 0, nil, 200, nil, nil)
	w.exec(`INSERT INTO ledger_entries (plan_id, kind, amount_agorot, effective_date, created_by)
		VALUES ($1, 'bonus', 10000, '2027-06-10', $2)`, w.planID, w.dadID) // balance 20000 on deposits of 10000
	w.runOn("2027-06-15")
	want := achievementAward{id, "2027-06-15", "2027-06-01", "no_bonus", 0, ""}
	wantAchievementAwards(t, w.achievementAwards(), want)

	w.exec(`INSERT INTO ledger_entries (plan_id, kind, amount_agorot, effective_date, created_by)
		VALUES ($1, 'withdrawal', -18000, '2027-06-20', $2)`, w.planID, w.dadID)
	w.runOn("2027-06-25")
	wantAchievementAwards(t, w.achievementAwards(), want)
}

func TestEngineAchievement_StreakCompletedCountsOnlyTheNamedRule(t *testing.T) {
	w := newAchievementWorld(t)
	longRule := w.addRule(3000, 3, 0, true)  // completes once, in August
	shortRule := w.addRule(3000, 2, 0, true) // completes once, in July
	w.pocketMonths("2027-06-01", 3000, 3000, 3000)
	w.addAchievement("streak_completed", 0, nil, nil, 2, longRule) // two awards exist in all, one for this rule
	needsOne := w.addAchievement("streak_completed", 0, nil, nil, 1, longRule)
	w.addAchievement("streak_completed", 0, nil, nil, 2, shortRule)
	w.runOn("2027-09-01")
	if got := len(w.streakAwards()); got != 2 {
		t.Fatalf("streak awards = %d, want 2 (one per rule)", got)
	}
	wantAchievementAwards(t, w.achievementAwards(), achievementAward{needsOne, "2027-09-01", "2027-08-01", "no_bonus", 0, ""})
}

// A challenge award that exists when the achievements are looked at counts, as one created by the
// challenge evaluation just before it in the same run does (evaluateChallenges runs first).
func TestEngineAchievement_ChallengeCountIncludesOneCompletedInTheSameRun(t *testing.T) {
	w := newAchievementWorld(t)
	w.addAchievement("challenges_completed", 0, nil, nil, 2, nil)
	needsOne := w.addAchievement("challenges_completed", 0, nil, nil, 1, nil)
	var challengeID int64
	if err := w.api.DB.QueryRow(`INSERT INTO challenges (name, description, applies_to_all, starts_on, ends_on, kind, bonus_agorot, active, created_by)
		VALUES ('C', '', true, '2027-06-01', '2027-06-30', 'parent_decides', 0, true, $1) RETURNING id`, w.dadID).Scan(&challengeID); err != nil {
		t.Fatal(err)
	}
	w.today("2027-06-20")
	w.exec(`INSERT INTO awards (kid_id, source_kind, challenge_id, title, recap_month, earned_on, bonus_agorot, status)
		VALUES ($1, 'challenge', $2, 'C', '2027-06-01', '2027-06-20', 0, 'no_bonus')`, w.kidID, challengeID)
	w.run()
	wantAchievementAwards(t, w.achievementAwards(), achievementAward{needsOne, "2027-06-20", "2027-06-01", "no_bonus", 0, ""})
}

func TestEngineAchievement_BonusFollowsTheLimit(t *testing.T) {
	w := newAchievementWorld(t) // monthly limit 10000
	first := w.addAchievement("interest_total", 8000, 500, nil, nil, nil)
	second := w.addAchievement("interest_total", 5000, 400, nil, nil, nil)
	w.runOn("2027-07-01")
	wantAchievementAwards(t, w.achievementAwards(),
		achievementAward{first, "2027-07-01", "2027-06-01", "paid", 8000, ""},
		achievementAward{second, "2027-07-01", "2027-06-01", "waiting", 5000, "monthly_limit"})
	wantBonuses(t, w.bonuses(), bonusRow{8000, "2027-07-01"})
}

func TestEngineAchievement_ZeroBonus_NoLedgerEntry(t *testing.T) {
	w := newAchievementWorld(t)
	id := w.addAchievement("interest_total", 0, 500, nil, nil, nil)
	w.runOn("2027-07-01")
	wantAchievementAwards(t, w.achievementAwards(), achievementAward{id, "2027-07-01", "2027-06-01", "no_bonus", 0, ""})
	wantBonuses(t, w.bonuses())
}

func TestEngineAchievement_InactiveOrOffForKid_NotEvaluated(t *testing.T) {
	w := newAchievementWorld(t)
	id := w.addAchievement("interest_total", 0, 500, nil, nil, nil)
	w.exec(`UPDATE achievements SET active = false WHERE id = $1`, id)
	w.exec(`UPDATE reward_settings SET achievements_enabled = false WHERE kid_id IS NULL`)
	w.exec(`UPDATE users SET active = false WHERE id = $1`, w.kidID)
	w.runOn("2027-07-01")
	wantAchievementAwards(t, w.achievementAwards())

	w.exec(`UPDATE achievements SET active = true WHERE id = $1`, id)
	w.runOn("2027-07-02")
	wantAchievementAwards(t, w.achievementAwards()) // feature off and kid inactive

	w.exec(`UPDATE reward_settings SET achievements_enabled = true WHERE kid_id IS NULL`)
	w.runOn("2027-07-03")
	wantAchievementAwards(t, w.achievementAwards()) // kid inactive

	w.exec(`UPDATE users SET active = true WHERE id = $1`, w.kidID)
	w.runOn("2027-07-04")
	wantAchievementAwards(t, w.achievementAwards(), achievementAward{id, "2027-07-04", "2027-07-01", "no_bonus", 0, ""})
}

func TestEngineAchievement_OffForOneKid_NotEvaluated(t *testing.T) {
	w := newAchievementWorld(t)
	id := w.addAchievement("interest_total", 0, 500, nil, nil, nil)
	w.exec(`INSERT INTO reward_settings (kid_id, achievements_enabled) VALUES ($1, false)`, w.kidID)
	w.runOn("2027-07-01")
	wantAchievementAwards(t, w.achievementAwards())
	w.exec(`UPDATE reward_settings SET achievements_enabled = true WHERE kid_id = $1`, w.kidID)
	w.runOn("2027-07-02")
	wantAchievementAwards(t, w.achievementAwards(), achievementAward{id, "2027-07-02", "2027-07-01", "no_bonus", 0, ""})
}

func TestEngineAchievement_ParentAwardedIsNeverEarnedByCode(t *testing.T) {
	w := newAchievementWorld(t)
	w.addAchievement("parent_awarded", 0, nil, nil, nil, nil)
	w.runOn("2027-07-01")
	wantAchievementAwards(t, w.achievementAwards())
}

func (w *achievementWorld) achievements() *service.Achievements {
	return service.NewAchievements(w.api.Store, w.api.Clock, w.loc)
}

func (w *achievementWorld) grant(achievementID, kidID int64) (service.Award, error) {
	w.api.T.Helper()
	return w.achievements().Grant(w.api.T.Context(), service.Principal{UserID: w.dadID, Role: store.RoleParent}, achievementID, kidID)
}

func TestGrant_OnlyParentAwardedKind(t *testing.T) {
	w := newAchievementWorld(t)
	automatic := w.addAchievement("interest_total", 0, 500, nil, nil, nil)
	if _, err := w.grant(automatic, w.kidID); !errors.Is(err, service.ErrAchievementNotParentAwarded) {
		t.Fatalf("grant of an automatic achievement: err = %v, want ErrAchievementNotParentAwarded", err)
	}
	manual := w.addAchievement("parent_awarded", 0, nil, nil, nil, nil)
	w.today("2027-07-15")
	award, err := w.grant(manual, w.kidID)
	if err != nil {
		t.Fatal(err)
	}
	if award.ID == 0 || award.SourceKind != "achievement" || award.AchievementID == nil || *award.AchievementID != manual ||
		award.KidID != w.kidID || award.EarnedOn.String() != "2027-07-15" || award.RecapMonth.String() != "2027-07-01" ||
		award.Status != store.AwardNoBonus {
		t.Fatalf("award = %+v", award)
	}
}

func TestGrant_TwiceRefused(t *testing.T) {
	w := newAchievementWorld(t)
	manual := w.addAchievement("parent_awarded", 500, nil, nil, nil, nil)
	if _, err := w.grant(manual, w.kidID); err != nil {
		t.Fatal(err)
	}
	if _, err := w.grant(manual, w.kidID); !errors.Is(err, service.ErrAchievementAlreadyAwarded) {
		t.Fatalf("second grant: err = %v, want ErrAchievementAlreadyAwarded", err)
	}
	if got := len(w.achievementAwards()); got != 1 {
		t.Fatalf("awards = %d, want 1", got)
	}
}

func TestGrant_UnknownOrNonKidRefused(t *testing.T) {
	w := newAchievementWorld(t)
	manual := w.addAchievement("parent_awarded", 0, nil, nil, nil, nil)
	for name, args := range map[string][2]int64{
		"unknown kid": {manual, 999999}, "a parent": {manual, w.dadID}, "unknown achievement": {999999, w.kidID},
	} {
		if _, err := w.grant(args[0], args[1]); !errors.Is(err, service.ErrNotFound) {
			t.Errorf("%s: err = %v, want ErrNotFound", name, err)
		}
	}
	w.exec(`UPDATE achievements SET deleted_at = now() WHERE id = $1`, manual)
	if _, err := w.grant(manual, w.kidID); !errors.Is(err, service.ErrNotFound) {
		t.Errorf("deleted achievement: err = %v, want ErrNotFound", err)
	}
}

func TestGrant_Audited(t *testing.T) {
	w := newAchievementWorld(t)
	manual := w.addAchievement("parent_awarded", 0, nil, nil, nil, nil)
	award, err := w.grant(manual, w.kidID)
	if err != nil {
		t.Fatal(err)
	}
	var n int
	if err := w.api.DB.QueryRow(`SELECT count(*) FROM audit_log WHERE action = 'achievement.grant' AND subject_type = 'achievement'
		AND subject_id = $1 AND actor_id = $2`, manual, w.dadID).Scan(&n); err != nil || n != 1 {
		t.Fatalf("grant audit rows = %d (%v), want 1", n, err)
	}
	var createdBy int64
	if err := w.api.DB.QueryRow(`SELECT created_by FROM awards WHERE id = $1`, award.ID).Scan(&createdBy); err != nil || createdBy != w.dadID {
		t.Fatalf("award created_by = %d (%v), want the parent", createdBy, err)
	}
}

func TestEngineAchievement_DeletedIsSkipped(t *testing.T) {
	w := newAchievementWorld(t)
	id := w.addAchievement("interest_total", 0, 500, nil, nil, nil)
	w.exec(`UPDATE achievements SET deleted_at = now() WHERE id = $1`, id)
	w.runOn("2027-07-01")
	wantAchievementAwards(t, w.achievementAwards())
}

func TestEngineAchievement_SwitchedOffOnItsOwn_NotEvaluated(t *testing.T) {
	w := newAchievementWorld(t) // feature on, kid active
	id := w.addAchievement("interest_total", 0, 500, nil, nil, nil)
	w.exec(`UPDATE achievements SET active = false WHERE id = $1`, id)
	w.runOn("2027-07-01")
	wantAchievementAwards(t, w.achievementAwards())
	w.exec(`UPDATE achievements SET active = true WHERE id = $1`, id)
	w.runOn("2027-07-02")
	wantAchievementAwards(t, w.achievementAwards(), achievementAward{id, "2027-07-02", "2027-07-01", "no_bonus", 0, ""})
}

func TestGrant_FeatureOff_Refused(t *testing.T) {
	for name, off := range map[string]string{
		"bank": `UPDATE reward_settings SET achievements_enabled = false WHERE kid_id IS NULL`,
		"kid":  `INSERT INTO reward_settings (kid_id, achievements_enabled) VALUES (%d, false)`,
	} {
		t.Run(name, func(t *testing.T) {
			w := newAchievementWorld(t)
			manual := w.addAchievement("parent_awarded", 0, nil, nil, nil, nil)
			if name == "kid" {
				off = fmt.Sprintf(off, w.kidID)
			}
			w.exec(off)
			if _, err := w.grant(manual, w.kidID); !errors.Is(err, service.ErrFeatureDisabled) {
				t.Fatalf("err = %v, want ErrFeatureDisabled", err)
			}
			wantAchievementAwards(t, w.achievementAwards())
		})
	}
}

func TestGrant_InactiveAchievement_Refused(t *testing.T) {
	w := newAchievementWorld(t)
	manual := w.addAchievement("parent_awarded", 0, nil, nil, nil, nil)
	w.exec(`UPDATE achievements SET active = false WHERE id = $1`, manual)
	if _, err := w.grant(manual, w.kidID); !errors.Is(err, service.ErrAchievementInactive) {
		t.Fatalf("err = %v, want ErrAchievementInactive", err)
	}
	wantAchievementAwards(t, w.achievementAwards())
}

func TestGrant_InactiveKid_Refused(t *testing.T) {
	w := newAchievementWorld(t)
	manual := w.addAchievement("parent_awarded", 0, nil, nil, nil, nil)
	w.exec(`UPDATE users SET active = false WHERE id = $1`, w.kidID)
	if _, err := w.grant(manual, w.kidID); !errors.Is(err, service.ErrKidInactive) {
		t.Fatalf("err = %v, want ErrKidInactive", err)
	}
	wantAchievementAwards(t, w.achievementAwards())
}

func TestEngineAchievement_CatchUpAttributesTheAwardToTheLastClosedMonth(t *testing.T) {
	w := newAchievementWorld(t)
	earned := w.addAchievement("interest_total", 0, 500, nil, nil, nil)
	w.runOn("2027-09-16") // June, July and August close in one run
	wantAchievementAwards(t, w.achievementAwards(),
		achievementAward{earned, "2027-09-16", "2027-08-01", "no_bonus", 0, ""})
}

func TestEngineAchievement_EvaluatedAfterRequestCancelled(t *testing.T) {
	w := newAchievementWorld(t)
	w.runOn("2027-07-01")
	id := w.addAchievement("interest_total", 0, 1, nil, nil, nil)
	ctx, cancel := context.WithCancel(context.Background())
	cancel() // the client disconnected before the hook ran
	w.api.Engine.AfterLedgerChange(ctx, w.kidID)
	if got := w.achievementAwards(); len(got) != 1 || got[0].AchievementID != id {
		t.Fatalf("achievement awards = %+v, want one award for achievement %d", got, id)
	}
}
