// Package insight holds the pure maths behind the kid-facing forecasts, what-if simulations
// and earnings breakdowns. Everything is built on projection.Run so figures match the plan's own forecast.
package insight

import (
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/interest"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/projection"
)

// Base is the plan state a projection starts from: what projection.Run needs, plus profit and tax.
type Base struct {
	Today             calendar.Date
	Balance, Profit   money.Agorot
	Terms             interest.Terms
	MonthOpening      money.Agorot
	MonthMovements    []interest.Movement
	MonthlyCap        *money.Agorot
	TotalCapRemaining *money.Agorot
	TaxRateBP         int
}

// Forecast is the goal estimate. Dates are estimates (interpolated within a month).
type Forecast struct {
	GoalAmount            money.Agorot
	AverageMonthlyDeposit money.Agorot
	AlreadyReached        bool
	ReachDate             *calendar.Date
	Extra                 money.Agorot
	ReachDateWithExtra    *calendar.Date
	DaysSooner            int
	ReachableBeforeEnd    bool
	MonthlyNeeded         *money.Agorot
}

// AverageMonthlyDeposit is the half-up mean of the monthly deposit totals; no months gives 0.
func AverageMonthlyDeposit(monthTotals []money.Agorot) money.Agorot {
	if len(monthTotals) == 0 {
		return 0
	}
	var sum money.Agorot
	for _, total := range monthTotals {
		sum += total
	}
	return money.MulDivRound(sum, 1, int64(len(monthTotals)))
}

// ReachDate is the first date the projected balance is at or above goal. Between two monthly
// points it interpolates linearly and rounds up to a whole day.
func ReachDate(points []projection.Point, goal money.Agorot) (calendar.Date, bool) {
	for i, point := range points {
		if point.Balance < goal {
			continue
		}
		if i == 0 || points[i-1].Balance >= goal {
			return point.Date, true
		}
		previous := points[i-1]
		span := int64(daysBetween(previous.Date, point.Date))
		gap := int64(point.Balance - previous.Balance)
		needed := int64(goal - previous.Balance)
		days := (span*needed + gap - 1) / gap // ceiling
		return previous.Date.AddDays(int(days)), true
	}
	return calendar.Date{}, false
}

// GoalForecast estimates when goal is reached at `average` per month and at `average + extra`.
func GoalForecast(b Base, goal, average, extra money.Agorot) Forecast {
	forecast := Forecast{GoalAmount: goal, AverageMonthlyDeposit: average, Extra: extra}
	if b.Balance >= goal {
		forecast.AlreadyReached = true
		return forecast
	}

	base := run(b, average)
	if date, ok := ReachDate(base.Points, goal); ok {
		forecast.ReachDate = &date
		forecast.ReachableBeforeEnd = true
	}
	if date, ok := ReachDate(run(b, average+extra).Points, goal); ok {
		forecast.ReachDateWithExtra = &date
	}
	if forecast.ReachDate != nil && forecast.ReachDateWithExtra != nil {
		forecast.DaysSooner = daysBetween(*forecast.ReachDateWithExtra, *forecast.ReachDate)
	}
	if !forecast.ReachableBeforeEnd {
		forecast.MonthlyNeeded = monthlyNeeded(b, goal)
	}
	return forecast
}

// monthlyNeeded binary-searches the smallest monthly deposit whose run ends at or above goal.
// The final balance only grows with the deposit, so the search is sound. nil when even the
// largest deposit the caps allow falls short.
func monthlyNeeded(b Base, goal money.Agorot) *money.Agorot {
	highest := goal // depositing the whole goal every month surely suffices when any deposit month exists
	if b.MonthlyCap != nil {
		highest = min(highest, *b.MonthlyCap)
	}
	if b.TotalCapRemaining != nil {
		highest = min(highest, *b.TotalCapRemaining)
	}
	if highest <= 0 || run(b, highest).FinalBalance < goal {
		return nil
	}
	low, high := money.Agorot(0), highest
	for low < high {
		middle := low + (high-low)/2
		if run(b, middle).FinalBalance >= goal {
			high = middle
		} else {
			low = middle + 1
		}
	}
	return &low
}

func run(b Base, monthlyDeposit money.Agorot) projection.Result {
	return projection.Run(b.Today, b.Balance, b.Terms, b.MonthOpening, b.MonthMovements,
		monthlyDeposit, b.MonthlyCap, b.TotalCapRemaining)
}

func daysBetween(from, to calendar.Date) int {
	start := time.Date(from.Year, from.Month, from.Day, 0, 0, 0, 0, time.UTC)
	end := time.Date(to.Year, to.Month, to.Day, 0, 0, 0, 0, time.UTC)
	return int(end.Sub(start).Hours() / 24)
}
