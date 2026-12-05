package service_test

import (
	"testing"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/service"
)

// afterPayWorld is a kid with a goal plan of 9400 holding 9000 of pocket money, a challenge A that
// pays 400 into that plan once 5000 is deposited, and a challenge B that is won when the goal is
// reached. The 400 bonus is what completes B, so B is awarded only if a bonus triggers an evaluation.
func newAfterPayWorld(t *testing.T) (w *engineWorld, challengeA, challengeB int64) {
	t.Helper()
	w = newEngineWorld(t)
	w.exec(`UPDATE plans SET is_goal = true, goal_name = 'Bike', goal_amount_agorot = 9400 WHERE id = $1`, w.planID)
	challengeA = w.addChallenge(challengeSpec{kind: "deposit_total", starts: "2027-06-01", ends: "2027-06-30", amount: 5000, bonus: 400, bonusPlan: w.planID})
	challengeB = w.addChallenge(challengeSpec{kind: "goal_reached", starts: "2027-06-01", ends: "2027-06-30", conditionPlan: w.planID})
	w.today("2027-06-10")
	return w, challengeA, challengeB
}

// A bonus the engine itself pays can reach another reward's condition: the same evaluation catches it.
func TestEngine_AutomaticBonusThatReachesAGoalAwardsTheNextRewardAtOnce(t *testing.T) {
	w, a, b := newAfterPayWorld(t)
	w.pocket(w.planID, "2027-06-10", 9000)
	w.evaluateKid()
	w.wantAwardCount(a, 1)
	w.wantAwardCount(b, 1)
}

func TestManualBonus_ThatReachesAGoalAwardsTheRewardAtOnce(t *testing.T) {
	w := newEngineWorld(t)
	w.exec(`UPDATE plans SET is_goal = true, goal_name = 'Bike', goal_amount_agorot = 9400 WHERE id = $1`, w.planID)
	b := w.addChallenge(challengeSpec{kind: "goal_reached", starts: "2027-06-01", ends: "2027-06-30", conditionPlan: w.planID})
	w.pocket(w.planID, "2027-06-01", 9000)
	w.today("2027-06-10")
	w.evaluateKid()
	w.wantAwardCount(b, 0)
	if _, err := w.api.Awards.ManualBonus(t.Context(), w.parent(), service.ManualBonusInput{PlanID: w.planID, Amount: 400}); err != nil {
		t.Fatal(err)
	}
	w.wantAwardCount(b, 1)
}

func TestManualBonus_DryRunDoesNotEvaluate(t *testing.T) {
	w := newEngineWorld(t)
	w.exec(`UPDATE plans SET is_goal = true, goal_name = 'Bike', goal_amount_agorot = 9400 WHERE id = $1`, w.planID)
	b := w.addChallenge(challengeSpec{kind: "goal_reached", starts: "2027-06-01", ends: "2027-06-30", conditionPlan: w.planID})
	w.pocket(w.planID, "2027-06-01", 9000)
	w.today("2027-06-10")
	if _, err := w.api.Awards.ManualBonus(t.Context(), w.parent(), service.ManualBonusInput{PlanID: w.planID, Amount: 400, DryRun: true}); err != nil {
		t.Fatal(err)
	}
	w.wantAwardCount(b, 0)
}

func TestApprove_BonusThatReachesAGoalAwardsTheRewardAtOnce(t *testing.T) {
	w, a, b := newAfterPayWorld(t)
	w.exec(`UPDATE reward_settings SET monthly_bonus_limit_agorot = 0 WHERE kid_id IS NULL`)
	w.pocket(w.planID, "2027-06-10", 9000)
	w.evaluateKid()
	got := w.wantAwardCount(a, 1)
	if got[0].Status != "waiting" {
		t.Fatalf("award A = %+v, want it waiting on the monthly limit", got[0])
	}
	w.wantAwardCount(b, 0)
	var awardID int64
	if err := w.api.DB.QueryRow(`SELECT id FROM awards WHERE challenge_id = $1`, a).Scan(&awardID); err != nil {
		t.Fatal(err)
	}
	if _, err := w.api.Awards.Approve(t.Context(), w.parent(), awardID, nil); err != nil {
		t.Fatal(err)
	}
	w.wantAwardCount(b, 1)
}
