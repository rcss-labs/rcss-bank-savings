package httpapi_test

import (
	"testing"
)

type bonusFigures struct {
	PaidTotal             int64 `json:"paid_total"`
	PaidThisMonth         int64 `json:"paid_this_month"`
	Waiting               int64 `json:"waiting"`
	NextMonthPossible     int64 `json:"next_month_possible"`
	NextMonthAutomaticMax int64 `json:"next_month_automatic_max"`
}

type bonusKidRow struct {
	KidID        int64  `json:"kid_id"`
	KidName      string `json:"kid_name"`
	MonthlyLimit int64  `json:"monthly_limit"`
	bonusFigures
}

type liabilityBonuses struct {
	bonusFigures
	Kids []bonusKidRow `json:"kids"`
}

type liabilityWithBonuses struct {
	Bonuses liabilityBonuses `json:"bonuses"`
}

func (w reportsWorld) bonuses() liabilityBonuses {
	w.api.T.Helper()
	var out liabilityWithBonuses
	get(w.api.T, w.dad, "/api/v1/liability", &out)
	return out.Bonuses
}

func (b liabilityBonuses) kid(t *testing.T, id int64) bonusKidRow {
	t.Helper()
	for _, k := range b.Kids {
		if k.KidID == id {
			return k
		}
	}
	t.Fatalf("kid %d missing from %+v", id, b.Kids)
	return bonusKidRow{}
}

// clearStarterRewards switches the migration's starter streak rules and achievements off so a test
// sees only what it creates.
func (w reportsWorld) clearStarterRewards() {
	w.sql(`UPDATE streak_rules SET deleted_at = now()`)
	w.sql(`UPDATE achievements SET deleted_at = now()`)
}

func (w reportsWorld) streakRule(months, bonus int, repeats bool, run, completions int, kidID int64) int64 {
	w.api.T.Helper()
	var id int64
	if err := w.api.DB.QueryRow(`INSERT INTO streak_rules (name, applies_to_all, amount_agorot, months, bonus_agorot, repeats, active, counts_from)
		VALUES ('rule', true, 1000, $1, $2, $3, true, '2026-01-01') RETURNING id`, months, bonus, repeats).Scan(&id); err != nil {
		w.api.T.Fatal(err)
	}
	w.sql(`INSERT INTO streak_progress (rule_id, kid_id, run_count, completions) VALUES ($1, $2, $3, $4)`, id, kidID, run, completions)
	return id
}

func (w reportsWorld) challenge(kind string, startsOn, endsOn string, bonus int, adminID int64) int64 {
	w.api.T.Helper()
	var id int64
	if err := w.api.DB.QueryRow(`INSERT INTO challenges (name, description, applies_to_all, starts_on, ends_on, kind, amount_agorot, bonus_agorot, active, created_by)
		VALUES ('challenge', '', true, $1, $2, $3, $4, $5, true, $6) RETURNING id`,
		startsOn, endsOn, kind, amountFor(kind), bonus, adminID).Scan(&id); err != nil {
		w.api.T.Fatal(err)
	}
	return id
}

func amountFor(kind string) any {
	if kind == "deposit_total" {
		return 5000
	}
	return nil
}

func (w reportsWorld) achievement(bonus int) int64 {
	w.api.T.Helper()
	var id int64
	if err := w.api.DB.QueryRow(`INSERT INTO achievements (name, description, icon, kind, bonus_agorot, hidden, active)
		VALUES ('ach', '', 'trophy', 'parent_awarded', $1, false, true) RETURNING id`, bonus).Scan(&id); err != nil {
		w.api.T.Fatal(err)
	}
	return id
}

// manualAward inserts a manual award in the given state (a waiting one needs its reason).
func (w reportsWorld) manualAward(kidID int64, bonus int, status string, waitingReason any) {
	w.api.T.Helper()
	w.sql(`INSERT INTO awards (kid_id, source_kind, title, recap_month, earned_on, bonus_agorot, status, waiting_reason)
		VALUES ($1, 'manual', 'award', '2026-06-01', '2026-06-10', $2, $3, $4)`, kidID, bonus, status, waitingReason)
}

