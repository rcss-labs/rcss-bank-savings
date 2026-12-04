package service_test

import (
	"context"
	"database/sql"
	"fmt"
	"sync"
	"testing"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/service"
)

// engineWorld is a jobWorld whose kid has a 2000 minimum and a 10000 monthly bonus limit. The starter
// streak rules are switched off so each test sees only the rules it adds.
type engineWorld struct {
	*jobWorld
	kidID int64
}

func newEngineWorld(t *testing.T) *engineWorld {
	t.Helper()
	w := &engineWorld{jobWorld: newJobWorld(t)}
	if err := w.api.DB.QueryRow(`SELECT kid_id FROM plans WHERE id = $1`, w.planID).Scan(&w.kidID); err != nil {
		t.Fatal(err)
	}
	w.exec(`UPDATE streak_rules SET active = false`)
	w.exec(`UPDATE users SET min_saving_agorot = 2000 WHERE id = $1`, w.kidID)
	w.exec(`UPDATE reward_settings SET monthly_bonus_limit_agorot = 10000 WHERE kid_id IS NULL`)
	return w
}

func (w *engineWorld) exec(query string, args ...any) {
	w.api.T.Helper()
	if _, err := w.api.DB.Exec(query, args...); err != nil {
		w.api.T.Fatal(err)
	}
}

// addRule adds an active rule for every kid that counts from June 2027.
func (w *engineWorld) addRule(amount int64, months int, bonus int64, repeats bool) int64 {
	w.api.T.Helper()
	var id int64
	err := w.api.DB.QueryRow(`INSERT INTO streak_rules (name, applies_to_all, amount_agorot, months, bonus_agorot, repeats, active, counts_from)
		VALUES ('Saver', true, $1, $2, $3, $4, true, '2027-06-01') RETURNING id`, amount, months, bonus, repeats).Scan(&id)
	if err != nil {
		w.api.T.Fatal(err)
	}
	return id
}

// pocket records pocket money on a plan on the given day.
func (w *engineWorld) pocket(planID int64, day string, amount int64) {
	w.api.T.Helper()
	w.exec(`INSERT INTO ledger_entries (plan_id, kind, amount_agorot, source, effective_date, created_by)
		VALUES ($1, 'deposit', $2, 'pocket_money', $3, $4)`, planID, amount, day, w.dadID)
}

// pocketMonths puts pocket money on the first plan on the 1st of consecutive months, from firstMonth.
// A zero amount skips that month.
func (w *engineWorld) pocketMonths(firstMonth string, amounts ...int64) {
	w.api.T.Helper()
	month, err := calendar.Parse(firstMonth)
	if err != nil {
		w.api.T.Fatal(err)
	}
	for _, amount := range amounts {
		if amount > 0 {
			w.pocket(w.planID, month.String(), amount)
		}
		month = calendar.NextMonthStart(month)
	}
}

func (w *engineWorld) runOn(day string) {
	w.api.T.Helper()
	w.today(day)
	w.run()
}

type awardRow struct {
	RuleID int64
	Period string
	Status string
	Bonus  int64
	Reason string
}

func (w *engineWorld) streakAwards() []awardRow {
	w.api.T.Helper()
	rows, err := w.api.DB.Query(`SELECT streak_rule_id, period_month::text, status, bonus_agorot, coalesce(waiting_reason, '')
		FROM awards WHERE source_kind = 'streak' ORDER BY period_month, streak_rule_id`)
	if err != nil {
		w.api.T.Fatal(err)
	}
	defer rows.Close()
	var out []awardRow
	for rows.Next() {
		var r awardRow
		if err := rows.Scan(&r.RuleID, &r.Period, &r.Status, &r.Bonus, &r.Reason); err != nil {
			w.api.T.Fatal(err)
		}
		out = append(out, r)
	}
	return out
}

type bonusRow struct {
	Amount int64
	Day    string
}

