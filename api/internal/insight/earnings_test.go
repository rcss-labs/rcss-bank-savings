package insight_test

import (
	"testing"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/insight"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/interest"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
)

func TestInterestOnInterest_ThreeMonths(t *testing.T) {
	tm := terms(date(2030, 1, 1))
	months := []insight.MonthInterest{
		{Month: date(2027, 6, 1), Opening: 10000, OpeningWithoutInterest: 10000, Credited: 500},
		{Month: date(2027, 7, 1), Opening: 10500, OpeningWithoutInterest: 10000, Credited: 525},
		{Month: date(2027, 8, 1), Opening: 11025, OpeningWithoutInterest: 10000, Credited: 551},
	}
	if got := insight.InterestOnInterest(months, tm); got != 76 {
		t.Fatalf("got %d want 76", got)
	}
}

func TestInterestOnInterest_NeverNegativeNeverAboveCredited(t *testing.T) {
	tm := terms(date(2030, 1, 1))
	// the deposits-only balance is larger than the real one (a withdrawal ate into interest),
	// so the recomputed figure exceeds Credited: clamp at 0
	above := insight.MonthInterest{Month: date(2027, 6, 1), OpeningWithoutInterest: 20000, Credited: 300}
	// a nonsense negative recompute would exceed Credited: clamp at Credited
	below := insight.MonthInterest{
		Month: date(2027, 6, 1), OpeningWithoutInterest: 10000,
		MovementsWithoutInterest: []interest.Movement{{Date: date(2027, 6, 1), Amount: -10000}},
		Credited:                 400,
	}
	if got := insight.InterestOnInterest([]insight.MonthInterest{above}, tm); got != 0 {
		t.Fatalf("above: %d", got)
	}
	if got := insight.InterestOnInterest([]insight.MonthInterest{below}, tm); got != money.Agorot(400) {
		t.Fatalf("below: %d", got)
	}
}
