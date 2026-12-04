package rewards_test

import (
	"testing"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/rewards"
)

func day(t *testing.T, s string) calendar.Date {
	t.Helper()
	d, err := calendar.Parse(s)
	if err != nil {
		t.Fatal(err)
	}
	return d
}

func deposit(t *testing.T, date, source string, amount money.Agorot) rewards.Entry {
	return rewards.Entry{Kind: "deposit", Source: source, Amount: amount, Date: day(t, date), Live: true}
}

func reversal(t *testing.T, date, reversedSource string, amount money.Agorot) rewards.Entry {
	return rewards.Entry{Kind: "reversal", Amount: -amount, Date: day(t, date), Live: true, ReversedKind: "deposit", ReversedSource: reversedSource}
}

func TestDepositsNet(t *testing.T) {
	june, julyEnd := day(t, "2026-06-01"), day(t, "2026-07-31")
	juneEnd, july := day(t, "2026-06-30"), day(t, "2026-07-01")

	t.Run("pocket money and external counted, rollover and bonus never", func(t *testing.T) {
		plans := []rewards.Plan{{ID: 1, Entries: []rewards.Entry{
			deposit(t, "2026-06-05", "pocket_money", 1000),
			deposit(t, "2026-06-06", "external", 500),
			deposit(t, "2026-06-07", "rollover", 9000),
			{Kind: "bonus", Amount: 700, Date: day(t, "2026-06-08"), Live: true},
		}}}
		if got := rewards.DepositsNet(plans, june, juneEnd, "", 0); got != 1500 {
			t.Fatalf("got %d, want 1500", got)
		}
	})

	t.Run("a deposit and its reversal in the same month net to zero", func(t *testing.T) {
		d := deposit(t, "2026-06-05", "pocket_money", 1000)
		d.Live = false
		plans := []rewards.Plan{{ID: 1, Entries: []rewards.Entry{d, reversal(t, "2026-06-09", "pocket_money", 1000)}}}
		if got := rewards.DepositsNet(plans, june, juneEnd, "", 0); got != 0 {
			t.Fatalf("got %d, want 0", got)
		}
	})

	t.Run("a later-dated reversal leaves June and lowers July, clamped at 0", func(t *testing.T) {
		d := deposit(t, "2026-06-05", "pocket_money", 1000)
		d.Live = false
		plans := []rewards.Plan{{ID: 1, Entries: []rewards.Entry{d, reversal(t, "2026-07-02", "pocket_money", 1000)}}}
		if got := rewards.DepositsNet(plans, june, juneEnd, "", 0); got != 1000 {
			t.Fatalf("June got %d, want 1000", got)
		}
		if got := rewards.DepositsNet(plans, july, julyEnd, "", 0); got != 0 {
			t.Fatalf("July got %d, want 0", got)
		}
	})

	t.Run("reversal of a rollover does not lower the total", func(t *testing.T) {
		plans := []rewards.Plan{{ID: 1, Entries: []rewards.Entry{
			deposit(t, "2026-06-05", "pocket_money", 1000),
			reversal(t, "2026-06-09", "rollover", 400),
		}}}
		if got := rewards.DepositsNet(plans, june, juneEnd, "", 0); got != 1000 {
			t.Fatalf("got %d, want 1000", got)
		}
	})

	t.Run("filters by source and by plan", func(t *testing.T) {
		plans := []rewards.Plan{
			{ID: 1, Entries: []rewards.Entry{deposit(t, "2026-06-05", "pocket_money", 1000), deposit(t, "2026-06-06", "external", 500)}},
			{ID: 2, Entries: []rewards.Entry{deposit(t, "2026-06-05", "pocket_money", 300)}},
		}
		if got := rewards.DepositsNet(plans, june, juneEnd, "external", 0); got != 500 {
			t.Fatalf("external got %d, want 500", got)
		}
		if got := rewards.DepositsNet(plans, june, juneEnd, "pocket_money", 2); got != 300 {
			t.Fatalf("plan 2 got %d, want 300", got)
		}
		if got := rewards.DepositsNet(plans, june, juneEnd, "", 1); got != 1500 {
			t.Fatalf("plan 1 got %d, want 1500", got)
		}
	})

	t.Run("range ends are inclusive", func(t *testing.T) {
		plans := []rewards.Plan{{ID: 1, Entries: []rewards.Entry{
			deposit(t, "2026-06-01", "pocket_money", 100),
			deposit(t, "2026-06-30", "pocket_money", 200),
			deposit(t, "2026-07-01", "pocket_money", 400),
		}}}
		if got := rewards.DepositsNet(plans, june, juneEnd, "", 0); got != 300 {
			t.Fatalf("got %d, want 300", got)
		}
	})
}

func TestPocketMoneyInMonth(t *testing.T) {
	plans := []rewards.Plan{{ID: 1, Entries: []rewards.Entry{
		deposit(t, "2026-06-30", "pocket_money", 100),
		deposit(t, "2026-06-15", "external", 900),
		deposit(t, "2026-07-01", "pocket_money", 400),
	}}}
	if got := rewards.PocketMoneyInMonth(plans, day(t, "2026-06-17")); got != 100 {
		t.Fatalf("got %d, want 100", got)
	}
}
