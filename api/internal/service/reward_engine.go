package service

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/clock"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/rewards"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
)

// RewardEngine evaluates streaks, challenges and achievements after money moves.
type RewardEngine struct {
	store    *store.Store
	clock    clock.Clock
	loc      *time.Location
	settings *RewardSettings
	awards   *Awards
}

func NewRewardEngine(s *store.Store, clk clock.Clock, loc *time.Location, settings *RewardSettings, awards *Awards) *RewardEngine {
	return &RewardEngine{store: s, clock: clk, loc: loc, settings: settings, awards: awards}
}

// kidView is what one evaluation knows about a kid.
type kidView struct {
	Kid      store.User
	Settings EffectiveRewards
	Plans    []rewards.Plan
	Today    calendar.Date
	// Requests are the kid's deposit requests as the rules see them; filled only while the requests
	// feature is on for the kid. requestFacts are the same requests with every status, for the recap.
	Requests     []rewards.Request
	requestFacts []store.RequestFact

	// openMonth is, per plan, the first month whose interest is not credited yet. Only active
	// plans matter for closing months.
	openMonth map[int64]calendar.Date
	// activePlans are the ids of the plans whose status is active.
	activePlans []int64
}

// recapMonthFor is the recap an award earned in this evaluation lands in. While months close it is the
// last month that has ended by today, not the one closing now: months that close in a catch-up (one by one,
// from the interest job, or several at once) put what they earn in the recap of the newest month, so it is
// not tucked away in the oldest. Outside a close it is the current month.
func (v kidView) recapMonthFor(closing *calendar.Date) calendar.Date {
	if closing == nil {
		return calendar.MonthStart(v.Today)
	}
	lastEnded := calendar.AddMonthsClamped(calendar.MonthStart(v.Today), -1)
	if lastEnded.Before(*closing) {
		return *closing
	}
	return lastEnded
}

// maxEvaluationPasses bounds the evaluate-and-pay loop of EvaluateKid. Each extra pass needs a bonus
// that was paid in the pass before it, so the loop ends on its own; the bound is a safety net.
const maxEvaluationPasses = 5

// EvaluateKid runs the engine for one kid in its own transaction and then pays what is due. A bonus it
// pays can itself reach a goal or a balance multiple, so it evaluates again after paying until nothing is
// paid. Paying goes through PayDue, which never calls an after-change hook, so this does not recurse.
func (e *RewardEngine) EvaluateKid(ctx context.Context, kidID int64) error {
	for pass := 0; pass < maxEvaluationPasses; pass++ {
		err := e.store.InTx(ctx, func(tx *store.Store) error { return e.evaluate(ctx, tx.DB(), kidID) })
		if err != nil {
			return err
		}
		paid, err := e.awards.PayDue(ctx, &kidID)
		if err != nil || paid == 0 {
			return err
		}
	}
	return nil
}

// AfterMonthClosed is the InterestJob hook. It runs inside every month-close transaction, which
// includes money-operation transactions (dry runs too, rolled back): it must use only tx, never
// pay from inside it, and an error fails the money operation that triggered the close.
func (e *RewardEngine) AfterMonthClosed(ctx context.Context, tx *sql.Tx, plan Plan, month calendar.Date) error {
	return e.evaluate(ctx, tx, plan.KidID)
}

// AfterRun is the InterestJob hook that runs once after all plans of a run: it settles every kid's
// closed months in a transaction of their own, then pays what is due.
func (e *RewardEngine) AfterRun(ctx context.Context, summary RunSummary) error {
	kidIDs, err := store.KidIDsWithPlans(ctx, e.store.DB())
	if err != nil {
		return fmt.Errorf("list kids: %w", err)
	}
	var errs []error
	for _, kidID := range kidIDs {
		if err := ctx.Err(); err != nil {
			errs = append(errs, err)
			break
		}
		err := e.store.InTx(ctx, func(tx *store.Store) error { return e.evaluate(ctx, tx.DB(), kidID) })
		if err != nil {
			errs = append(errs, fmt.Errorf("kid %d: %w", kidID, err))
		}
	}
	paid, err := e.awards.PayDue(ctx, nil)
	if err != nil {
		errs = append(errs, fmt.Errorf("pay awards: %w", err))
	}
	if paid > 0 {
		// A bonus just paid may have reached a goal or a balance multiple: look again at every kid (EvaluateKid pays too).
		for _, kidID := range kidIDs {
			if err := ctx.Err(); err != nil {
				errs = append(errs, err)
				break
			}
			if err := e.EvaluateKid(ctx, kidID); err != nil {
				errs = append(errs, fmt.Errorf("kid %d: %w", kidID, err))
			}
		}
	}
	return errors.Join(errs...)
}

