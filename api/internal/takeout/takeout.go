// Package takeout splits an amount taken out of a savings plan into the part of it that is
// profit, the early-withdrawal penalty, the tax, and the cash the kid receives.
package takeout

import (
	"errors"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
)

var (
	ErrAmountNotPositive    = errors.New("amount must be greater than zero")
	ErrAmountExceedsBalance = errors.New("amount exceeds the plan balance")
)

// basisPointsDenominator converts a rate in basis points (10000 = 100%) into a fraction.
const basisPointsDenominator = 10000

// Input describes one take-out from a plan. Balance is the plan balance before the take-out.
// Profit is the plan's total profit and RecentInterestNet the interest still exposed to the
// early-withdrawal penalty; negative values are treated as zero.
type Input struct {
	Amount            money.Agorot
	Balance           money.Agorot
	Profit            money.Agorot
	RecentInterestNet money.Agorot
	ApplyPenalty      bool
	TaxRateBP         int
	ChargeTax         bool
}

// Result holds the parts of the amount taken out. Cash + Penalty + Tax always equals Amount.
type Result struct {
	ProfitPart money.Agorot
	Penalty    money.Agorot
	Tax        money.Agorot
	Cash       money.Agorot
}

// Split divides the amount taken out of a plan into profit, penalty, tax and cash.
func Split(in Input) (Result, error) {
	if in.Amount <= 0 {
		return Result{}, ErrAmountNotPositive
	}
	if in.Amount > in.Balance {
		return Result{}, ErrAmountExceedsBalance
	}

	profit := nonNegative(in.Profit)
	recentInterest := nonNegative(in.RecentInterestNet)

	profitPart := money.MulDivRound(profit, int64(in.Amount), int64(in.Balance))
	if profitPart > in.Amount {
		profitPart = in.Amount
	}

	var penalty money.Agorot
	if in.ApplyPenalty {
		penalty = money.MulDivRound(recentInterest, int64(in.Amount), int64(in.Balance))
		if penalty > profitPart {
			penalty = profitPart
		}
	}

	var tax money.Agorot
	if in.ChargeTax {
		taxableProfit := profitPart - penalty
		tax = money.MulDivRound(taxableProfit, int64(in.TaxRateBP), basisPointsDenominator)
	}

	return Result{
		ProfitPart: profitPart,
		Penalty:    penalty,
		Tax:        tax,
		Cash:       in.Amount - penalty - tax,
	}, nil
}

func nonNegative(value money.Agorot) money.Agorot {
	if value < 0 {
		return 0
	}
	return value
}
