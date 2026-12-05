package rewards

import (
	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
)

// Request is a deposit request as the rules see it. Deposited is true only for
// a request in status deposited whose deposit is not reversed; DepositedOn is
// that deposit's effective date.
type Request struct {
	CreatedOn   calendar.Date
	Deposited   bool
	DepositedOn calendar.Date
}

// RequestsDeposited counts the requests that ended in a live deposit.
func RequestsDeposited(requests []Request) int {
	count := 0
	for _, request := range requests {
		if request.Deposited {
			count++
		}
	}
	return count
}

// OnTimeMonths counts the distinct creation months that hold a deposited
// request created on or before the given day of the month. When the deposit
// happened does not matter.
func OnTimeMonths(requests []Request, day int) int {
	months := map[calendar.Date]bool{}
	for _, request := range requests {
		if request.Deposited && request.CreatedOn.Day <= day {
			months[calendar.MonthStart(request.CreatedOn)] = true
		}
	}
	return len(months)
}

// FullMonths returns the first day of every calendar month lying wholly inside
// the period, oldest first. It agrees with fullMonths in the web client.
func FullMonths(startsOn, endsOn calendar.Date) []calendar.Date {
	first := calendar.MonthStart(startsOn)
	if startsOn.Day > 1 {
		first = calendar.NextMonthStart(startsOn)
	}
	var months []calendar.Date
	for month := first; !lastDayOf(month).After(endsOn); month = calendar.NextMonthStart(month) {
		months = append(months, month)
	}
	return months
}

func lastDayOf(monthStart calendar.Date) calendar.Date {
	return calendar.Date{Year: monthStart.Year, Month: monthStart.Month, Day: calendar.DaysInMonth(monthStart)}
}

// monthSatisfied: a request created in the month on or before the day, deposited,
// with the deposit dated in the same month.
func monthSatisfied(requests []Request, monthStart calendar.Date, day int) bool {
	for _, request := range requests {
		if request.Deposited &&
			calendar.MonthStart(request.CreatedOn).Equal(monthStart) &&
			request.CreatedOn.Day <= day &&
			calendar.MonthStart(request.DepositedOn).Equal(monthStart) {
			return true
		}
	}
	return false
}

// EvaluateRequestChallenge decides a requests_every_month challenge. A month is
// decided when it closes: the challenge fails as soon as an ended full month is
// unsatisfied, and completes once the last full month has ended with all
// satisfied. Current and Target are counts of full months.
func EvaluateRequestChallenge(c Challenge, requests []Request, today calendar.Date) ChallengeStatus {
	status := ChallengeStatus{Outcome: OutcomeOpen}
	if !today.After(c.EndsOn) {
		status.DaysLeft = daysBetween(today, c.EndsOn) + 1
	}
	months := FullMonths(c.StartsOn, c.EndsOn)
	status.Target = money.Agorot(len(months))
	if len(months) == 0 {
		return status
	}
	satisfied, failed := 0, false
	for _, month := range months {
		ok := monthSatisfied(requests, month, c.DayOfMonth)
		if ok {
			satisfied++
		} else if today.After(lastDayOf(month)) {
			failed = true
		}
	}
	status.Current = money.Agorot(satisfied)
	switch {
	case failed:
		status.Outcome = OutcomeFailed
	case today.After(lastDayOf(months[len(months)-1])) && satisfied == len(months):
		status.Outcome = OutcomeCompleted
	}
	return status
}