// AfterLedgerChange is the Ledger hook that runs after a money operation has committed.
func (e *RewardEngine) AfterLedgerChange(ctx context.Context, kidID int64) {
	// The money has already committed, so evaluation must not die with the client's request.
	if err := e.EvaluateKid(context.WithoutCancel(ctx), kidID); err != nil {
		log.Printf("reward engine: evaluate kid %d: %v", kidID, err)
	}
}

// loadKid reads the kid, their effective settings and their plans with ledgers, as seen through q.
func (e *RewardEngine) loadKid(ctx context.Context, q Querier, kidID int64) (kidView, error) {
	kid, err := store.UserByIDQ(ctx, q, kidID)
	if err != nil {
		return kidView{}, err
	}
	settings, err := e.settings.Effective(ctx, q, kidID)
	if err != nil {
		return kidView{}, err
	}
	plans, err := store.KidPlans(ctx, q, kidID)
	if err != nil {
		return kidView{}, err
	}
	view := kidView{Kid: kid, Settings: settings, Today: calendar.Today(e.clock, e.loc), openMonth: map[int64]calendar.Date{}}
	for _, plan := range plans {
		entries, err := store.Ledger{}.Entries(ctx, q, plan.ID)
		if err != nil {
			return kidView{}, err
		}
		view.Plans = append(view.Plans, toRewardPlan(plan, entries))
		view.openMonth[plan.ID] = stateOf(plan, entries).OpenMonthStart
		if plan.Status == statusActive {
			view.activePlans = append(view.activePlans, plan.ID)
		}
	}
	if settings.Features.Requests {
		if view.requestFacts, err = store.RequestFacts(ctx, q, kidID, e.loc.String()); err != nil {
			return kidView{}, err
		}
		view.Requests = toRewardRequests(view.requestFacts)
	}
	return view, nil
}

// hasLiveDeposit is true for a deposited request whose deposit has not been reversed.
func hasLiveDeposit(fact store.RequestFact) bool {
	return fact.Status == "deposited" && !fact.Reversed && fact.DepositedOn != nil
}

// toRewardRequests converts stored request facts into the shape the pure reward rules read. A request
// counts as deposited only while its deposit is live: deposited status and no reversal.
func toRewardRequests(facts []store.RequestFact) []rewards.Request {
	out := make([]rewards.Request, 0, len(facts))
	for _, fact := range facts {
		request := rewards.Request{CreatedOn: fact.CreatedOn}
		if hasLiveDeposit(fact) {
			request.Deposited, request.DepositedOn = true, *fact.DepositedOn
		}
		out = append(out, request)
	}
	return out
}

// toRewardPlan converts a plan and its ledger into the shape the pure reward rules read.
func toRewardPlan(plan Plan, entries []Entry) rewards.Plan {
	byID := make(map[int64]Entry, len(entries))
	for _, entry := range entries {
		byID[entry.ID] = entry
	}
	converted := rewards.Plan{ID: plan.ID, Status: plan.Status, IsGoal: plan.IsGoal, GoalAmount: plan.GoalAmount,
		OpenedOn: plan.OpenedOn, MaturesOn: plan.MaturesOn}
	for _, entry := range entries {
		item := rewards.Entry{Kind: entry.Kind, Amount: entry.AmountAgorot, Date: entry.EffectiveDate, Live: isLive(entry)}
		if entry.Source != nil {
			item.Source = *entry.Source
		}
		if entry.ReversesEntryID != nil {
			if original, ok := byID[*entry.ReversesEntryID]; ok {
				item.ReversedKind = original.Kind
				if original.Source != nil {
					item.ReversedSource = *original.Source
				}
			}
		}
		converted.Entries = append(converted.Entries, item)
	}
	return converted
}

// closableMonths lists, oldest first and without gaps, the months after the kid's last kid_months
// row (from the earliest plan's opening month when there is none) that are over and that every
// active plan has already credited interest for. It stops at the first month that is not closable.
func (e *RewardEngine) closableMonths(ctx context.Context, q Querier, view kidView) ([]calendar.Date, error) {
	month := calendar.MonthStart(view.Plans[0].OpenedOn)
	for _, plan := range view.Plans {
		if opened := calendar.MonthStart(plan.OpenedOn); opened.Before(month) {
			month = opened
		}
	}
	last, found, err := store.LastKidMonth(ctx, q, view.Kid.ID)
	if err != nil {
		return nil, err
	}
	if found {
		month = calendar.NextMonthStart(last)
	}
	var months []calendar.Date
	for !calendar.NextMonthStart(month).After(view.Today) && !e.blockedByActivePlan(view, month) {
		months = append(months, month)
		month = calendar.NextMonthStart(month)
	}
	return months, nil
}

