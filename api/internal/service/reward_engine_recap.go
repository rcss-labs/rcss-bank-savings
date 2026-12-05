package service

import (
	"context"
	"encoding/json"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/rewards"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
)

// RecapStreak is one streak rule's standing at the close of a month, as the recap shows it.
type RecapStreak struct {
	RuleID    int64  `json:"rule_id"`
	Name      string `json:"name"`
	Run       int    `json:"run"`
	Months    int    `json:"months"`
	Qualified bool   `json:"qualified"`
	Completed bool   `json:"completed"`
}

// writeRecap stores the month's recap for the kid, as a snapshot, inside the month-close transaction.
// It writes nothing for an inactive kid (R-P8), when the kid's recap switch is off, or when the kid held
// no active or matured plan during the month. It takes no plan lock and never pays.
func (e *RewardEngine) writeRecap(ctx context.Context, q Querier, view kidView, month calendar.Date, streaks []RecapStreak) error {
	if !view.Kid.Active || !view.Settings.Features.Recap {
		return nil
	}
	first, last := calendar.MonthStart(month), calendar.NextMonthStart(month).AddDays(-1)
	storedPlans, err := store.KidPlans(ctx, q, view.Kid.ID)
	if err != nil {
		return err
	}
	namesByID := make(map[int64]store.Plan, len(storedPlans))
	for _, plan := range storedPlans {
		namesByID[plan.ID] = plan
	}

	data := RecapData{
		PocketMoneyDeposited: rewards.DepositsNet(view.Plans, first, last, "pocket_money", 0),
		OtherDeposited:       rewards.DepositsNet(view.Plans, first, last, "external", 0),
		Streaks:              streaks,
	}
	for _, fact := range view.requestFacts { // empty with requests off
		if !calendar.MonthStart(fact.CreatedOn).Equal(first) {
			continue
		}
		data.RequestsMade++
		if hasLiveDeposit(fact) {
			data.RequestsDeposited++
		}
	}
	heldAPlan := false
	for _, plan := range view.Plans {
		stored := namesByID[plan.ID]
		if !heldPlanDuring(plan, stored.Status, first, last) {
			continue
		}
		heldAPlan = true
		var balance money.Agorot
		for _, entry := range plan.Entries {
			if !entry.Date.After(last) {
				balance += entry.Amount
			}
			if entry.Kind == "bonus" && entry.Live && !entry.Date.Before(first) && !entry.Date.After(last) {
				data.BonusesPaid += entry.Amount
			}
		}
		if plan.IsGoal && plan.GoalAmount != nil && stored.Status != statusClosed {
			goal := RecapGoal{PlanID: plan.ID, Name: stored.Name, GoalAmount: *plan.GoalAmount, Balance: balance,
				Reached: balance >= *plan.GoalAmount}
			if stored.GoalName != nil && *stored.GoalName != "" {
				goal.Name = *stored.GoalName
			}
			if !goal.Reached {
				goal.Remaining = *plan.GoalAmount - balance
			}
			data.Goals = append(data.Goals, goal)
		}
	}
	if !heldAPlan {
		return nil
	}
	if data.InterestEarned, err = store.InterestForMonth(ctx, q, view.Kid.ID, month); err != nil {
		return err
	}
	if data.ChallengesCompleted, err = recapItems(ctx, q, view.Kid.ID, month, "challenge"); err != nil {
		return err
	}
	if data.AchievementsEarned, err = recapItems(ctx, q, view.Kid.ID, month, "achievement"); err != nil {
		return err
	}
	data.fillEmptyLists()
	encoded, err := json.Marshal(data)
	if err != nil {
		return err
	}
	_, err = store.InsertRecap(ctx, q, view.Kid.ID, month, encoded, e.clock.Now())
	return err
}

// heldPlanDuring is true when the plan was open at some point in [first, last]: opened by the last day, and
// either still active or matured, or closed no earlier than the first day (the closing entry is dated then).
func heldPlanDuring(plan rewards.Plan, storedStatus string, first, last calendar.Date) bool {
	if plan.OpenedOn.After(last) {
		return false
	}
	if storedStatus != statusClosed {
		return true
	}
	for _, entry := range plan.Entries {
		if !entry.Date.Before(first) {
			return true
		}
	}
	return false
}

func recapItems(ctx context.Context, q Querier, kidID int64, month calendar.Date, sourceKind string) ([]RecapItem, error) {
	awards, err := store.RecapAwards(ctx, q, kidID, month, sourceKind)
	if err != nil {
		return nil, err
	}
	items := make([]RecapItem, 0, len(awards))
	for _, award := range awards {
		items = append(items, RecapItem{ID: award.ID, Name: award.Name, Icon: award.Icon, Bonus: award.Bonus})
	}
	return items, nil
}
