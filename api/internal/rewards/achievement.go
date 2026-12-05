package rewards

import (
	"sort"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
)

const (
	kindInterest  = "interest"
	statusMatured = "matured"
	statusClosed  = "closed"
)

const (
	KindInterestTotal       = "interest_total"
	KindBalanceMultiple     = "balance_multiple"
	KindPlansHeldToEnd      = "plans_held_to_end"
	KindGoalsReached        = "goals_reached"
	KindStreakCompleted     = "streak_completed"
	KindChallengesCompleted = "challenges_completed"
	KindParentAwarded       = "parent_awarded"
	KindRequestsDeposited   = "requests_deposited"
	KindRequestsOnTime      = "requests_on_time"
)

type Achievement struct {
	Kind            string
	Threshold       money.Agorot
	MultiplePercent int
	Count           int
	DayOfMonth      int
}

// Counts are the award totals the caller reads from the award table.
type Counts struct {
	StreakCompletions, ChallengesCompleted int
	Requests                               []Request
}

// AchievementEarned reports whether the kid's plans and award counts meet the
// condition. parent_awarded is only ever given by a parent, never by code.
func AchievementEarned(a Achievement, plans []Plan, counts Counts, today calendar.Date) bool {
	if a.Kind == KindParentAwarded {
		return false
	}
	current, target := AchievementProgress(a, plans, counts, today)
	return current >= target
}

// AchievementProgress returns how far the kid is towards the condition and
// the target, in the unit of the kind: agorot for interest_total, percent of
// deposits (best plan) for balance_multiple, otherwise a count. For
// parent_awarded and unknown kinds it returns (0, 1): never reached.
func AchievementProgress(a Achievement, plans []Plan, counts Counts, _ calendar.Date) (current, target int64) {
	switch a.Kind {
	case KindInterestTotal:
		return int64(interestEarned(plans)), int64(a.Threshold)
	case KindBalanceMultiple:
		return bestBalancePercent(plans), int64(a.MultiplePercent)
	case KindPlansHeldToEnd:
		return int64(plansHeldToEnd(plans)), int64(a.Count)
	case KindGoalsReached:
		return int64(goalsReached(plans)), int64(a.Count)
	case KindStreakCompleted:
		return int64(counts.StreakCompletions), int64(a.Count)
	case KindChallengesCompleted:
		return int64(counts.ChallengesCompleted), int64(a.Count)
	case KindRequestsDeposited:
		return int64(RequestsDeposited(counts.Requests)), int64(a.Count)
	case KindRequestsOnTime:
		return int64(OnTimeMonths(counts.Requests, a.DayOfMonth)), int64(a.Count)
	}
	return 0, 1
}

func interestEarned(plans []Plan) money.Agorot {
	var total money.Agorot
	for _, plan := range plans {
		for _, entry := range plan.Entries {
			if entry.Live && entry.Kind == kindInterest {
				total += entry.Amount
			}
		}
	}
	return total
}

// balanceOf sums every entry, reversals included, as the ledger does.
func balanceOf(plan Plan) money.Agorot {
	var balance money.Agorot
	for _, entry := range plan.Entries {
		balance += entry.Amount
	}
	return balance
}

func liveDeposits(plan Plan) money.Agorot {
	var total money.Agorot
	for _, entry := range plan.Entries {
		if entry.Live && entry.Kind == kindDeposit {
			total += entry.Amount
		}
	}
	return total
}

// bestBalancePercent is the highest balance as a rounded-down percent of live
// deposits over plans that have deposits.
func bestBalancePercent(plans []Plan) int64 {
	var best int64
	for _, plan := range plans {
		if deposits := liveDeposits(plan); deposits > 0 {
			if percent := int64(balanceOf(plan)) * 100 / int64(deposits); percent > best {
				best = percent
			}
		}
	}
	return best
}

func plansHeldToEnd(plans []Plan) int {
	held := 0
	for _, plan := range plans {
		if plan.Status != statusMatured && plan.Status != statusClosed {
			continue
		}
		withdrawn := false
		for _, entry := range plan.Entries {
			if entry.Live && entry.Kind == kindWithdrawal {
				withdrawn = true
				break
			}
		}
		if !withdrawn {
			held++
		}
	}
	return held
}

// goalsReached counts goal plans whose closing balance on some day reached the goal.
func goalsReached(plans []Plan) int {
	reached := 0
	for _, plan := range plans {
		if !plan.IsGoal || plan.GoalAmount == nil {
			continue
		}
		entries := append([]Entry(nil), plan.Entries...)
		sort.SliceStable(entries, func(i, j int) bool { return entries[i].Date.Before(entries[j].Date) })
		var balance money.Agorot
		for i, entry := range entries {
			balance += entry.Amount
			endOfDay := i == len(entries)-1 || entries[i+1].Date.After(entry.Date)
			if endOfDay && balance >= *plan.GoalAmount {
				reached++
				break
			}
		}
	}
	return reached
}
