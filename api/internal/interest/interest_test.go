package interest_test

import (
	"testing"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/interest"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
)

const farFuture = "2099-01-01"

func date(t *testing.T, text string) calendar.Date {
	t.Helper()
	parsed, err := calendar.Parse(text)
	if err != nil {
		t.Fatalf("parse %q: %v", text, err)
	}
	return parsed
}

func forMonth(t *testing.T, month string, opening money.Agorot, movements []interest.Movement, terms interest.Terms) money.Agorot {
	t.Helper()
	return interest.ForMonth(date(t, month), opening, movements, terms)
}

func checkInterest(t *testing.T, got money.Agorot, want money.Agorot) {
	t.Helper()
	if got != want {
		t.Fatalf("interest = %d agorot, want %d", got, want)
	}
}

func TestForMonth_FullMonth(t *testing.T) {
	terms := interest.Terms{BonusRateBP: 7959, BaseRateBP: 7959, BonusUntil: date(t, farFuture), MaturesOn: date(t, farFuture)}
	got := forMonth(t, "2027-06-01", 10000, nil, terms)
	checkInterest(t, got, 500)
}

func TestForMonth_FullMonth31Days(t *testing.T) {
	terms := interest.Terms{BonusRateBP: 10000, BaseRateBP: 10000, BonusUntil: date(t, farFuture), MaturesOn: date(t, farFuture)}
	got := forMonth(t, "2027-07-01", 10000, nil, terms)
	checkInterest(t, got, 595)
}

func TestForMonth_MinimumSaving(t *testing.T) {
	terms := interest.Terms{BonusRateBP: 7959, BaseRateBP: 7959, BonusUntil: date(t, farFuture), MaturesOn: date(t, farFuture)}
	got := forMonth(t, "2027-07-01", 2000, nil, terms)
	checkInterest(t, got, 100)
}

func TestForMonth_MidMonthDeposit(t *testing.T) {
	terms := interest.Terms{BonusRateBP: 7959, BaseRateBP: 7959, BonusUntil: date(t, farFuture), MaturesOn: date(t, farFuture)}
	movements := []interest.Movement{{Date: date(t, "2027-06-16"), Amount: 5000}}
	got := forMonth(t, "2027-06-01", 10000, movements, terms)
	checkInterest(t, got, 625)
}

func TestForMonth_BonusEndsInsideMonth(t *testing.T) {
	terms := interest.Terms{BonusRateBP: 7959, BaseRateBP: 400, BonusUntil: date(t, "2027-06-10"), MaturesOn: date(t, farFuture)}
	got := forMonth(t, "2027-06-01", 10000, nil, terms)
	checkInterest(t, got, 173)
}

func TestForMonth_MaturesInsideMonth(t *testing.T) {
	terms := interest.Terms{BonusRateBP: 7959, BaseRateBP: 7959, BonusUntil: date(t, farFuture), MaturesOn: date(t, "2027-06-16")}
	got := forMonth(t, "2027-06-01", 10000, nil, terms)
	checkInterest(t, got, 250)
}

func TestForMonth_MaturesOnFirstDay(t *testing.T) {
	terms := interest.Terms{BonusRateBP: 7959, BaseRateBP: 7959, BonusUntil: date(t, farFuture), MaturesOn: date(t, "2027-06-01")}
	got := forMonth(t, "2027-06-01", 10000, nil, terms)
	checkInterest(t, got, 0)
}

func TestForMonth_TinyBalanceRoundsToZero(t *testing.T) {
	terms := interest.Terms{BonusRateBP: 400, BaseRateBP: 400, BonusUntil: date(t, farFuture), MaturesOn: date(t, farFuture)}
	got := forMonth(t, "2027-06-01", 1, nil, terms)
	checkInterest(t, got, 0)
}

func TestForMonth_ZeroBalance(t *testing.T) {
	terms := interest.Terms{BonusRateBP: 7959, BaseRateBP: 7959, BonusUntil: date(t, farFuture), MaturesOn: date(t, farFuture)}
	got := forMonth(t, "2027-06-01", 0, nil, terms)
	checkInterest(t, got, 0)
}

func TestForMonth_WithdrawalMidMonth(t *testing.T) {
	terms := interest.Terms{BonusRateBP: 7959, BaseRateBP: 7959, BonusUntil: date(t, farFuture), MaturesOn: date(t, farFuture)}
	movements := []interest.Movement{{Date: date(t, "2027-06-16"), Amount: -5000}}
	got := forMonth(t, "2027-06-01", 15000, movements, terms)
	checkInterest(t, got, 625)
}

// Movements may arrive in any order, and movements dated outside the month are already
// reflected in the opening balance or come later, so they must not change the result.
func TestForMonth_IgnoresMovementsOutsideMonthAndAcceptsUnsortedOrder(t *testing.T) {
	terms := interest.Terms{BonusRateBP: 7959, BaseRateBP: 7959, BonusUntil: date(t, farFuture), MaturesOn: date(t, farFuture)}
	sorted := []interest.Movement{
		{Date: date(t, "2027-06-16"), Amount: 5000},
		{Date: date(t, "2027-06-20"), Amount: -2000},
	}
	unsortedWithOutliers := []interest.Movement{
		{Date: date(t, "2027-06-20"), Amount: -2000},
		{Date: date(t, "2027-05-20"), Amount: 7000},
		{Date: date(t, "2027-06-16"), Amount: 5000},
		{Date: date(t, "2027-07-03"), Amount: 9000},
	}
	want := forMonth(t, "2027-06-01", 10000, sorted, terms)
	got := forMonth(t, "2027-06-01", 10000, unsortedWithOutliers, terms)
	checkInterest(t, got, want)
}

func TestForMonth_TwelveMonthsCompound(t *testing.T) {
	terms := interest.Terms{BonusRateBP: 7959, BaseRateBP: 7959, BonusUntil: date(t, farFuture), MaturesOn: date(t, farFuture)}
	balance := money.Agorot(10000)
	for range 12 {
		balance += forMonth(t, "2027-06-01", balance, nil, terms)
	}
	checkInterest(t, balance, 17960)
}