func (w *engineWorld) bonuses() []bonusRow {
	w.api.T.Helper()
	rows, err := w.api.DB.Query(`SELECT amount_agorot, effective_date::text FROM ledger_entries WHERE kind = 'bonus' ORDER BY id`)
	if err != nil {
		w.api.T.Fatal(err)
	}
	defer rows.Close()
	var out []bonusRow
	for rows.Next() {
		var r bonusRow
		if err := rows.Scan(&r.Amount, &r.Day); err != nil {
			w.api.T.Fatal(err)
		}
		out = append(out, r)
	}
	return out
}

type monthRow struct {
	Month  string
	Pocket int64
}

func (w *engineWorld) kidMonths() []monthRow {
	w.api.T.Helper()
	rows, err := w.api.DB.Query(`SELECT month::text, pocket_money_agorot FROM kid_months WHERE kid_id = $1 ORDER BY month`, w.kidID)
	if err != nil {
		w.api.T.Fatal(err)
	}
	defer rows.Close()
	var out []monthRow
	for rows.Next() {
		var r monthRow
		if err := rows.Scan(&r.Month, &r.Pocket); err != nil {
			w.api.T.Fatal(err)
		}
		out = append(out, r)
	}
	return out
}

func (w *engineWorld) progress(ruleID int64) (run, completions int) {
	w.api.T.Helper()
	err := w.api.DB.QueryRow(`SELECT coalesce(max(run_count), 0), coalesce(max(completions), 0) FROM streak_progress WHERE rule_id = $1 AND kid_id = $2`,
		ruleID, w.kidID).Scan(&run, &completions)
	if err != nil {
		w.api.T.Fatal(err)
	}
	return run, completions
}

func (w *engineWorld) rules() *service.StreakRules {
	return service.NewStreakRules(w.api.Store, w.api.Clock, w.loc, service.NewRewardSettings(w.api.Store, w.api.Clock, w.loc))
}

func wantAwards(t *testing.T, got []awardRow, want ...awardRow) {
	t.Helper()
	if fmt.Sprint(got) != fmt.Sprint(want) {
		t.Fatalf("streak awards = %+v, want %+v", got, want)
	}
}

func wantBonuses(t *testing.T, got []bonusRow, want ...bonusRow) {
	t.Helper()
	if fmt.Sprint(got) != fmt.Sprint(want) {
		t.Fatalf("bonus entries = %+v, want %+v", got, want)
	}
}

func wantProgress(t *testing.T, w *engineWorld, ruleID int64, wantRun, wantCompletions int) {
	t.Helper()
	if run, completions := w.progress(ruleID); run != wantRun || completions != wantCompletions {
		t.Fatalf("progress = {%d,%d}, want {%d,%d}", run, completions, wantRun, wantCompletions)
	}
}

func TestEngine_StreakPaysAfterThreeQualifyingMonths(t *testing.T) {
	w := newEngineWorld(t)
	rule := w.addRule(3000, 3, 1000, false)
	w.pocketMonths("2027-06-01", 3000, 3000, 3000)
	w.runOn("2027-09-01")
	wantAwards(t, w.streakAwards(), awardRow{rule, "2027-08-01", "paid", 1000, ""})
	wantBonuses(t, w.bonuses(), bonusRow{1000, "2027-09-01"})
	if got := len(w.kidMonths()); got != 3 {
		t.Fatalf("kid_months rows = %d, want 3", got)
	}
}

func TestEngine_MonthAtExactlyTheMinimumBreaksTheStreak(t *testing.T) {
	w := newEngineWorld(t)
	rule := w.addRule(3000, 3, 1000, false)
	w.pocketMonths("2027-06-01", 3000, 3000, 2000)
	w.runOn("2027-09-01")
	wantAwards(t, w.streakAwards())
	wantProgress(t, w, rule, 0, 0)
	if got := len(w.kidMonths()); got != 3 {
		t.Fatalf("kid_months rows = %d, want 3", got)
	}
}

func TestEngine_BrokenStreakStartsOver(t *testing.T) {
	w := newEngineWorld(t)
	rule := w.addRule(3000, 3, 1000, false)
	w.pocketMonths("2027-06-01", 3000, 0, 3000, 3000, 3000)
	w.runOn("2027-11-01")
	wantAwards(t, w.streakAwards(), awardRow{rule, "2027-10-01", "paid", 1000, ""})
}

