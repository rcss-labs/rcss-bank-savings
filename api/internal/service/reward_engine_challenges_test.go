package service_test

import (
	"database/sql"
	"errors"
	"testing"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/service"
)

// challengeSpec describes one challenge row; zero values mean "not set".
type challengeSpec struct {
	kind, starts, ends string
	amount             int64
	source             string
	conditionPlan      int64
	bonus              int64
	bonusPlan          int64
	forKids            []int64 // empty means applies to all
}

func (w *engineWorld) addChallenge(spec challengeSpec) int64 {
	w.api.T.Helper()
	nullable := func(v int64) any {
		if v == 0 {
			return nil
		}
		return v
	}
	var source any
	if spec.source != "" {
		source = spec.source
	}
	var id int64
	err := w.api.DB.QueryRow(`INSERT INTO challenges (name, description, applies_to_all, starts_on, ends_on, kind, amount_agorot, source,
			condition_plan_id, bonus_agorot, bonus_plan_id, active, created_by)
		VALUES ('Challenge', '', $1, $2, $3, $4, $5, $6, $7, $8, $9, true, $10) RETURNING id`,
		len(spec.forKids) == 0, spec.starts, spec.ends, spec.kind, nullable(spec.amount), source,
		nullable(spec.conditionPlan), spec.bonus, nullable(spec.bonusPlan), w.dadID).Scan(&id)
	if err != nil {
		w.api.T.Fatal(err)
	}
	for _, kid := range spec.forKids {
		w.exec(`INSERT INTO challenge_kids (challenge_id, kid_id) VALUES ($1, $2)`, id, kid)
	}
	return id
}

type challengeAward struct {
	Status, EarnedOn, RecapMonth string
	Bonus                        int64
	TargetPlan                   sql.NullInt64
}

func (w *engineWorld) challengeAwards(challengeID int64) []challengeAward {
	w.api.T.Helper()
	rows, err := w.api.DB.Query(`SELECT status, earned_on::text, recap_month::text, bonus_agorot, target_plan_id
		FROM awards WHERE source_kind = 'challenge' AND challenge_id = $1 AND kid_id = $2 ORDER BY id`, challengeID, w.kidID)
	if err != nil {
		w.api.T.Fatal(err)
	}
	defer rows.Close()
	var out []challengeAward
	for rows.Next() {
		var a challengeAward
		if err := rows.Scan(&a.Status, &a.EarnedOn, &a.RecapMonth, &a.Bonus, &a.TargetPlan); err != nil {
			w.api.T.Fatal(err)
		}
		out = append(out, a)
	}
	return out
}

func (w *engineWorld) evaluateKid() {
	w.api.T.Helper()
	if err := w.api.Engine.EvaluateKid(w.api.T.Context(), w.kidID); err != nil {
		w.api.T.Fatal(err)
	}
}

func (w *engineWorld) parent() service.Principal {
	return service.Principal{UserID: w.dadID, Role: service.RoleParent}
}

func (w *engineWorld) wantAwardCount(challengeID int64, want int) []challengeAward {
	w.api.T.Helper()
	got := w.challengeAwards(challengeID)
	if len(got) != want {
		w.api.T.Fatalf("challenge awards = %+v, want %d", got, want)
	}
	return got
}

func (w *engineWorld) bonusEntriesOnPlan(planID int64) int {
	w.api.T.Helper()
	var n int
	if err := w.api.DB.QueryRow(`SELECT count(*) FROM ledger_entries WHERE kind = 'bonus' AND plan_id = $1`, planID).Scan(&n); err != nil {
		w.api.T.Fatal(err)
	}
	return n
}

func TestEngineChallenge_DepositCompletesOnTheDeposit(t *testing.T) {
	w := newEngineWorld(t)
	id := w.addChallenge(challengeSpec{kind: "deposit_total", starts: "2027-06-01", ends: "2027-06-30", amount: 5000, bonus: 500})
	w.today("2027-06-10")
	w.evaluateKid()
	w.wantAwardCount(id, 0)
	if _, err := w.api.Ledger.Deposit(t.Context(), w.parent(), service.DepositInput{PlanID: w.planID, Amount: 5000, Source: service.SourcePocketMoney}); err != nil {
		t.Fatal(err)
	}
	got := w.wantAwardCount(id, 1)
	if got[0].Status != "paid" || got[0].EarnedOn != "2027-06-10" || got[0].RecapMonth != "2027-06-01" || got[0].Bonus != 500 {
		t.Fatalf("award = %+v, want paid on 2027-06-10 for recap 2027-06, 500", got[0])
	}
}