// blockedByActivePlan is true while an active plan has not credited the month's interest yet.
func (e *RewardEngine) blockedByActivePlan(view kidView, month calendar.Date) bool {
	for _, planID := range view.activePlans {
		if !view.openMonth[planID].After(month) {
			return true
		}
	}
	return false
}

// evaluate closes the kid's finished months (streaks, challenges, achievements, recap) and runs the
// evaluations that do not wait for a month. A deactivated kid still has months closed, but is treated
// like a kid with streaks off (D7): runs reset, nothing is awarded, challenges and achievements wait. It always runs inside the transaction behind q, and it
// never pays: a hook caller may be a transaction that is rolled back.
func (e *RewardEngine) evaluate(ctx context.Context, q Querier, kidID int64) error {
	if err := store.LockKid(ctx, q, kidID); err != nil {
		return err
	}
	view, err := e.loadKid(ctx, q, kidID)
	if err != nil {
		return err
	}
	if len(view.Plans) == 0 {
		return nil
	}
	months, err := e.closableMonths(ctx, q, view)
	if err != nil {
		return err
	}
	if len(months) > 0 {
		rules, err := store.ActiveStreakRulesForKid(ctx, q, kidID)
		if err != nil {
			return err
		}
		for _, month := range months {
			if err := e.closeMonth(ctx, q, view, rules, month); err != nil {
				return err
			}
		}
	}
	if !view.Kid.Active {
		return nil
	}
	if err := e.evaluateChallenges(ctx, q, view, nil); err != nil {
		return err
	}
	return e.evaluateAchievements(ctx, q, view, nil)
}

// closeMonth records one finished month and evaluates everything that hangs on it.
func (e *RewardEngine) closeMonth(ctx context.Context, q Querier, view kidView, rules []store.StreakRule, month calendar.Date) error {
	pocketMoney := rewards.PocketMoneyInMonth(view.Plans, month)
	recorded, err := store.InsertKidMonth(ctx, q, view.Kid.ID, month, pocketMoney, e.clock.Now())
	if err != nil || !recorded {
		return err
	}
	streaks, err := e.stepStreaks(ctx, q, view, rules, month, pocketMoney)
	if err != nil {
		return err
	}
	if view.Kid.Active {
		if err := e.evaluateChallenges(ctx, q, view, &month); err != nil {
			return err
		}
		if err := e.evaluateAchievements(ctx, q, view, &month); err != nil {
			return err
		}
	}
	return e.writeRecap(ctx, q, view, month, streaks)
}

// stepStreaks applies the closed month to every rule that covers the kid. With streaks off for the
// kid, or the kid deactivated, the runs are reset instead (D7). A finished run creates the award; paying it is left to the caller.
func (e *RewardEngine) stepStreaks(ctx context.Context, q Querier, view kidView, rules []store.StreakRule, month calendar.Date, total money.Agorot) ([]RecapStreak, error) {
	kidID := view.Kid.ID
	minSaving := money.Agorot(view.Kid.MinSavingAgorot)
	var recap []RecapStreak
	for _, rule := range rules {
		if !view.Settings.Features.Streaks || !view.Kid.Active {
			if err := store.ResetStreakProgress(ctx, q, rule.ID, &kidID); err != nil {
				return nil, err
			}
			continue
		}
		if month.Before(rule.CountsFrom) {
			continue
		}
		run, completions, err := store.StreakProgress(ctx, q, rule.ID, kidID)
		if err != nil {
			return nil, err
		}
		if !rule.Repeats && completions > 0 {
			continue // a one-time rule that has paid is finished for this kid
		}
		stepRule := rewards.StreakRule{Amount: rule.Amount, Months: rule.Months, Repeats: rule.Repeats}
		next, completed := rewards.StepStreak(stepRule, rewards.StreakState{Run: run, Completions: completions}, total, minSaving)
		if err := store.SaveStreakProgress(ctx, q, rule.ID, kidID, next.Run, next.Completions); err != nil {
			return nil, err
		}
		recap = append(recap, RecapStreak{
			RuleID: rule.ID, Name: rule.Name, Run: next.Run, Months: rule.Months,
			Qualified: completed || next.Run > 0, Completed: completed,
		})
		if !completed {
			continue
		}
		period := month
		_, _, err = e.awards.Create(ctx, q, NewAward{
			KidID: kidID, SourceKind: "streak", RuleID: rule.ID, Title: rule.Name, PeriodMonth: &period,
			RecapMonth: month, EarnedOn: view.Today, Bonus: rule.Bonus,
			PlacementFrom: calendar.AddMonthsClamped(month, -(rule.Months - 1)),
			PlacementTo:   calendar.NextMonthStart(month).AddDays(-1),
		})
		if err != nil {
			return nil, err
		}
	}
	return recap, nil
}
