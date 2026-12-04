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

// Project forecasts the balance from `from` (today) to maturity.
//
// Point rule: the first point is `from` with the current balance; then one point on the first
// day of every month after `from` that is before MaturesOn; then one point on MaturesOn. That is
// the number of month starts in (from, MaturesOn) plus two. When `from` is on or after
// MaturesOn the plan has nothing left to earn and the result is the single point at `from`.
//
// The first projected month is the month containing `from`, computed with its real daily
// balances: monthOpening is the balance before that month began and monthMovements are the
// entries dated from the month's first day up to `from`. Interest already earned earlier in
// the month therefore counts, and days before the plan opened earn nothing (balance 0).
// Each month's interest comes from interest.ForMonth and is added on the next month start (or
// at maturity for the last, partial month). On every month start after `from` and before
// maturity a deposit of monthlyDeposit is added, limited by monthlyCap and by totalCapRemaining
// (nil means no cap); it earns from that day. No deposit is assumed on the rest of the current month.
func Project(from calendar.Date, balance money.Agorot, t interest.Terms, monthOpening money.Agorot,
	monthMovements []interest.Movement, monthlyDeposit money.Agorot,
	monthlyCap, totalCapRemaining *money.Agorot) []Point {
	return Run(from, balance, t, monthOpening, monthMovements, monthlyDeposit, monthlyCap, totalCapRemaining).Points
}

// Run is Project plus the totals callers need for after-tax figures. Deposits start on the
// first day of the month after `from`.
func Run(from calendar.Date, balance money.Agorot, t interest.Terms, monthOpening money.Agorot,
	monthMovements []interest.Movement, monthlyDeposit money.Agorot,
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
			credited = interest.ForMonth(month, monthOpening, monthMovements, t)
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
