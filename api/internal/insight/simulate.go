package insight

import (
	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/projection"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/takeout"
)

// Simulation is a what-if run of the plan under its real rates, caps and tax.
type Simulation struct {
	Points                                                     []projection.Point
	MonthsUsed                                                 int
	DepositsAdded, InterestEarned, FinalBalance, FinalAfterTax money.Agorot
	LimitedByCap                                               bool
}

// Simulate runs the plan for min(months, whole months left to maturity) months, at least 1,
// depositing monthlyDeposit on every month start. The run ends at the horizon date, so the
// last partial month is credited as if the plan ended then.
func Simulate(b Base, monthlyDeposit money.Agorot, months int) Simulation {
	monthsLeft := wholeMonthsLeft(b.Today, b.Terms.MaturesOn)
	horizon := max(1, min(months, monthsLeft))

	// Only a horizon shorter than the plan ends the run early; otherwise run to the real maturity.
	cut := b
	if months < monthsLeft {
		cut.Terms.MaturesOn = calendar.AddMonthsClamped(b.Today, horizon)
	}
	result := run(cut, monthlyDeposit)

	depositMonths := max(0, len(result.Points)-2)
	simulation := Simulation{
		Points:         result.Points,
		MonthsUsed:     horizon,
		DepositsAdded:  result.DepositsAdded,
		InterestEarned: result.InterestEarned,
		FinalBalance:   result.FinalBalance,
		LimitedByCap:   result.DepositsAdded < monthlyDeposit*money.Agorot(depositMonths),
	}
	after, err := afterTax(result.FinalBalance, b.Profit+result.InterestEarned, b.TaxRateBP)
	if err != nil {
		panic("insight: takeout.Split rejected a positive full-balance amount: " + err.Error())
	}
	simulation.FinalAfterTax = after
	return simulation
}

// afterTax is the balance less tax on the profit; a negative profit is taxed as 0 and an
// empty balance owes nothing.
func afterTax(balance, profit money.Agorot, taxRateBP int) (money.Agorot, error) {
	if balance <= 0 {
		return balance, nil
	}
	split, err := takeout.Split(takeout.Input{
		Amount: balance, Balance: balance, Profit: profit, TaxRateBP: taxRateBP, ChargeTax: true,
	})
	if err != nil {
		return 0, err
	}
	return split.Cash, nil
}

func wholeMonthsLeft(today, maturesOn calendar.Date) int {
	months := 0
	for !calendar.AddMonthsClamped(today, months+1).After(maturesOn) {
		months++
	}
	return months
}
