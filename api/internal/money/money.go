// Package money holds integer money arithmetic. Amounts are whole agorot (1/100 shekel)
// and every rounding is half-up, away from zero.
package money

import (
	"math"
	"math/big"
)

// Agorot is an amount of money in agorot, stored as a whole number.
type Agorot int64

// MaxAmount is the largest single amount that may be entered: 100 million shekels.
const MaxAmount Agorot = 100_000_000_00

// DivRoundHalfUp returns numerator / denominator rounded to the nearest integer, with
// halves rounded away from zero. The denominator must be positive.
func DivRoundHalfUp(numerator, denominator *big.Int) *big.Int {
	quotient, remainder := new(big.Int).QuoRem(numerator, denominator, new(big.Int))
	twiceAbsRemainder := new(big.Int).Abs(remainder)
	twiceAbsRemainder.Lsh(twiceAbsRemainder, 1)
	if twiceAbsRemainder.Cmp(denominator) >= 0 {
		step := big.NewInt(1)
		if numerator.Sign() < 0 {
			step.Neg(step)
		}
		quotient.Add(quotient, step)
	}
	return quotient
}

// MulDivRound returns a * numerator / denominator rounded half-up. The product is computed
// with math/big, so it cannot overflow for amounts up to MaxAmount.
func MulDivRound(a Agorot, numerator, denominator int64) Agorot {
	product := new(big.Int).Mul(big.NewInt(int64(a)), big.NewInt(numerator))
	return Agorot(DivRoundHalfUp(product, big.NewInt(denominator)).Int64())
}

// MonthlyRatePPT converts an annual rate in basis points into the equivalent monthly rate in
// parts per trillion: round(((1 + annual)^(1/12) - 1) * 10^12). This is the only place where
// floating point is used.
func MonthlyRatePPT(annualBP int) int64 {
	annualRate := float64(annualBP) / 10000
	monthlyRate := math.Pow(1+annualRate, 1.0/12) - 1
	return int64(math.Round(monthlyRate * 1e12))
}