func TestEngine_RepeatingRulePaysAgain(t *testing.T) {
	t.Run("repeating", func(t *testing.T) {
		w := newEngineWorld(t)
		rule := w.addRule(3000, 3, 1000, true)
		w.pocketMonths("2027-06-01", 3000, 3000, 3000, 3000, 3000, 3000)
		w.runOn("2027-12-01")
		wantAwards(t, w.streakAwards(),
			awardRow{rule, "2027-08-01", "paid", 1000, ""},
			awardRow{rule, "2027-11-01", "paid", 1000, ""})
		wantProgress(t, w, rule, 0, 2)
	})
	t.Run("not repeating", func(t *testing.T) {
		w := newEngineWorld(t)
		rule := w.addRule(3000, 3, 1000, false)
		w.pocketMonths("2027-06-01", 3000, 3000, 3000, 3000, 3000, 3000)
		w.runOn("2027-12-01")
		wantAwards(t, w.streakAwards(), awardRow{rule, "2027-08-01", "paid", 1000, ""})
	})
}

func TestEngine_RuleEditedMidStreak(t *testing.T) {
	setup := func(t *testing.T) (*engineWorld, int64) {
		w := newEngineWorld(t)
		rule := w.addRule(3000, 3, 1000, false)
		w.pocketMonths("2027-06-01", 3000, 3000)
		w.runOn("2027-08-01")
		wantProgress(t, w, rule, 2, 0)
		w.today("2027-08-10")
		return w, rule
	}
	t.Run("amount changed", func(t *testing.T) {
		w, rule := setup(t)
		amount := money.Agorot(4000)
		if _, err := w.rules().Update(t.Context(), w.dadID, rule, service.StreakRulePatch{AmountAgorot: &amount}); err != nil {
			t.Fatal(err)
		}
		w.pocket(w.planID, "2027-08-10", 4000)
		w.runOn("2027-09-01")
		wantAwards(t, w.streakAwards())
		wantProgress(t, w, rule, 1, 0)
	})
	t.Run("bonus changed", func(t *testing.T) {
		w, rule := setup(t)
		bonus := money.Agorot(2500)
		if _, err := w.rules().Update(t.Context(), w.dadID, rule, service.StreakRulePatch{BonusAgorot: &bonus}); err != nil {
			t.Fatal(err)
		}
		w.pocket(w.planID, "2027-08-10", 3000)
		w.runOn("2027-09-01")
		wantAwards(t, w.streakAwards(), awardRow{rule, "2027-08-01", "paid", 2500, ""})
	})
}

func TestEngine_MonthlyBonusLimit(t *testing.T) {
	w := newEngineWorld(t)
	big := w.addRule(3000, 3, 7000, false)
	small := w.addRule(3000, 3, 5000, false)
	w.pocketMonths("2027-06-01", 3000, 3000, 3000)
	w.runOn("2027-09-01")
	wantAwards(t, w.streakAwards(),
		awardRow{big, "2027-08-01", "paid", 7000, ""},
		awardRow{small, "2027-08-01", "waiting", 5000, "monthly_limit"})
	wantBonuses(t, w.bonuses(), bonusRow{7000, "2027-09-01"})
}

func TestEngine_MinimumRaisedAboveRuleAmount(t *testing.T) {
	w := newEngineWorld(t)
	rule := w.addRule(3000, 3, 1000, false)
	w.pocketMonths("2027-06-01", 3000, 3000)
	w.runOn("2027-07-01")
	wantProgress(t, w, rule, 1, 0)
	w.exec(`UPDATE users SET min_saving_agorot = 3000 WHERE id = $1`, w.kidID)
	w.runOn("2027-08-01")
	wantProgress(t, w, rule, 0, 0)
	wantAwards(t, w.streakAwards())
}

