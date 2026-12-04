// Package interest computes a plan's monthly interest from its daily closing balances.
package interest

import (
	"math/big"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
)

// ratePartsPerTrillion is the scale of money.MonthlyRatePPT.
const ratePartsPerTrillion = 1_000_000_000_000

// Movement is a signed change to a plan's balance on a given date.
type Movement struct {
	Date   calendar.Date
	Amount money.Agorot
}

// Terms are the plan settings that decide which days earn and at what rate.
type Terms struct {
	BonusRateBP int
	BaseRateBP  int
	BonusUntil  calendar.Date
	MaturesOn   calendar.Date
}

// ForMonth returns the interest credited for the calendar month containing month. Each day
// earns its closing balance times the monthly rate, divided by the days in the month, so a
// balance held all month earns exactly the monthly rate. Only days before MaturesOn earn, and
// a day uses the bonus rate while it is before BonusUntil. Movements outside the month are
// ignored; the opening balance already includes them. The sum is rounded half-up once.
func ForMonth(month calendar.Date, openingBalance money.Agorot, movements []Movement, terms Terms) money.Agorot {
	monthStart := calendar.MonthStart(month)
	daysInMonth := calendar.DaysInMonth(monthStart)
	bonusMonthlyRate := big.NewInt(money.MonthlyRatePPT(terms.BonusRateBP))
	baseMonthlyRate := big.NewInt(money.MonthlyRatePPT(terms.BaseRateBP))

	weightedBalanceSum := new(big.Int)
	for dayOffset := range daysInMonth {
		day := monthStart.AddDays(dayOffset)
		if !day.Before(terms.MaturesOn) {
			continue
		}
		rate := baseMonthlyRate
		if day.Before(terms.BonusUntil) {
			rate = bonusMonthlyRate
		}
		closingBalance := closingBalanceOn(day, monthStart, openingBalance, movements)
		weightedBalanceSum.Add(weightedBalanceSum, new(big.Int).Mul(closingBalance, rate))
	}

	denominator := new(big.Int).Mul(big.NewInt(int64(daysInMonth)), big.NewInt(ratePartsPerTrillion))
	return money.Agorot(money.DivRoundHalfUp(weightedBalanceSum, denominator).Int64())
}

// closingBalanceOn returns the opening balance plus every movement from the start of the month
// through day. Movements dated before the month are excluded because the opening balance already
// includes them.
func closingBalanceOn(day calendar.Date, monthStart calendar.Date, openingBalance money.Agorot, movements []Movement) *big.Int {
	balance := big.NewInt(int64(openingBalance))
	for _, movement := range movements {
		if movement.Date.Before(monthStart) || movement.Date.After(day) {
			continue
		}
		balance.Add(balance, big.NewInt(int64(movement.Amount)))
	}
	return balance
}