func TestEngineChallenge_NoWithdrawalsCompletesAfterTheEndDate(t *testing.T) {
	w := newEngineWorld(t)
	id := w.addChallenge(challengeSpec{kind: "no_withdrawals", starts: "2027-06-05", ends: "2027-06-20", bonus: 300})
	w.pocket(w.planID, "2027-06-06", 1000)
	w.today("2027-06-20")
	w.evaluateKid()
	w.wantAwardCount(id, 0)
	w.today("2027-06-21")
	w.evaluateKid()
	got := w.wantAwardCount(id, 1)
	if got[0].EarnedOn != "2027-06-21" || got[0].Status != "paid" {
		t.Fatalf("award = %+v, want paid and earned on 2027-06-21", got[0])
	}
}

func TestEngineChallenge_FailsOnAWithdrawal_NoAwardEver(t *testing.T) {
	w := newEngineWorld(t)
	id := w.addChallenge(challengeSpec{kind: "no_withdrawals", starts: "2027-06-05", ends: "2027-06-20", bonus: 300})
	w.pocket(w.planID, "2027-06-06", 1000)
	w.exec(`INSERT INTO ledger_entries (plan_id, kind, amount_agorot, effective_date, created_by)
		VALUES ($1, 'withdrawal', -200, '2027-06-10', $2)`, w.planID, w.dadID)
	for _, day := range []string{"2027-06-15", "2027-06-21"} {
		w.today(day)
		w.evaluateKid()
	}
	w.runOn("2027-07-02")
	w.wantAwardCount(id, 0)
}

func TestEngineChallenge_GoalReachedByInterestAtMonthClose(t *testing.T) {
	w := newEngineWorld(t)
	w.exec(`UPDATE plans SET is_goal = true, goal_name = 'Bike', goal_amount_agorot = 9400 WHERE id = $1`, w.planID)
	id := w.addChallenge(challengeSpec{kind: "goal_reached", starts: "2027-06-01", ends: "2027-07-31", conditionPlan: w.planID, bonus: 400})
	w.pocket(w.planID, "2027-06-01", 9000)
	w.today("2027-06-30")
	w.evaluateKid()
	w.wantAwardCount(id, 0)
	w.runOn("2027-07-01")
	got := w.wantAwardCount(id, 1)
	if got[0].RecapMonth != "2027-06-01" {
		t.Fatalf("award = %+v, want it in the recap of the month that closed (2027-06-01)", got[0])
	}
}

func TestEngineChallenge_BalanceOnEndDate_BackdatedDepositStillCounts(t *testing.T) {
	w := newEngineWorld(t)
	id := w.addChallenge(challengeSpec{kind: "balance_at_least", starts: "2027-06-10", ends: "2027-06-20", amount: 5000, bonus: 100})
	w.today("2027-06-20")
	w.evaluateKid()
	w.wantAwardCount(id, 0)
	w.pocket(w.planID, "2027-06-20", 5000) // recorded two days late, dated the end date
	w.today("2027-06-22")
	w.evaluateKid()
	got := w.wantAwardCount(id, 1)
	if got[0].EarnedOn != "2027-06-22" {
		t.Fatalf("award = %+v, want earned on 2027-06-22", got[0])
	}
}

func TestEngineChallenge_FinalOnceTheEndMonthCloses(t *testing.T) {
	w := newEngineWorld(t)
	id := w.addChallenge(challengeSpec{kind: "balance_at_least", starts: "2027-06-10", ends: "2027-06-20", amount: 5000, bonus: 100})
	w.runOn("2027-07-01") // June closes with nothing held on the end date
	w.wantAwardCount(id, 0)
	w.pocket(w.planID, "2027-06-20", 5000) // backdated into the closed month
	w.today("2027-07-02")
	w.evaluateKid()
	w.wantAwardCount(id, 0)
}

func TestEngineChallenge_AwardedOnce_AndStaysAfterDepositReversed(t *testing.T) {
	w := newEngineWorld(t)
	id := w.addChallenge(challengeSpec{kind: "deposit_total", starts: "2027-06-01", ends: "2027-06-30", amount: 5000, bonus: 500})
	w.today("2027-06-10")
	res, err := w.api.Ledger.Deposit(t.Context(), w.parent(), service.DepositInput{PlanID: w.planID, Amount: 5000, Source: service.SourcePocketMoney})
	if err != nil {
		t.Fatal(err)
	}
	w.wantAwardCount(id, 1)
	if _, err := w.api.Ledger.Reverse(t.Context(), w.parent(), service.ReverseInput{EntryID: res.Entry.ID}); err != nil {
		t.Fatal(err)
	}
	w.evaluateKid()
	w.runOn("2027-07-01")
	got := w.wantAwardCount(id, 1)
	if got[0].Status != "paid" {
		t.Fatalf("award = %+v, want it still paid", got[0])
	}
	if n := w.bonusEntriesOnPlan(w.planID); n != 1 {
		t.Fatalf("bonus entries = %d, want 1", n)
	}
}