func TestLiabilityBonuses_PaidTotalsExcludeReversed(t *testing.T) {
	w := newReportsWorld(t)
	plan := w.plan(w.kid, nil, nil)
	w.bonusEntry(plan, 1000, "2026-06-10")
	w.bonusEntry(plan, 700, "2026-05-20")
	w.bonusEntry(plan, 300, "2026-06-12")
	planID := int64(plan["id"].(float64))
	w.sql(`INSERT INTO ledger_entries (plan_id, kind, amount_agorot, effective_date, reverses_entry_id)
	       VALUES ($1, 'reversal', -300, '2026-06-13', (SELECT id FROM ledger_entries WHERE plan_id = $1 AND amount_agorot = 300 AND kind = 'bonus'))`, planID)
	w.manualAward(w.kid.UserID, 1200, "waiting", "monthly_limit")
	w.manualAward(w.kid.UserID, 555, "declined", nil)

	b := w.bonuses()
	want := bonusFigures{PaidTotal: 1700, PaidThisMonth: 1000, Waiting: 1200}
	if b.bonusFigures != want {
		t.Fatalf("totals %+v, want %+v", b.bonusFigures, want)
	}
	if row := b.kid(t, w.kid.UserID); row.bonusFigures != want || row.KidName != "noa" {
		t.Fatalf("kid row %+v", row)
	}
}

// nextMonthWorld builds one kid with: a rule one month from completing (1000), a rule two months away,
// a finished non-repeating rule, an open challenge (2000), a failed one, one starting too late,
// an unearned achievement (500) and an earned one.
func nextMonthWorld(t *testing.T) reportsWorld {
	t.Helper()
	w := newReportsWorld(t)
	w.clearStarterRewards()
	kid := w.kid.UserID
	w.streakRule(3, 1000, true, 2, 0, kid)
	w.streakRule(4, 7777, true, 2, 0, kid)
	w.streakRule(3, 6666, false, 2, 1, kid)
	w.challenge("parent_decides", "2026-06-01", "2026-07-31", 2000, w.dad.UserID)
	w.challenge("deposit_total", "2026-05-01", "2026-05-31", 9999, w.dad.UserID) // ended short of 5000: failed
	w.challenge("parent_decides", "2026-08-01", "2026-08-31", 8888, w.dad.UserID)
	w.achievement(500)
	earned := w.achievement(4000)
	w.sql(`INSERT INTO awards (kid_id, source_kind, achievement_id, title, recap_month, earned_on, bonus_agorot, status)
	       VALUES ($1, 'achievement', $2, 'earned', '2026-06-01', '2026-06-01', 4000, 'declined')`, kid, earned)
	return w
}

func setKidLimit(w reportsWorld, kidID int64, limit int) {
	w.sql(`INSERT INTO reward_settings (kid_id, monthly_bonus_limit_agorot) VALUES ($1, $2)
	       ON CONFLICT ((coalesce(kid_id, 0))) DO UPDATE SET monthly_bonus_limit_agorot = EXCLUDED.monthly_bonus_limit_agorot`, kidID, limit)
}

func TestLiabilityBonuses_NextMonth(t *testing.T) {
	w := nextMonthWorld(t)
	setKidLimit(w, w.kid.UserID, 3000)

	b := w.bonuses()
	if b.NextMonthPossible != 3500 || b.NextMonthAutomaticMax != 3000 {
		t.Fatalf("totals %+v", b.bonusFigures)
	}
	if row := b.kid(t, w.kid.UserID); row.NextMonthPossible != 3500 || row.NextMonthAutomaticMax != 3000 || row.MonthlyLimit != 3000 {
		t.Fatalf("kid row %+v", row)
	}

	setKidLimit(w, w.kid.UserID, 9000)
	if b := w.bonuses(); b.NextMonthPossible != 3500 || b.NextMonthAutomaticMax != 3500 {
		t.Fatalf("with a high limit: %+v", b.bonusFigures)
	}
}