func TestEngine_BonusAndExternalMoneyDoNotCount(t *testing.T) {
	w := newEngineWorld(t)
	rule := w.addRule(3000, 3, 1000, false)
	for _, month := range []string{"2027-06-01", "2027-07-01", "2027-08-01"} {
		w.pocket(w.planID, month, 2000)
		w.deposit(w.planID, month, 5000)
		w.exec(`INSERT INTO ledger_entries (plan_id, kind, amount_agorot, effective_date, created_by)
			VALUES ($1, 'bonus', 1000, $2, $3)`, w.planID, month, w.dadID)
	}
	w.runOn("2027-09-01")
	wantAwards(t, w.streakAwards())
	wantProgress(t, w, rule, 0, 0)
	months := w.kidMonths()
	if len(months) != 3 {
		t.Fatalf("kid_months = %+v, want June to August", months)
	}
	for _, m := range months {
		if m.Pocket != 2000 {
			t.Fatalf("kid month %+v, want only the 2000 of pocket money", m)
		}
	}
}

func TestEngine_DepositsAcrossPlansAddUp(t *testing.T) {
	w := newEngineWorld(t)
	rule := w.addRule(3000, 3, 1000, false)
	second := w.addPlan()
	for _, month := range []string{"2027-06-01", "2027-07-01", "2027-08-01"} {
		w.pocket(w.planID, month, 1500)
		w.pocket(second, month, 1500)
	}
	w.runOn("2027-09-01")
	wantAwards(t, w.streakAwards(), awardRow{rule, "2027-08-01", "paid", 1000, ""})
}