func TestEngineChallenge_ZeroBonus_AwardWithoutLedgerEntry(t *testing.T) {
	w := newEngineWorld(t)
	id := w.addChallenge(challengeSpec{kind: "deposit_total", starts: "2027-06-01", ends: "2027-06-30", amount: 1000, bonus: 0})
	w.pocket(w.planID, "2027-06-03", 1000)
	w.today("2027-06-10")
	w.evaluateKid()
	got := w.wantAwardCount(id, 1)
	if got[0].Status != "no_bonus" {
		t.Fatalf("award = %+v, want no_bonus", got[0])
	}
	wantBonuses(t, w.bonuses())
}

func TestEngineChallenge_BonusGoesToNamedPlan(t *testing.T) {
	w := newEngineWorld(t)
	second := w.addPlan()
	id := w.addChallenge(challengeSpec{kind: "deposit_total", starts: "2027-06-01", ends: "2027-06-30", amount: 1000, bonus: 250,
		bonusPlan: second, forKids: []int64{w.kidID}})
	w.pocket(w.planID, "2027-06-03", 1000)
	w.today("2027-06-10")
	w.evaluateKid()
	got := w.wantAwardCount(id, 1)
	if got[0].Status != "paid" || !got[0].TargetPlan.Valid || got[0].TargetPlan.Int64 != second {
		t.Fatalf("award = %+v, want paid into plan %d", got[0], second)
	}
	if first, named := w.bonusEntriesOnPlan(w.planID), w.bonusEntriesOnPlan(second); first != 0 || named != 1 {
		t.Fatalf("bonus entries first=%d named=%d, want 0 and 1", first, named)
	}
}

func TestEngineChallenge_OffForKid_NotEvaluated(t *testing.T) {
	t.Run("off for the kid", func(t *testing.T) {
		w := newEngineWorld(t)
		w.exec(`INSERT INTO reward_settings (kid_id, challenges_enabled) VALUES ($1, false)`, w.kidID)
		id := w.addChallenge(challengeSpec{kind: "deposit_total", starts: "2027-06-01", ends: "2027-06-30", amount: 1000, bonus: 100})
		w.pocket(w.planID, "2027-06-03", 1000)
		w.today("2027-06-10")
		w.evaluateKid()
		w.wantAwardCount(id, 0)
	})
	t.Run("off for the bank", func(t *testing.T) {
		w := newEngineWorld(t)
		w.exec(`UPDATE reward_settings SET challenges_enabled = false WHERE kid_id IS NULL`)
		id := w.addChallenge(challengeSpec{kind: "deposit_total", starts: "2027-06-01", ends: "2027-06-30", amount: 1000, bonus: 100})
		w.pocket(w.planID, "2027-06-03", 1000)
		w.today("2027-06-10")
		w.evaluateKid()
		w.wantAwardCount(id, 0)
	})
}

func TestEngineChallenge_OnlyKidsItAppliesTo(t *testing.T) {
	w := newEngineWorld(t)
	other := w.api.SeedKid("other", kidPassword).UserID
	id := w.addChallenge(challengeSpec{kind: "deposit_total", starts: "2027-06-01", ends: "2027-06-30", amount: 1000, bonus: 100,
		forKids: []int64{other}})
	w.pocket(w.planID, "2027-06-03", 1000)
	w.today("2027-06-10")
	w.evaluateKid()
	w.wantAwardCount(id, 0)
}

func TestEngineChallenge_NotBeforeItStarts(t *testing.T) {
	w := newEngineWorld(t)
	id := w.addChallenge(challengeSpec{kind: "no_withdrawals", starts: "2027-06-20", ends: "2027-06-25", bonus: 100})
	w.today("2027-06-10")
	w.evaluateKid()
	w.wantAwardCount(id, 0)
}

func newChallengesService(w *engineWorld) *service.Challenges {
	return service.NewChallenges(w.api.Store, w.api.Clock, w.loc)
}

