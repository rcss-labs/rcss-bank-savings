package service

import (
	"errors"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
)

// Business-rule refusals; the HTTP layer maps each to a 409 with its own code.
var (
	ErrPlanNotActive     = errors.New("plan is not active")
	ErrSourceNotAccepted = errors.New("this plan does not accept that deposit source")
	ErrCapExceeded       = errors.New("deposit would exceed the plan's cap")
	ErrDateOutOfWindow   = errors.New("effective date is outside the allowed window")
	ErrNegativeBalance   = errors.New("entry would make the balance negative")
)

const (
	KindDeposit    = "deposit"
	KindInterest   = "interest"
	KindBonus      = "bonus"
	KindWithdrawal = "withdrawal"
	KindPayout     = "payout"
	KindReversal   = "reversal"

	SourcePocketMoney = "pocket_money"
	SourceExternal    = "external"
	SourceRollover    = "rollover"
)

// isLive reports whether an entry still counts: not a reversal and not reversed.
func isLive(e Entry) bool { return e.Kind != KindReversal && !e.Reversed }

// CheckNoNegativeDay returns ErrNegativeBalance when adding the candidates to
// entries would leave a negative closing balance on any day from the earliest
// candidate's effective date onward. Balances only change on dates that carry
// an entry, so those are the only days that need checking.
func CheckNoNegativeDay(entries []Entry, candidate ...Entry) error {
	if len(candidate) == 0 {
		return nil
	}
	all := make([]Entry, 0, len(entries)+len(candidate))
	all = append(all, entries...)
	all = append(all, candidate...)
	earliest := candidate[0].EffectiveDate
	for _, c := range candidate {
		if c.EffectiveDate.Before(earliest) {
			earliest = c.EffectiveDate
		}
	}
	closing := map[calendar.Date]money.Agorot{}
	for _, e := range all {
		closing[e.EffectiveDate] += e.AmountAgorot
	}
	var running money.Agorot
	for _, day := range sortedDates(closing) {
		running += closing[day]
		if !day.Before(earliest) && running < 0 {
			return ErrNegativeBalance
		}
	}
	return nil
}

func sortedDates(byDay map[calendar.Date]money.Agorot) []calendar.Date {
	days := make([]calendar.Date, 0, len(byDay))
	for day := range byDay {
		days = append(days, day)
	}
	for i := 1; i < len(days); i++ {
		for j := i; j > 0 && days[j].Before(days[j-1]); j-- {
			days[j], days[j-1] = days[j-1], days[j]
		}
	}
	return days
}

// capRemaining returns cap minus used, or nil when there is no cap.
func capRemaining(limit *money.Agorot, used money.Agorot) *money.Agorot {
	if limit == nil {
		return nil
	}
	left := *limit - used
	return &left
}

// liveDepositsInMonth sums the live deposits whose effective date falls in the calendar month containing day.
func liveDepositsInMonth(entries []Entry, day calendar.Date) money.Agorot {
	var total money.Agorot
	for _, e := range entries {
		if isLive(e) && e.Kind == KindDeposit && calendar.MonthStart(e.EffectiveDate) == calendar.MonthStart(day) {
			total += e.AmountAgorot
		}
	}
	return total
}
