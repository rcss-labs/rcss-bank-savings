package insight_test

import (
	"testing"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/insight"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/projection"
)

func TestSimulate_UsesRealRatesCapsAndTax(t *testing.T) {
	b := baseFor(date(2026, 6, 15), 10000, date(2027, 6, 15))
	b.Profit = 2000
	b.TaxRateBP = 2500
	cap := money.Agorot(1500)
	b.MonthlyCap = &cap

	sim := insight.Simulate(b, 2000, 12)
	// the horizon equals maturity, so it must match the plan's own projection
	direct := projection.Run(b.Today, b.Balance, b.Terms, b.MonthOpening, nil, 2000, b.MonthlyCap, nil)
	if sim.FinalBalance != direct.FinalBalance || sim.DepositsAdded != direct.DepositsAdded || sim.InterestEarned != direct.InterestEarned {
		t.Fatalf("sim %+v direct %+v", sim, direct)
	}
	if sim.MonthsUsed != 12 || !sim.LimitedByCap {
		t.Fatalf("%+v", sim)
	}
	profit := b.Profit + sim.InterestEarned
	wantTax := money.MulDivRound(profit, 2500, 10000)
	if sim.FinalAfterTax != sim.FinalBalance-wantTax {
		t.Fatalf("after tax %d want %d", sim.FinalAfterTax, sim.FinalBalance-wantTax)
	}
}

func TestSimulate_StopsAtTotalCap_AndFlagsIt(t *testing.T) {
	b := baseFor(date(2026, 6, 15), 10000, date(2027, 6, 15))
	total := money.Agorot(2500)
	b.TotalCapRemaining = &total
	sim := insight.Simulate(b, 1000, 6)
	if sim.DepositsAdded != 2500 || !sim.LimitedByCap {
		t.Fatalf("%+v", sim)
	}
}

func TestSimulate_NotLimitedWhenEverythingFits(t *testing.T) {
	b := baseFor(date(2026, 6, 15), 10000, date(2027, 6, 15))
	sim := insight.Simulate(b, 1000, 6)
	if sim.LimitedByCap || sim.DepositsAdded == 0 {
		t.Fatalf("%+v", sim)
	}
}

func TestSimulate_MonthsBeyondMaturityAreClamped(t *testing.T) {
	b := baseFor(date(2026, 6, 15), 10000, date(2026, 12, 15))
	sim := insight.Simulate(b, 1000, 36)
	if sim.MonthsUsed != 6 {
		t.Fatalf("months used %d", sim.MonthsUsed)
	}
	direct := projection.Run(b.Today, b.Balance, b.Terms, b.MonthOpening, nil, 1000, nil, nil)
	if sim.FinalBalance != direct.FinalBalance {
		t.Fatalf("%d vs %d", sim.FinalBalance, direct.FinalBalance)
	}
}

func TestSimulate_ShorterHorizonEndsEarlier(t *testing.T) {
	b := baseFor(date(2026, 6, 15), 10000, date(2027, 6, 15))
	sim := insight.Simulate(b, 0, 3)
	if sim.MonthsUsed != 3 || sim.Points[len(sim.Points)-1].Date != date(2026, 9, 15) {
		t.Fatalf("%+v", sim)
	}
}

func TestSimulate_ZeroDepositEqualsTheNoDepositProjection(t *testing.T) {
	b := baseFor(date(2026, 6, 15), 10000, date(2027, 6, 15))
	sim := insight.Simulate(b, 0, 12)
	direct := projection.Run(b.Today, b.Balance, b.Terms, b.MonthOpening, nil, 0, nil, nil)
	if sim.DepositsAdded != 0 || sim.LimitedByCap || sim.FinalBalance != direct.FinalBalance {
		t.Fatalf("%+v", sim)
	}
	if sim.FinalBalance != b.Balance+sim.InterestEarned {
		t.Fatalf("%+v", sim)
	}
}

func TestSimulate_BeyondMaturityRunsToTheRealMaturityDate(t *testing.T) {
	b := baseFor(date(2026, 6, 15), 10000, date(2026, 12, 20))
	sim := insight.Simulate(b, 1000, 36)
	direct := projection.Run(b.Today, b.Balance, b.Terms, b.MonthOpening, nil, 1000, nil, nil)
	if sim.FinalBalance != direct.FinalBalance || sim.Points[len(sim.Points)-1].Date != date(2026, 12, 20) {
		t.Fatalf("sim %+v direct %+v", sim, direct)
	}
}