func TestMarkCompleted_PaysBonus_Audited(t *testing.T) {
	w := newEngineWorld(t)
	id := w.addChallenge(challengeSpec{kind: "parent_decides", starts: "2027-06-01", ends: "2027-06-30", bonus: 700})
	w.pocket(w.planID, "2027-06-05", 1000) // gives the bonus a plan to be placed in
	w.today("2027-07-05")                  // after the end date is still allowed
	award, err := newChallengesService(w).MarkCompleted(t.Context(), w.parent(), id, w.kidID)
	if err != nil {
		t.Fatal(err)
	}
	if award.Status != "paid" || award.Bonus != 700 || award.EarnedOn.String() != "2027-07-05" || award.KidID != w.kidID ||
		award.ChallengeID == nil || *award.ChallengeID != id {
		t.Fatalf("award = %+v, want paid 700 earned 2027-07-05 for the challenge", award)
	}
	wantBonuses(t, w.bonuses(), bonusRow{700, "2027-07-05"})
	var createdBy sql.NullInt64
	if err := w.api.DB.QueryRow(`SELECT created_by FROM awards WHERE id = $1`, award.ID).Scan(&createdBy); err != nil || createdBy.Int64 != w.dadID {
		t.Fatalf("created_by = %v (%v), want the parent %d", createdBy, err, w.dadID)
	}
	var audited int
	if err := w.api.DB.QueryRow(`SELECT count(*) FROM audit_log WHERE actor_id = $1 AND action = 'challenge.complete' AND subject_id = $2`,
		w.dadID, id).Scan(&audited); err != nil || audited != 1 {
		t.Fatalf("audit rows = %d (%v), want 1", audited, err)
	}
}

func TestMarkCompleted_OnlyParentDecidesKind(t *testing.T) {
	w := newEngineWorld(t)
	id := w.addChallenge(challengeSpec{kind: "no_withdrawals", starts: "2027-06-01", ends: "2027-06-30", bonus: 700})
	w.today("2027-06-10")
	_, err := newChallengesService(w).MarkCompleted(t.Context(), w.parent(), id, w.kidID)
	if !errors.Is(err, service.ErrChallengeNotCompletable) {
		t.Fatalf("err = %v, want ErrChallengeNotCompletable", err)
	}
	w.wantAwardCount(id, 0)
}

func TestMarkCompleted_TwiceRefused(t *testing.T) {
	w := newEngineWorld(t)
	id := w.addChallenge(challengeSpec{kind: "parent_decides", starts: "2027-06-01", ends: "2027-06-30", bonus: 700})
	w.pocket(w.planID, "2027-06-05", 1000)
	w.today("2027-06-10")
	c := newChallengesService(w)
	if _, err := c.MarkCompleted(t.Context(), w.parent(), id, w.kidID); err != nil {
		t.Fatal(err)
	}
	if _, err := c.MarkCompleted(t.Context(), w.parent(), id, w.kidID); !errors.Is(err, service.ErrAlreadyAwarded) {
		t.Fatalf("err = %v, want ErrAlreadyAwarded", err)
	}
	w.wantAwardCount(id, 1)
	wantBonuses(t, w.bonuses(), bonusRow{700, "2027-06-10"})
}

func TestMarkCompleted_KidNotOnChallengeRefused(t *testing.T) {
	w := newEngineWorld(t)
	other := w.api.SeedKid("other", kidPassword).UserID
	id := w.addChallenge(challengeSpec{kind: "parent_decides", starts: "2027-06-01", ends: "2027-06-30", bonus: 700, forKids: []int64{other}})
	w.today("2027-06-10")
	_, err := newChallengesService(w).MarkCompleted(t.Context(), w.parent(), id, w.kidID)
	if !errors.Is(err, service.ErrChallengeNotCompletable) {
		t.Fatalf("err = %v, want ErrChallengeNotCompletable", err)
	}
	w.wantAwardCount(id, 0)
}

func TestMarkCompleted_NotBeforeItStarts(t *testing.T) {
	w := newEngineWorld(t)
	id := w.addChallenge(challengeSpec{kind: "parent_decides", starts: "2027-06-20", ends: "2027-06-30", bonus: 700})
	w.today("2027-06-10")
	if _, err := newChallengesService(w).MarkCompleted(t.Context(), w.parent(), id, w.kidID); !errors.Is(err, service.ErrChallengeNotCompletable) {
		t.Fatalf("err = %v, want ErrChallengeNotCompletable", err)
	}
}