func TestLiabilityBonuses_FeatureOffRemovesItsPart(t *testing.T) {
	w := nextMonthWorld(t)
	kid := w.kid.UserID
	setKidLimit(w, kid, 9000)

	w.sql(`UPDATE reward_settings SET streaks_enabled = false WHERE kid_id = $1`, kid)
	if got := w.bonuses().NextMonthPossible; got != 2500 {
		t.Fatalf("streaks off: %d, want 2500", got)
	}
	w.sql(`UPDATE reward_settings SET challenges_enabled = false WHERE kid_id IS NULL`) // the bank switch
	if got := w.bonuses().NextMonthPossible; got != 500 {
		t.Fatalf("challenges off: %d, want 500", got)
	}
	w.sql(`UPDATE reward_settings SET achievements_enabled = false WHERE kid_id = $1`, kid)
	if got := w.bonuses().NextMonthPossible; got != 0 {
		t.Fatalf("achievements off: %d, want 0", got)
	}
}

func TestLiabilityBonuses_InactiveRulesAndDeletedRowsAreIgnored(t *testing.T) {
	w := nextMonthWorld(t)
	setKidLimit(w, w.kid.UserID, 9000)
	w.sql(`UPDATE streak_rules SET active = false WHERE bonus_agorot = 1000`)
	w.sql(`UPDATE challenges SET deleted_at = now() WHERE bonus_agorot = 2000`)
	w.sql(`UPDATE achievements SET active = false WHERE bonus_agorot = 500`)
	if got := w.bonuses().NextMonthPossible; got != 0 {
		t.Fatalf("possible %d, want 0", got)
	}
}

func TestLiabilityBonuses_TotalsEqualSumOfKids(t *testing.T) {
	w := nextMonthWorld(t)
	lev := w.api.SeedKid("lev", kidPassword)
	setKidLimit(w, w.kid.UserID, 3000)
	setKidLimit(w, lev.UserID, 1200)
	levPlan := w.plan(lev, nil, nil)
	w.bonusEntry(levPlan, 400, "2026-06-02")
	w.manualAward(lev.UserID, 250, "waiting", "no_plan")

	b := w.bonuses()
	if len(b.Kids) != 2 {
		t.Fatalf("kids: %+v", b.Kids)
	}
	var sum bonusFigures
	for _, k := range b.Kids {
		sum.PaidTotal += k.PaidTotal
		sum.PaidThisMonth += k.PaidThisMonth
		sum.Waiting += k.Waiting
		sum.NextMonthPossible += k.NextMonthPossible
		sum.NextMonthAutomaticMax += k.NextMonthAutomaticMax
	}
	if sum != b.bonusFigures {
		t.Fatalf("totals %+v, sum of kids %+v", b.bonusFigures, sum)
	}
	// noa: 3500 possible, capped at 3000. lev has no streak progress, but the open challenge (2000), the
	// unearned achievement (500) and the achievement only noa earned (4000) are all still open to lev: 6500, capped at 1200.
	if b.kid(t, lev.UserID).NextMonthPossible != 6500 || b.kid(t, lev.UserID).NextMonthAutomaticMax != 1200 || b.kid(t, lev.UserID).PaidTotal != 400 || b.kid(t, lev.UserID).Waiting != 250 {
		t.Fatalf("lev row %+v", b.kid(t, lev.UserID))
	}
	if b.NextMonthAutomaticMax != 3000+1200 {
		t.Fatalf("automatic max %d", b.NextMonthAutomaticMax)
	}
}

