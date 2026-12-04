package rewards

import (
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
)

// Challenge kinds (the values stored in challenges.kind).
const (
	ChallengeDepositTotal   = "deposit_total"
	ChallengeNoWithdrawals  = "no_withdrawals"
	ChallengeGoalReached    = "goal_reached"
	ChallengeBalanceAtLeast = "balance_at_least"
	ChallengeParentDecides  = "parent_decides"
)

// Challenge is a time-boxed condition. PlanID 0 means all plans.
type Challenge struct {
	Kind             string
	StartsOn, EndsOn calendar.Date
	Amount           money.Agorot
	Source           string
	PlanID           int64
}

// Outcome is where a challenge stands.
type Outcome string

const (
	OutcomeOpen      Outcome = "open"
	OutcomeCompleted Outcome = "completed"
	OutcomeFailed    Outcome = "failed"
)

// ChallengeStatus is the evaluation of a challenge on a given day.
type ChallengeStatus struct {
	Outcome         Outcome
	Current, Target money.Agorot
	DaysLeft        int
}

const (
	kindWithdrawal = "withdrawal"
	statusActive   = "active"
	statusMatured  = "matured"
)

// BalanceOn is the plan's balance after every entry dated on or before day.
// Reversals carry the opposite sign of what they cancel, so summing all
// entries (reversed originals included) gives the live balance.
func BalanceOn(p Plan, day calendar.Date) money.Agorot {
	var balance money.Agorot
	for _, entry := range p.Entries {
		if !entry.Date.After(day) {
			balance += entry.Amount
		}
	}
	return balance
}

func minDate(a, b calendar.Date) calendar.Date {
	if b.Before(a) {
		return b
	}
	return a
}

func daysBetween(from, to calendar.Date) int {
	toUTC := func(d calendar.Date) time.Time {
		return time.Date(d.Year, d.Month, d.Day, 0, 0, 0, 0, time.UTC)
	}
	return int(toUTC(to).Sub(toUTC(from)) / (24 * time.Hour))
}

// EvaluateChallenge decides a challenge as soon as the outcome is certain.
// Before StartsOn everything is open; parent_decides is never decided here.
func EvaluateChallenge(c Challenge, plans []Plan, today calendar.Date) ChallengeStatus {
	status := ChallengeStatus{Outcome: OutcomeOpen}
	if !today.After(c.EndsOn) {
		status.DaysLeft = daysBetween(today, c.EndsOn) + 1
	}
	started := !today.Before(c.StartsOn)
	ended := today.After(c.EndsOn)
	upTo := minDate(c.EndsOn, today)

	switch c.Kind {
	case ChallengeDepositTotal:
		status.Target = c.Amount
		status.Current = DepositsNet(plans, c.StartsOn, upTo, c.Source, c.PlanID)
		status.Outcome = decideByReaching(started, ended, status.Current >= status.Target)
	case ChallengeGoalReached:
		for _, plan := range plans {
			if plan.ID != c.PlanID || plan.GoalAmount == nil {
				continue
			}
			status.Target = *plan.GoalAmount
			status.Current = BalanceOn(plan, upTo)
			status.Outcome = decideByReaching(started, ended, status.Current >= status.Target)
		}
	case ChallengeNoWithdrawals:
		if started && hasLiveWithdrawal(plans, c) {
			status.Outcome = OutcomeFailed
		} else if started && ended {
			status.Outcome = OutcomeCompleted
		}
	case ChallengeBalanceAtLeast:
		status.Target = c.Amount
		status.Current = heldBalance(plans, c.PlanID, today)
		if started && ended {
			if heldBalance(plans, c.PlanID, c.EndsOn) >= c.Amount {
				status.Outcome = OutcomeCompleted
			} else {
				status.Outcome = OutcomeFailed
			}
		}
	}
	return status
}

func decideByReaching(started, ended, reached bool) Outcome {
	switch {
	case !started:
		return OutcomeOpen
	case reached:
		return OutcomeCompleted
	case ended:
		return OutcomeFailed
	}
	return OutcomeOpen
}

func hasLiveWithdrawal(plans []Plan, c Challenge) bool {
	for _, plan := range plans {
		if c.PlanID != 0 && plan.ID != c.PlanID {
			continue
		}
		for _, entry := range plan.Entries {
			if entry.Kind == kindWithdrawal && entry.Live && inRange(entry.Date, c.StartsOn, c.EndsOn) {
				return true
			}
		}
	}
	return false
}

// heldBalance sums the named plan, or every active and matured plan.
func heldBalance(plans []Plan, planID int64, day calendar.Date) money.Agorot {
	var total money.Agorot
	for _, plan := range plans {
		if planID != 0 {
			if plan.ID == planID {
				total += BalanceOn(plan, day)
			}
		} else if plan.Status == statusActive || plan.Status == statusMatured {
			total += BalanceOn(plan, day)
		}
	}
	return total
}
