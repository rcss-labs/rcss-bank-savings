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

// A 10000 deposit earned interest, then 15000 left on the 2nd. Without the interest the balance
// is negative for the rest of the month, so the recompute is below zero and the whole credited
// amount counts as interest on interest.
func TestInterestOnInterest_WithdrawalDrivesBalanceNegative_ClampsToCredited(t *testing.T) {
	tm := terms(date(2030, 1, 1))
	month := date(2027, 6, 1)
	withdrawal := interest.Movement{Date: date(2027, 6, 2), Amount: -15000}
	credited := interest.ForMonth(month, 20000, []interest.Movement{withdrawal}, tm)
	if credited <= 0 {
		t.Fatalf("setup: credited %d", credited)
	}
	entry := insight.MonthInterest{
		Month: month, Opening: 20000, Movements: []interest.Movement{withdrawal},
		OpeningWithoutInterest: 10000, MovementsWithoutInterest: []interest.Movement{withdrawal},
		Credited: credited,
	}
	if recomputed := interest.ForMonth(entry.Month, entry.OpeningWithoutInterest, entry.MovementsWithoutInterest, tm); recomputed >= 0 {
		t.Fatalf("setup: recompute %d should be negative", recomputed)
	}
	if got := insight.InterestOnInterest([]insight.MonthInterest{entry}, tm); got != credited {
		t.Fatalf("got %d want credited %d", got, credited)
	}
	if got := interest.ForMonth(entry.Month, entry.Opening, entry.Movements, tm); got != entry.Credited {
		t.Fatalf("Opening/Movements give %d, Credited is %d", got, entry.Credited)
	}
}