func TestOverview_ListsAwardsWaitingWithReasonAndSuggestedPlan(t *testing.T) {
	w := newReportsWorld(t)
	plan := w.plan(w.kid, nil, nil)
	w.deposit(plan, 3000, "pocket_money", nil)
	planID := int64(plan["id"].(float64))
	w.sql(`INSERT INTO awards (kid_id, source_kind, title, recap_month, earned_on, bonus_agorot, status, waiting_reason, placement_from, placement_to)
	       VALUES ($1, 'manual', 'needs a plan', '2026-06-01', '2026-06-10', 900, 'waiting', 'no_plan', '2026-06-01', '2026-06-30')`, w.kid.UserID)
	w.sql(`INSERT INTO awards (kid_id, source_kind, title, recap_month, earned_on, bonus_agorot, status, waiting_reason, target_plan_id)
	       VALUES ($1, 'manual', 'over the limit', '2026-06-01', '2026-06-11', 400, 'waiting', 'monthly_limit', $2)`, w.kid.UserID, planID)
	w.sql(`INSERT INTO awards (kid_id, source_kind, title, recap_month, earned_on, bonus_agorot, status)
	       VALUES ($1, 'manual', 'already due', '2026-06-01', '2026-06-12', 100, 'due')`, w.kid.UserID)

	var overview struct {
		Kids []struct {
			KidID         int64 `json:"kid_id"`
			AwardsWaiting []struct {
				AwardID         int64  `json:"award_id"`
				Title           string `json:"title"`
				BonusAgorot     int64  `json:"bonus_agorot"`
				Reason          string `json:"reason"`
				SuggestedPlanID *int64 `json:"suggested_plan_id"`
			} `json:"awards_waiting"`
		} `json:"kids"`
	}
	get(t, w.dad, "/api/v1/overview", &overview)
	if len(overview.Kids) != 1 {
		t.Fatalf("kids: %+v", overview.Kids)
	}
	waiting := overview.Kids[0].AwardsWaiting
	if len(waiting) != 2 {
		t.Fatalf("waiting awards: %+v", waiting)
	}
	byTitle := map[string]int{"needs a plan": -1, "over the limit": -1}
	for i, a := range waiting {
		byTitle[a.Title] = i
	}
	noPlan, overLimit := waiting[byTitle["needs a plan"]], waiting[byTitle["over the limit"]]
	if noPlan.Reason != "no_plan" || noPlan.BonusAgorot != 900 || noPlan.SuggestedPlanID == nil || *noPlan.SuggestedPlanID != planID || noPlan.AwardID == 0 {
		t.Fatalf("no_plan award: %+v", noPlan)
	}
	if overLimit.Reason != "monthly_limit" || overLimit.BonusAgorot != 400 || overLimit.SuggestedPlanID != nil {
		t.Fatalf("monthly_limit award: %+v", overLimit)
	}
}

func TestLiabilityBonuses_InactiveKidAppearsOnlyWithPaidOrWaitingBonuses(t *testing.T) {
	w := nextMonthWorld(t)
	setKidLimit(w, w.kid.UserID, 9000)
	idle := w.api.SeedKid("idle", kidPassword)
	holder := w.api.SeedKid("holder", kidPassword)
	holderPlan := w.plan(holder, nil, nil)
	w.bonusEntry(holderPlan, 300, "2026-06-02")
	w.sql(`UPDATE users SET active = false WHERE id IN ($1, $2)`, idle.UserID, holder.UserID)

	b := w.bonuses()
	for _, k := range b.Kids {
		if k.KidID == idle.UserID {
			t.Fatalf("inactive kid without bonuses listed: %+v", k)
		}
	}
	row := b.kid(t, holder.UserID)
	if row.PaidTotal != 300 || row.NextMonthPossible != 0 || row.NextMonthAutomaticMax != 0 {
		t.Fatalf("inactive kid row %+v", row)
	}
	if b.NextMonthPossible != 3500 {
		t.Fatalf("inactive kid must add nothing: %+v", b.bonusFigures)
	}
}

func TestLiabilityBonuses_AwardedChallengeIsNotCounted(t *testing.T) {
	w := newReportsWorld(t)
	w.clearStarterRewards()
	setKidLimit(w, w.kid.UserID, 9000)
	done := w.challenge("parent_decides", "2026-06-01", "2026-07-31", 2000, w.dad.UserID)
	w.challenge("parent_decides", "2026-06-01", "2026-07-31", 700, w.dad.UserID)
	w.sql(`INSERT INTO awards (kid_id, source_kind, challenge_id, title, recap_month, earned_on, bonus_agorot, status)
	       VALUES ($1, 'challenge', $2, 'done', '2026-06-01', '2026-06-01', 2000, 'declined')`, w.kid.UserID, done)
	if got := w.bonuses().NextMonthPossible; got != 700 {
		t.Fatalf("possible %d, want 700", got)
	}
}

