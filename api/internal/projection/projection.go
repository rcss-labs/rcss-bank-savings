// Package projection forecasts a plan's balance month by month.
package projection

import (
	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/interest"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
)

// Point is the projected balance on a date.
type Point struct {
	Date    calendar.Date `json:"date"`
	Balance money.Agorot  `json:"balance"`
}

// Result is a projection plus the deposits it assumed.
type Result struct {
	Points         []Point
	DepositsAdded  money.Agorot
	FinalBalance   money.Agorot
	InterestEarned money.Agorot
}

// Project forecasts the balance from `from` to maturity.
//
// Point rule: the first point is `from` with the current balance; then one point on the first
// day of every month after `from` that is before MaturesOn; then one point on MaturesOn. That is
// the number of month starts in (from, MaturesOn) plus two. When `from` is on or after
// MaturesOn the plan has nothing left to earn and the result is the single point at `from`.
//
// Each month's interest comes from interest.ForMonth. The balance applies from `from`, so days
// of the first month before `from` earn nothing. Interest is added on the next month start (or
// at maturity for the last, partial month). On every month start before maturity a deposit of
// monthlyDeposit is added, limited by monthlyCap and by totalCapRemaining (nil means no cap);
// the deposit earns from that day.
func Project(from calendar.Date, balance money.Agorot, t interest.Terms, monthlyDeposit money.Agorot,
	monthlyCap, totalCapRemaining *money.Agorot) []Point {
	return Run(from, balance, t, monthlyDeposit, monthlyCap, totalCapRemaining).Points
}

// Run is Project plus the totals callers need for after-tax figures.
func Run(from calendar.Date, balance money.Agorot, t interest.Terms, monthlyDeposit money.Agorot,
	monthlyCap, totalCapRemaining *money.Agorot) Result {
	result := Result{Points: []Point{{Date: from, Balance: balance}}, FinalBalance: balance}
	if !from.Before(t.MaturesOn) {
		return result
	}

	remaining := totalCapRemaining
	if remaining != nil {
		copied := *remaining
		remaining = &copied
	}
	current := balance
	month := calendar.MonthStart(from)
	for month.Before(t.MaturesOn) {
		var credited money.Agorot
		if month == calendar.MonthStart(from) {
			credited = interest.ForMonth(month, 0, []interest.Movement{{Date: from, Amount: balance}}, t)
		} else {
			credited = interest.ForMonth(month, current, nil, t)
		}
		current += credited
		result.InterestEarned += credited

		next := calendar.NextMonthStart(month)
		if next.Before(t.MaturesOn) {
			deposit := depositFor(monthlyDeposit, monthlyCap, remaining)
			current += deposit
			result.DepositsAdded += deposit
			if remaining != nil {
				*remaining -= deposit
			}
			result.Points = append(result.Points, Point{Date: next, Balance: current})
		}
		month = next
	}
	result.Points = append(result.Points, Point{Date: t.MaturesOn, Balance: current})
	result.FinalBalance = current
	return result
}

func depositFor(monthlyDeposit money.Agorot, monthlyCap, totalRemaining *money.Agorot) money.Agorot {
	deposit := monthlyDeposit
	if monthlyCap != nil && *monthlyCap < deposit {
		deposit = *monthlyCap
	}
	if totalRemaining != nil && *totalRemaining < deposit {
		deposit = *totalRemaining
	}
	return max(deposit, 0)
}
