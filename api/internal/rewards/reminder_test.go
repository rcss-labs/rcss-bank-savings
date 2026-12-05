package rewards_test

import (
	"testing"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/rewards"
)

func TestBuildReminder(t *testing.T) {
	base := func(today string, deposited, pending money.Agorot) rewards.ReminderInput {
		return rewards.ReminderInput{Enabled: true, Today: day(t, today), StartDay: 15, HasPocketPlan: true,
			MinSaving: 2000, Deposited: deposited, PendingPocket: pending, AnyPending: pending > 0}
	}
	hidden := rewards.Reminder{}
	tests := []struct {
		name string
		in   rewards.ReminderInput
		want rewards.Reminder
	}{
		{"before the start day", base("2026-06-14", 0, 0), hidden},
		{"on the start day", base("2026-06-15", 0, 0), rewards.Reminder{Show: true, State: "ask", Amount: 2000, Urgency: "early", DaysLeft: 16}},
		{"part deposited", base("2026-06-15", 500, 0), rewards.Reminder{Show: true, State: "ask", Amount: 1500, Urgency: "early", DaysLeft: 16}},
		{"a pending request switches the card", base("2026-06-15", 0, 500), rewards.Reminder{Show: true, State: "ask", Amount: 1500, Urgency: "early", DaysLeft: 16}},
		{"pending covers the rest", base("2026-06-15", 0, 2000), rewards.Reminder{Show: true, State: "waiting", Amount: 2000, Urgency: "early", DaysLeft: 16}},
		{"pending more than the rest", base("2026-06-15", 1500, 2500), rewards.Reminder{Show: true, State: "waiting", Amount: 2500, Urgency: "early", DaysLeft: 16}},
		{"deposited part, pending the rest", base("2026-06-15", 1500, 500), rewards.Reminder{Show: true, State: "waiting", Amount: 500, Urgency: "early", DaysLeft: 16}},
		{"minimum reached", base("2026-06-15", 2000, 0), hidden},
		{"more than 7 days left", base("2026-06-23", 0, 0), rewards.Reminder{Show: true, State: "ask", Amount: 2000, Urgency: "early", DaysLeft: 8}},
		{"7 days left", base("2026-06-24", 0, 0), rewards.Reminder{Show: true, State: "ask", Amount: 2000, Urgency: "soon", DaysLeft: 7}},
		{"3 days left", base("2026-06-28", 0, 0), rewards.Reminder{Show: true, State: "ask", Amount: 2000, Urgency: "soon", DaysLeft: 3}},
		{"last 2 days", base("2026-06-29", 0, 0), rewards.Reminder{Show: true, State: "ask", Amount: 2000, Urgency: "last", DaysLeft: 2}},
		{"last day", base("2026-06-30", 0, 0), rewards.Reminder{Show: true, State: "ask", Amount: 2000, Urgency: "last", DaysLeft: 1}},
		{"minimum 0, nothing yet", func() rewards.ReminderInput { in := base("2026-06-15", 0, 0); in.MinSaving = 0; return in }(),
			rewards.Reminder{Show: true, State: "plain", Urgency: "early", DaysLeft: 16}},
		{"minimum 0, a deposit of 1", func() rewards.ReminderInput { in := base("2026-06-15", 1, 0); in.MinSaving = 0; return in }(), hidden},
		{"minimum 0, any pending request", func() rewards.ReminderInput {
			in := base("2026-06-15", 0, 0)
			in.MinSaving, in.AnyPending = 0, true
			return in
		}(), hidden},
		{"feature off", func() rewards.ReminderInput { in := base("2026-06-15", 0, 0); in.Enabled = false; return in }(), hidden},
		{"no pocket-money plan", func() rewards.ReminderInput { in := base("2026-06-15", 0, 0); in.HasPocketPlan = false; return in }(), hidden},
		{"February 2027, start day 28", func() rewards.ReminderInput { in := base("2027-02-28", 0, 0); in.StartDay = 28; return in }(),
			rewards.Reminder{Show: true, State: "ask", Amount: 2000, Urgency: "last", DaysLeft: 1}},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if got := rewards.BuildReminder(tc.in); got != tc.want {
				t.Fatalf("BuildReminder = %+v, want %+v", got, tc.want)
			}
		})
	}
}