func TestEngineChallenge_EndedBeforeTheKidsFirstPlan_NotAwarded(t *testing.T) {
	w := newEngineWorld(t)
	id := w.addChallenge(challengeSpec{kind: "no_withdrawals", starts: "2027-05-01", ends: "2027-05-20", bonus: 100})
	w.today("2027-06-10")
	w.evaluateKid()
	w.wantAwardCount(id, 0)
}

func TestEngineChallenge_InactiveOrDeletedChallengeSkipped(t *testing.T) {
	for name, change := range map[string]string{
		"inactive": `UPDATE challenges SET active = false WHERE id = $1`,
		"deleted":  `UPDATE challenges SET deleted_at = now() WHERE id = $1`,
	} {
		t.Run(name, func(t *testing.T) {
			w := newEngineWorld(t)
			id := w.addChallenge(challengeSpec{kind: "deposit_total", starts: "2027-06-01", ends: "2027-06-30", amount: 1000, bonus: 100})
			w.exec(change, id)
			w.pocket(w.planID, "2027-06-03", 1000)
			w.today("2027-06-10")
			w.evaluateKid()
			w.wantAwardCount(id, 0)
		})
	}
}

func TestEngineChallenge_InactiveKidGetsNoAward(t *testing.T) {
	w := newEngineWorld(t)
	id := w.addChallenge(challengeSpec{kind: "deposit_total", starts: "2027-06-01", ends: "2027-06-30", amount: 1000, bonus: 100})
	w.pocket(w.planID, "2027-06-03", 1000)
	w.exec(`UPDATE users SET active = false WHERE id = $1`, w.kidID)
	w.today("2027-06-10")
	w.evaluateKid()
	w.wantAwardCount(id, 0)
}

func TestMarkCompleted_NoPlacablePlan_Waits(t *testing.T) {
	w := newEngineWorld(t)
	id := w.addChallenge(challengeSpec{kind: "parent_decides", starts: "2027-06-01", ends: "2027-06-30", bonus: 700})
	w.today("2027-06-10") // no pocket money in the challenge dates
	award, err := newChallengesService(w).MarkCompleted(t.Context(), w.parent(), id, w.kidID)
	if err != nil {
		t.Fatal(err)
	}
	if award.Status != "waiting" || award.WaitingReason == nil || *award.WaitingReason != "no_plan" {
		t.Fatalf("award = %+v, want waiting with reason no_plan", award)
	}
}

func TestMarkCompleted_HonoursTheEnginesGates(t *testing.T) {
	setup := func(t *testing.T) (*engineWorld, int64) {
		w := newEngineWorld(t)
		id := w.addChallenge(challengeSpec{kind: "parent_decides", starts: "2027-06-01", ends: "2027-06-30", bonus: 700})
		w.pocket(w.planID, "2027-06-05", 1000)
		w.today("2027-06-10")
		return w, id
	}
	cases := map[string]struct {
		change string
		want   error
	}{
		"off for the kid":    {`INSERT INTO reward_settings (kid_id, challenges_enabled) VALUES ($1, false)`, service.ErrFeatureDisabled},
		"off for the bank":   {`UPDATE reward_settings SET challenges_enabled = false WHERE kid_id IS NULL AND $1 > 0`, service.ErrFeatureDisabled},
		"inactive challenge": {`UPDATE challenges SET active = false WHERE $1 > 0`, service.ErrChallengeNotCompletable},
		"inactive kid":       {`UPDATE users SET active = false WHERE id = $1`, service.ErrChallengeNotCompletable},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			w, id := setup(t)
			w.exec(tc.change, w.kidID)
			_, err := newChallengesService(w).MarkCompleted(t.Context(), w.parent(), id, w.kidID)
			if !errors.Is(err, tc.want) {
				t.Fatalf("err = %v, want %v", err, tc.want)
			}
			w.wantAwardCount(id, 0)
		})
	}
}

// When several months close at once (catch-up), a challenge or achievement earned in that run belongs to
// the recap of the last month closed, not the oldest one.
func TestEngineChallenge_CatchUpAttributesTheAwardToTheLastClosedMonth(t *testing.T) {
	w := newEngineWorld(t)
	id := w.addChallenge(challengeSpec{kind: "deposit_total", starts: "2027-06-01", ends: "2027-08-31", amount: 5000, bonus: 500})
	w.pocket(w.planID, "2027-06-10", 5000)
	w.runOn("2027-09-16")
	got := w.wantAwardCount(id, 1)
	if got[0].RecapMonth != "2027-08-01" {
		t.Fatalf("award = %+v, want recap month 2027-08-01 (the last month closed in the catch-up)", got[0])
	}
}
