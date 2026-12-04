package money_test

import (
	"math/big"
	"testing"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
)

func TestMonthlyRatePPT(t *testing.T) {
	cases := []struct {
		name     string
		annualBP int
		want     int64
	}{
		{"zero rate", 0, 0},
		{"4 percent", 400, 3273739782},
		{"25 percent", 2500, 18769265122},
		{"79.59 percent", 7959, 50002127915},
		{"100 percent", 10000, 59463094359},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := money.MonthlyRatePPT(tc.annualBP); got != tc.want {
				t.Errorf("MonthlyRatePPT(%d) = %d, want %d", tc.annualBP, got, tc.want)
			}
		})
	}
}

func TestDivRoundHalfUp(t *testing.T) {
	cases := []struct {
		name        string
		numerator   int64
		denominator int64
		want        int64
	}{
		{"2.5 rounds up to 3", 5, 2, 3},
		{"just below half rounds down", 4999, 10000, 0},
		{"exact half rounds up", 5000, 10000, 1},
		{"negative half rounds away from zero", -5, 2, -3},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := money.DivRoundHalfUp(big.NewInt(tc.numerator), big.NewInt(tc.denominator))
			if got.Cmp(big.NewInt(tc.want)) != 0 {
				t.Errorf("DivRoundHalfUp(%d, %d) = %s, want %d", tc.numerator, tc.denominator, got, tc.want)
			}
		})
	}
}

func TestMulDivRound(t *testing.T) {
	t.Run("exact result", func(t *testing.T) {
		if got := money.MulDivRound(333, 100, 1000); got != 33 {
			t.Errorf("MulDivRound(333, 100, 1000) = %d, want 33", got)
		}
	})
	t.Run("half rounds up", func(t *testing.T) {
		if got := money.MulDivRound(50, 2500, 10000); got != 13 {
			t.Errorf("MulDivRound(50, 2500, 10000) = %d, want 13", got)
		}
	})
	t.Run("large amount near maximum does not overflow", func(t *testing.T) {
		// MaxAmount * 1e9 is about 1e19, beyond int64, so the intermediate product must be big.
		want := money.MaxAmount
		if got := money.MulDivRound(money.MaxAmount, 1_000_000_000, 1_000_000_000); got != want {
			t.Errorf("MulDivRound(MaxAmount, 1e9, 1e9) = %d, want %d", got, want)
		}
	})
}