func TestLiabilityBonuses_RuleForOtherKidIsNotCounted(t *testing.T) {
	w := newReportsWorld(t)
	w.clearStarterRewards()
	lev := w.api.SeedKid("lev", kidPassword)
	rule := w.streakRule(3, 1000, true, 2, 0, w.kid.UserID)
	w.sql(`UPDATE streak_rules SET applies_to_all = false WHERE id = $1`, rule)
	w.sql(`INSERT INTO streak_rule_kids (rule_id, kid_id) VALUES ($1, $2)`, rule, lev.UserID)
	w.sql(`INSERT INTO streak_progress (rule_id, kid_id, run_count, completions) VALUES ($1, $2, 2, 0)`, rule, lev.UserID)
	b := w.bonuses()
	if got := b.kid(t, w.kid.UserID).NextMonthPossible; got != 0 {
		t.Fatalf("noa %d, want 0", got)
	}
	if got := b.kid(t, lev.UserID).NextMonthPossible; got != 1000 {
		t.Fatalf("lev %d, want 1000", got)
	}
}

func TestLiabilityBonuses_ClosedPlanBonusCountsAsPaid(t *testing.T) {
	w := newReportsWorld(t)
	plan := w.plan(w.kid, nil, nil)
	w.bonusEntry(plan, 800, "2026-05-02")
	w.sql(`UPDATE plans SET status = 'closed' WHERE id = $1`, int64(plan["id"].(float64)))
	if got := w.bonuses().PaidTotal; got != 800 {
		t.Fatalf("paid total %d, want 800", got)
	}
}

func TestLiabilityBonuses_ParentDecidesChallengeEndedBeforeThisMonthIsNotCounted(t *testing.T) {
	w := newReportsWorld(t)
	w.clearStarterRewards()
	setKidLimit(w, w.kid.UserID, 9000)
	w.challenge("parent_decides", "2026-04-01", "2026-05-31", 5000, w.dad.UserID) // ended last month
	w.challenge("parent_decides", "2026-05-01", "2026-06-10", 300, w.dad.UserID)  // ended this month: still open to decide
	if got := w.bonuses().NextMonthPossible; got != 300 {
		t.Fatalf("possible %d, want 300", got)
	}
}

func TestLiabilityBonuses_RequestKindsFollowTheSwitch(t *testing.T) {
	w := nextMonthWorld(t)
	kid := w.kid.UserID
	setKidLimit(w, kid, 99999)
	base := w.bonuses().NextMonthPossible
	w.sql(`INSERT INTO achievements (name, description, icon, kind, target_count, bonus_agorot, hidden, active)
	       VALUES ('first', '', 'star', 'requests_deposited', 1, 700, false, true)`)
	w.sql(`INSERT INTO challenges (name, description, applies_to_all, starts_on, ends_on, kind, day_of_month, bonus_agorot, active, created_by)
	       VALUES ('monthly', '', true, '2026-06-01', '2026-07-31', 'requests_every_month', 20, 300, true, $1)`, w.dad.UserID)
	if got := w.bonuses().NextMonthPossible; got != base+1000 {
		t.Fatalf("requests on: possible %d, want %d", got, base+1000)
	}
	w.sql(`UPDATE reward_settings SET requests_enabled = false WHERE kid_id = $1`, kid)
	if got := w.bonuses().NextMonthPossible; got != base {
		t.Fatalf("requests off for the kid: possible %d, want %d", got, base)
	}
	w.sql(`UPDATE reward_settings SET requests_enabled = true WHERE kid_id = $1`, kid)
	w.sql(`UPDATE reward_settings SET requests_enabled = false WHERE kid_id IS NULL`)
	if got := w.bonuses().NextMonthPossible; got != base {
		t.Fatalf("requests off for the bank: possible %d, want %d", got, base)
	}
}