func TestEngine_KidMonthWaitsForEveryPlan(t *testing.T) {
	w := newEngineWorld(t)
	second := w.addPlan()
	w.pocket(w.planID, "2027-06-01", 3000)
	hook := w.api.Engine.AfterMonthClosed
	w.job.AfterRun = nil
	w.job.AfterMonthClosed = func(ctx context.Context, tx *sql.Tx, plan service.Plan, month calendar.Date) error {
		if plan.ID == second {
			return nil // the hook is withheld for the second plan
		}
		return hook(ctx, tx, plan, month)
	}
	w.runOn("2027-07-01")
	if rows := w.kidMonths(); len(rows) != 0 {
		t.Fatalf("kid_months after the first plan closed = %+v, want none while the second plan is still open", rows)
	}

	tx, err := w.api.DB.BeginTx(t.Context(), nil)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback()
	if err := hook(t.Context(), tx, service.Plan{ID: second, KidID: w.kidID}, calendar.Date{Year: 2027, Month: 6, Day: 1}); err != nil {
		t.Fatal(err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatal(err)
	}
	if rows := w.kidMonths(); len(rows) != 1 || rows[0] != (monthRow{"2027-06-01", 3000}) {
		t.Fatalf("kid_months after the second plan closed = %+v, want exactly June with 3000", rows)
	}
}

func TestEngine_PlanMaturingMidMonth_ClosesAtSweep(t *testing.T) {
	w := newEngineWorld(t)
	w.configure(w.planID, "2027-06-01", "2027-06-01", "2027-08-16", 7959, 7959)
	w.pocketMonths("2027-06-01", 3000, 3000, 3000)
	w.runOn("2027-08-16")
	if got := w.status(w.planID); got != "matured" {
		t.Fatalf("plan status = %q, want matured", got)
	}
	if rows := w.kidMonths(); len(rows) != 2 || rows[1].Month != "2027-07-01" {
		t.Fatalf("kid_months on the 16th = %+v, want June and July only", rows)
	}
	w.runOn("2027-09-01")
	if rows := w.kidMonths(); len(rows) != 3 || rows[2] != (monthRow{"2027-08-01", 3000}) {
		t.Fatalf("kid_months after the sweep = %+v, want August added", rows)
	}
}

func TestEngine_KidWithOnlyMaturedPlans_StillCloses(t *testing.T) {
	w := newEngineWorld(t)
	w.configure(w.planID, "2027-06-01", "2027-06-01", "2027-07-01", 7959, 7959)
	w.pocketMonths("2027-06-01", 3000)
	w.runOn("2027-09-01")
	if got := w.status(w.planID); got != "matured" {
		t.Fatalf("plan status = %q, want matured", got)
	}
	if rows := w.kidMonths(); len(rows) != 3 || rows[2].Month != "2027-08-01" {
		t.Fatalf("kid_months = %+v, want June to August", rows)
	}
}

func TestEngine_CatchUpAfterDowntime(t *testing.T) {
	w := newEngineWorld(t)
	rule := w.addRule(3000, 3, 1000, false)
	w.pocketMonths("2027-06-01", 3000, 3000, 3000)
	w.runOn("2027-09-16")
	if got := len(w.kidMonths()); got != 3 {
		t.Fatalf("kid_months rows = %d, want 3", got)
	}
	wantAwards(t, w.streakAwards(), awardRow{rule, "2027-08-01", "paid", 1000, ""})
	wantBonuses(t, w.bonuses(), bonusRow{1000, "2027-09-16"})
}

// tableCounts is the row count of every table the engine or the payer writes to.
func tableCounts(t *testing.T, w *engineWorld) string {
	t.Helper()
	var out string
	for _, table := range []string{"kid_months", "awards", "ledger_entries", "streak_progress", "audit_log"} {
		var n int
		if err := w.api.DB.QueryRow(`SELECT count(*) FROM ` + table).Scan(&n); err != nil {
			t.Fatal(err)
		}
		out += fmt.Sprintf("%s=%d ", table, n)
	}
	return out
}

func TestEngine_IsIdempotent(t *testing.T) {
	w := newEngineWorld(t)
	w.addRule(3000, 3, 1000, false)
	w.pocketMonths("2027-06-01", 3000, 3000, 3000)
	w.runOn("2027-09-01")
	before := tableCounts(t, w)
	w.run()
	if err := w.api.Engine.EvaluateKid(t.Context(), w.kidID); err != nil {
		t.Fatal(err)
	}
	if after := tableCounts(t, w); after != before {
		t.Fatalf("rows changed on a repeat evaluation: before %s after %s", before, after)
	}
}

func TestEngine_ConcurrentRunsAwardOnce(t *testing.T) {
	w := newEngineWorld(t)
	rule := w.addRule(3000, 3, 1000, false)
	second := w.addPlan()
	for _, month := range []string{"2027-06-01", "2027-07-01", "2027-08-01"} {
		w.pocket(w.planID, month, 1500)
		w.pocket(second, month, 1500)
	}
	w.runOn("2027-08-01")
	w.today("2027-09-01")

	var wg sync.WaitGroup
	summaries := make([]service.RunSummary, 2)
	errs := make([]error, 2)
	start := make(chan struct{})
	for i := range summaries {
		wg.Add(1)
		go func() {
			defer wg.Done()
			<-start
			summaries[i], errs[i] = w.job.Run(context.Background())
		}()
	}
	close(start)
	wg.Wait()
	for i := range summaries {
		if errs[i] != nil || len(summaries[i].Errors) != 0 {
			t.Fatalf("run %d: err %v, summary errors %v", i, errs[i], summaries[i].Errors)
		}
	}
	if got := len(w.kidMonths()); got != 3 {
		t.Fatalf("kid_months rows = %d, want 3 (one per month)", got)
	}
	wantAwards(t, w.streakAwards(), awardRow{rule, "2027-08-01", "paid", 1000, ""})
	wantBonuses(t, w.bonuses(), bonusRow{1000, "2027-09-01"})
}

func TestEngine_HookFailureRollsBackTheInterestEntry(t *testing.T) {
	w := newEngineWorld(t)
	w.pocketMonths("2027-06-01", 3000)
	w.exec(`DROP TABLE streak_rules CASCADE`)
	w.today("2027-07-01")
	summary, err := w.job.Run(t.Context())
	if err != nil {
		t.Fatalf("Run: %v", err)
	}
	if len(summary.Errors) == 0 {
		t.Fatal("the job reported no error although the engine could not read its rules")
	}
	if got := w.interest(w.planID); len(got) != 0 {
		t.Fatalf("interest rows = %+v, want none: the failed hook must roll the month back", got)
	}
}

func TestEngine_StreaksOffForKid_NoAward_RunResets(t *testing.T) {
	w := newEngineWorld(t)
	rule := w.addRule(3000, 3, 1000, false)
	w.pocketMonths("2027-06-01", 3000, 3000, 3000)
	w.runOn("2027-08-01")
	wantProgress(t, w, rule, 2, 0)
	w.exec(`INSERT INTO reward_settings (kid_id, streaks_enabled, monthly_bonus_limit_agorot) VALUES ($1, false, 10000)`, w.kidID)
	w.runOn("2027-09-01")
	wantAwards(t, w.streakAwards())
	wantProgress(t, w, rule, 0, 0)
}

func TestEngine_ReversalDatedNextMonthDoesNotReopenAClosedMonth(t *testing.T) {
	w := newEngineWorld(t)
	w.addRule(3000, 3, 1000, false)
	w.pocket(w.planID, "2027-06-01", 3000)
	w.pocket(w.planID, "2027-07-01", 3000)
	var juneDeposit int64
	if err := w.api.DB.QueryRow(`SELECT id FROM ledger_entries WHERE kind = 'deposit' AND effective_date = '2027-06-01'`).Scan(&juneDeposit); err != nil {
		t.Fatal(err)
	}
	w.today("2027-07-05")
	dad := service.Principal{UserID: w.dadID, Role: service.RoleParent}
	if _, err := w.api.Ledger.Reverse(t.Context(), dad, service.ReverseInput{EntryID: juneDeposit}); err != nil {
		t.Fatal(err)
	}
	w.runOn("2027-08-01")
	rows := w.kidMonths()
	if len(rows) != 2 || rows[0] != (monthRow{"2027-06-01", 3000}) || rows[1] != (monthRow{"2027-07-01", 0}) {
		t.Fatalf("kid_months = %+v, want June kept at 3000 and July lowered to 0 by the reversal dated in July", rows)
	}
}

func TestEngine_InactiveKid_ClosesMonthsWithoutAwardsAndResetsRuns(t *testing.T) {
	w := newEngineWorld(t)
	rule := w.addRule(3000, 3, 1000, true)
	w.pocketMonths("2027-06-01", 3000, 3000, 3000, 3000)
	w.runOn("2027-08-01")
	wantProgress(t, w, rule, 2, 0)

	w.exec(`UPDATE users SET active = false WHERE id = $1`, w.kidID)
	w.runOn("2027-09-01") // August would complete the streak for an active kid
	wantAwards(t, w.streakAwards())
	wantProgress(t, w, rule, 0, 0)
	if got := len(w.kidMonths()); got != 3 {
		t.Fatalf("kid_months rows = %d, want the months to keep closing (3)", got)
	}

	w.exec(`UPDATE users SET active = true WHERE id = $1`, w.kidID)
	w.runOn("2027-10-01") // September counts as the first month of a fresh run
	wantAwards(t, w.streakAwards())
	wantProgress(t, w, rule, 1, 0)
	wantBonuses(t, w.bonuses())
}

func TestEngine_MonthBeforeCountsFromIsSkipped(t *testing.T) {
	w := newEngineWorld(t)
	rule := w.addRule(3000, 3, 1000, false)
	w.exec(`UPDATE streak_rules SET counts_from = '2027-07-01' WHERE id = $1`, rule)
	w.pocketMonths("2027-06-01", 3000, 3000, 3000, 3000)
	w.runOn("2027-10-01")
	wantAwards(t, w.streakAwards(), awardRow{rule, "2027-09-01", "paid", 1000, ""})
}

func TestEngine_DeletedRuleIsIgnored(t *testing.T) {
	w := newEngineWorld(t)
	rule := w.addRule(3000, 3, 1000, false)
	w.exec(`UPDATE streak_rules SET deleted_at = now() WHERE id = $1`, rule)
	w.pocketMonths("2027-06-01", 3000, 3000, 3000)
	w.runOn("2027-09-01")
	wantAwards(t, w.streakAwards())
	if run, completions := w.progress(rule); run != 0 || completions != 0 {
		t.Fatalf("a deleted rule has progress {%d,%d}", run, completions)
	}
}

func TestEngine_DryRunMoneyOperationLeavesNoRewardRows(t *testing.T) {
	w := newEngineWorld(t)
	rule := w.addRule(3000, 3, 1000, false)
	w.pocketMonths("2027-06-01", 3000, 3000, 3000)
	w.runOn("2027-08-01")
	before := tableCounts(t, w)
	w.today("2027-09-05") // the dry run settles August, which would complete the streak
	dad := service.Principal{UserID: w.dadID, Role: service.RoleParent}
	if _, err := w.api.Ledger.Deposit(t.Context(), dad, service.DepositInput{PlanID: w.planID, Amount: 100, Source: service.SourceExternal, DryRun: true}); err != nil {
		t.Fatal(err)
	}
	if after := tableCounts(t, w); after != before {
		t.Fatalf("a dry run changed rows: before %s after %s", before, after)
	}
	wantProgress(t, w, rule, 2, 0)
}

func TestEngine_MonthClosesAtLocalMidnight(t *testing.T) {
	w := newEngineWorld(t)
	w.addRule(3000, 3, 1000, false)
	w.pocketMonths("2027-06-01", 3000, 3000, 3000)
	w.api.Clock.Set(time.Date(2027, 8, 31, 23, 59, 0, 0, w.loc))
	w.run()
	if got := len(w.kidMonths()); got != 2 {
		t.Fatalf("kid_months a minute before local midnight = %d, want 2", got)
	}
	w.api.Clock.Set(time.Date(2027, 9, 1, 0, 0, 0, 0, w.loc))
	w.run()
	if got := len(w.kidMonths()); got != 3 {
		t.Fatalf("kid_months at local midnight = %d, want 3", got)
	}
}

// newRolloverWorld is a kid with a matured plan (the rollover source) and an active one (the target),
// both holding money from June.
func newRolloverWorld(t *testing.T) (*engineWorld, int64, service.Principal) {
	t.Helper()
	w := newEngineWorld(t)
	second := w.addPlan()
	w.exec(`UPDATE plans SET accepts_rollover = true`)
	w.deposit(w.planID, "2027-06-01", 10000)
	w.deposit(second, "2027-06-01", 10000)
	w.exec(`UPDATE plans SET status = 'matured' WHERE id = $1`, w.planID)
	return w, second, service.Principal{UserID: w.dadID, Role: service.RoleParent}
}

// raceOperations starts every function at once and returns their errors.
func raceOperations(fns ...func() error) []error {
	errs := make([]error, len(fns))
	var wg sync.WaitGroup
	start := make(chan struct{})
	for i, fn := range fns {
		wg.Add(1)
		go func() {
			defer wg.Done()
			<-start
			errs[i] = fn()
		}()
	}
	close(start)
	wg.Wait()
	return errs
}

func (w *engineWorld) runJobForRace() error {
	summary, err := w.job.Run(context.Background())
	if err == nil && len(summary.Errors) != 0 {
		err = fmt.Errorf("summary errors: %v", summary.Errors)
	}
	return err
}

func TestEngine_RolloverRacingAMonthCloseDoesNotDeadlock(t *testing.T) {
	w, second, dad := newRolloverWorld(t)
	w.today("2027-07-01")
	errs := raceOperations(w.runJobForRace, func() error {
		_, err := w.api.Ledger.RollOver(context.Background(), dad, service.RollOverInput{PlanID: w.planID, TargetPlanID: second, Amount: 1000, ChargeTax: true})
		return err
	})
	for i, err := range errs {
		if err != nil {
			t.Fatalf("operation %d: %v", i, err)
		}
	}
}

func TestEngine_GroupReversalRacingAMonthCloseDoesNotDeadlock(t *testing.T) {
	w, second, dad := newRolloverWorld(t)
	w.today("2027-06-20")
	if _, err := w.api.Ledger.RollOver(t.Context(), dad, service.RollOverInput{PlanID: w.planID, TargetPlanID: second, Amount: 1000, ChargeTax: true}); err != nil {
		t.Fatal(err)
	}
	var withdrawal int64
	if err := w.api.DB.QueryRow(`SELECT id FROM ledger_entries WHERE kind = 'payout'`).Scan(&withdrawal); err != nil {
		t.Fatal(err)
	}
	w.today("2027-07-01")
	errs := raceOperations(w.runJobForRace, func() error {
		_, err := w.api.Ledger.Reverse(context.Background(), dad, service.ReverseInput{EntryID: withdrawal})
		return err
	})
	for i, err := range errs {
		if err != nil {
			t.Fatalf("operation %d: %v", i, err)
		}
	}
}
