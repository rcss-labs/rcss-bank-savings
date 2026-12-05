package insight_test

import (
	"testing"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/insight"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/interest"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/projection"
)

func date(y int, m int, d int) calendar.Date {
	return calendar.Date{Year: y, Month: time.Month(m), Day: d}
}

func terms(maturesOn calendar.Date) interest.Terms {
	return interest.Terms{BonusRateBP: 7959, BaseRateBP: 7959, BonusUntil: maturesOn, MaturesOn: maturesOn}
}

// baseFor is a plan held since the start of today's month with the given balance.
func baseFor(today calendar.Date, balance money.Agorot, maturesOn calendar.Date) insight.Base {
	return insight.Base{Today: today, Balance: balance, Terms: terms(maturesOn), MonthOpening: balance}
}

func daysBetween(from, to calendar.Date) int {
	start := time.Date(from.Year, from.Month, from.Day, 0, 0, 0, 0, time.UTC)
	end := time.Date(to.Year, to.Month, to.Day, 0, 0, 0, 0, time.UTC)
	return int(end.Sub(start).Hours() / 24)
}

func finalWith(b insight.Base, deposit money.Agorot) money.Agorot {
	return projection.Run(b.Today, b.Balance, b.Terms, b.MonthOpening, b.MonthMovements, deposit, b.MonthlyCap, b.TotalCapRemaining).FinalBalance
}

func TestAverageMonthlyDeposit(t *testing.T) {
	cases := []struct {
		name   string
		months []money.Agorot
		want   money.Agorot
	}{
		{"even", []money.Agorot{2000, 3000, 4000}, 3000},
		{"rounds half up", []money.Agorot{0, 0, 2500}, 833},
		{"empty", nil, 0},
	}
	for _, c := range cases {
		if got := insight.AverageMonthlyDeposit(c.months); got != c.want {
			t.Errorf("%s: got %d want %d", c.name, got, c.want)
		}
	}
}

func TestReachDate_Interpolates(t *testing.T) {
	points := []projection.Point{{Date: date(2027, 6, 1), Balance: 8000}, {Date: date(2027, 7, 1), Balance: 12000}}
	got, ok := insight.ReachDate(points, 10000)
	if !ok || got != date(2027, 6, 16) {
		t.Fatalf("got %v %v", got, ok)
	}
	got, ok = insight.ReachDate(points, 12000)
	if !ok || got != date(2027, 7, 1) {
		t.Fatalf("exact point: got %v %v", got, ok)
	}
	got, ok = insight.ReachDate(points, 8000)
	if !ok || got != date(2027, 6, 1) {
		t.Fatalf("first point: got %v %v", got, ok)
	}
	if _, ok = insight.ReachDate(points, 12001); ok {
		t.Fatal("never reached should be false")
	}
}

func TestGoalForecast_AlreadyReached(t *testing.T) {
	b := baseFor(date(2026, 6, 15), 50000, date(2027, 6, 15))
	f := insight.GoalForecast(b, 50000, 2000, 1000)
	if !f.AlreadyReached || f.ReachDate != nil || f.MonthlyNeeded != nil {
		t.Fatalf("%+v", f)
	}
}

func TestGoalForecast_MoreIsSooner(t *testing.T) {
	b := baseFor(date(2026, 6, 15), 31260, date(2028, 6, 15))
	f := insight.GoalForecast(b, 90000, 2000, 2000)
	if f.ReachDate == nil || f.ReachDateWithExtra == nil {
		t.Fatalf("%+v", f)
	}
	if !f.ReachDateWithExtra.Before(*f.ReachDate) {
		t.Fatalf("extra should be sooner: %v vs %v", *f.ReachDateWithExtra, *f.ReachDate)
	}
	if f.DaysSooner <= 0 || f.DaysSooner != daysBetween(*f.ReachDateWithExtra, *f.ReachDate) {
		t.Fatalf("days sooner %d: %+v", f.DaysSooner, f)
	}
	if !f.ReachableBeforeEnd || f.MonthlyNeeded != nil {
		t.Fatalf("%+v", f)
	}
}

func TestGoalForecast_NotReachableShowsMonthlyNeeded(t *testing.T) {
	b := baseFor(date(2026, 6, 15), 31260, date(2026, 12, 15))
	f := insight.GoalForecast(b, 90000, 2000, 0)
	if f.ReachableBeforeEnd || f.ReachDate != nil || f.MonthlyNeeded == nil {
		t.Fatalf("%+v", f)
	}
	needed := *f.MonthlyNeeded
	if finalWith(b, needed) < 90000 {
		t.Fatalf("needed %d ends below goal", needed)
	}
	if finalWith(b, needed-1) >= 90000 {
		t.Fatalf("needed-1 already reaches the goal")
	}
}

func TestGoalForecast_CapMakesItImpossible(t *testing.T) {
	b := baseFor(date(2026, 6, 15), 31260, date(2026, 12, 15))
	cap := money.Agorot(1000)
	b.MonthlyCap = &cap
	f := insight.GoalForecast(b, 90000, 2000, 0)
	if f.ReachableBeforeEnd || f.MonthlyNeeded != nil {
		t.Fatalf("%+v", f)
	}
}

func TestGoalForecast_ZeroAverage(t *testing.T) {
	far := insight.GoalForecast(baseFor(date(2026, 6, 15), 31260, date(2030, 6, 15)), 90000, 0, 0)
	if !far.ReachableBeforeEnd || far.ReachDate == nil {
		t.Fatalf("far horizon should reach on interest alone: %+v", far)
	}
	near := insight.GoalForecast(baseFor(date(2026, 6, 15), 31260, date(2026, 12, 15)), 90000, 0, 0)
	if near.ReachableBeforeEnd || near.ReachDate != nil {
		t.Fatalf("near horizon should not reach: %+v", near)
	}
}

func TestGoalForecast_MonthlyNeededBoundedByTotalCap(t *testing.T) {
	b := baseFor(date(2026, 6, 15), 31260, date(2026, 12, 15))
	enough := money.Agorot(500000)
	b.TotalCapRemaining = &enough
	f := insight.GoalForecast(b, 90000, 0, 0)
	if f.MonthlyNeeded == nil || finalWith(b, *f.MonthlyNeeded) < 90000 || finalWith(b, *f.MonthlyNeeded-1) >= 90000 {
		t.Fatalf("%+v", f)
	}
	tiny := money.Agorot(3000)
	b.TotalCapRemaining = &tiny
	if f := insight.GoalForecast(b, 90000, 0, 0); f.MonthlyNeeded != nil {
		t.Fatalf("total cap too small should give nil: %+v", f)
	}
}

func TestReachDate_InterpolatesOnTheFinalSegmentToMaturity(t *testing.T) {
	points := []projection.Point{{Date: date(2027, 6, 1), Balance: 8000}, {Date: date(2027, 6, 21), Balance: 12000}}
	got, ok := insight.ReachDate(points, 10000)
	if !ok || got != date(2027, 6, 11) {
		t.Fatalf("got %v %v", got, ok)
	}
}
