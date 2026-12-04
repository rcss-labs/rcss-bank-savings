package projection_test

import (
	"testing"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/interest"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/projection"
)

func date(y int, m int, d int) calendar.Date {
	return calendar.Date{Year: y, Month: time.Month(m), Day: d}
}

func termsMaturingOn(rateBP int, maturesOn calendar.Date) interest.Terms {
	return interest.Terms{BonusRateBP: rateBP, BaseRateBP: rateBP, BonusUntil: maturesOn, MaturesOn: maturesOn}
}

func TestProject_NoDeposits_MatchesTwelveMonthCompounding(t *testing.T) {
	from := date(2026, 6, 15)
	maturesOn := date(2027, 6, 15)
	points := projection.Project(from, 10000, termsMaturingOn(7959, maturesOn), 10000, nil, 0, nil, nil)

	// the start, twelve month starts (Jul 2026 .. Jun 2027), and maturity
	if len(points) != 14 {
		t.Fatalf("want 14 points, got %d: %v", len(points), points)
	}
	if points[0].Date != from || points[0].Balance != 10000 {
		t.Fatalf("first point: %+v", points[0])
	}
	if points[1].Date != date(2026, 7, 1) || points[12].Date != date(2027, 6, 1) {
		t.Fatalf("month starts: %v %v", points[1].Date, points[12].Date)
	}
	if points[13].Date != maturesOn {
		t.Fatalf("last point date: %v", points[13].Date)
	}
	for i := 1; i < len(points); i++ {
		if points[i].Balance < points[i-1].Balance {
			t.Fatalf("balance decreased at %d: %v", i, points)
		}
	}
	if points[13].Balance <= 10000 {
		t.Fatalf("expected growth, got %d", points[13].Balance)
	}
}

func TestProject_WithDeposits_StopsAtTotalCap(t *testing.T) {
	from := date(2026, 6, 15)
	maturesOn := date(2026, 12, 15)
	total := money.Agorot(2500)
	monthly := money.Agorot(1000)
	points := projection.Project(from, 10000, termsMaturingOn(0, maturesOn), 10000, nil, 1000, &monthly, &total)

	want := map[calendar.Date]money.Agorot{
		date(2026, 7, 1): 11000, date(2026, 8, 1): 12000, date(2026, 9, 1): 12500,
		date(2026, 10, 1): 12500, date(2026, 12, 15): 12500,
	}
	seen := map[calendar.Date]bool{}
	for _, p := range points {
		seen[p.Date] = true
		if w, ok := want[p.Date]; ok && p.Balance != w {
			t.Errorf("%v: want %d got %d", p.Date, w, p.Balance)
		}
	}
	for d := range want {
		if !seen[d] {
			t.Errorf("missing point at %v: %v", d, points)
		}
	}
}

func TestProject_DepositLimitedByMonthlyCap(t *testing.T) {
	monthly := money.Agorot(300)
	points := projection.Project(date(2026, 6, 15), 0, termsMaturingOn(0, date(2026, 8, 15)), 0, nil, 1000, &monthly, nil)
	if got := points[1].Balance; got != 300 {
		t.Fatalf("deposit should be capped at 300, got %d", got)
	}
}

func TestProject_StartsMidMonth_FirstMonthIsPartial(t *testing.T) {
	terms := termsMaturingOn(7959, date(2027, 6, 1))
	full := interest.ForMonth(date(2026, 6, 1), 10000, nil, terms)
	// opened on the 16th of a 30-day month: only 15 days earn
	opened := []interest.Movement{{Date: date(2026, 6, 16), Amount: 10000}}
	half := projection.Project(date(2026, 6, 20), 10000, terms, 0, opened, 0, nil, nil)[1].Balance - 10000
	if full <= 0 || half*2 < full-2 || half*2 > full+2 {
		t.Fatalf("full month %d, half month %d", full, half)
	}
}

func TestProject_HeldSinceMonthStart_CountsInterestAlreadyEarned(t *testing.T) {
	terms := termsMaturingOn(7959, date(2027, 6, 1))
	// 10000 held since June 1; today is the 20th. The July 1 credit is the whole June interest.
	got := projection.Project(date(2026, 6, 20), 10000, terms, 10000, nil, 0, nil, nil)[1]
	full := interest.ForMonth(date(2026, 6, 1), 10000, nil, terms)
	if got.Date != date(2026, 7, 1) || got.Balance != 10000+full {
		t.Fatalf("want %d on 2026-07-01, got %+v", 10000+full, got)
	}
	if full < 400 {
		t.Fatalf("sanity: full month interest %d", full)
	}
}

func TestProject_AlreadyMatured_SinglePoint(t *testing.T) {
	from := date(2026, 6, 15)
	points := projection.Project(from, 5000, termsMaturingOn(7959, date(2026, 6, 1)), 5000, nil, 1000, nil, nil)
	if len(points) != 1 || points[0].Balance != 5000 || points[0].Date != from {
		t.Fatalf("got %v", points)
	}
}
