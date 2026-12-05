package rewards

import (
	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
)

// Reminder states and urgency bands.
const (
	ReminderAsk     = "ask"
	ReminderWaiting = "waiting"
	ReminderPlain   = "plain"

	UrgencyEarly = "early"
	UrgencySoon  = "soon"
	UrgencyLast  = "last"
)

const (
	soonDaysLeft = 7
	lastDaysLeft = 2
)

// ReminderInput is everything the reminder depends on.
type ReminderInput struct {
	Enabled       bool          // requests are on for the kid and the kid is active
	Today         calendar.Date // the Jerusalem date
	StartDay      int           // day of the month the reminder starts
	HasPocketPlan bool          // an effectively active plan that accepts pocket money
	MinSaving     money.Agorot
	Deposited     money.Agorot // net pocket money deposited this month
	PendingPocket money.Agorot // pending pocket-money requests on plans still active today
	AnyPending    bool         // any pending request on a plan still active today
}

// Reminder is the monthly nudge a kid sees. When Show is false every other field is empty.
type Reminder struct {
	Show     bool
	State    string
	Amount   money.Agorot
	Urgency  string
	DaysLeft int
}

// BuildReminder decides whether and how to remind the kid to save this month.
// Pending requests count as asked: they switch the card from "ask" to "waiting".
func BuildReminder(in ReminderInput) Reminder {
	if !in.Enabled || !in.HasPocketPlan || in.Today.Day < in.StartDay {
		return Reminder{}
	}
	daysLeft := calendar.DaysInMonth(in.Today) - in.Today.Day + 1
	shown := Reminder{Show: true, Urgency: urgencyFor(daysLeft), DaysLeft: daysLeft}
	if in.MinSaving == 0 {
		if in.Deposited != 0 || in.AnyPending {
			return Reminder{}
		}
		shown.State = ReminderPlain
		return shown
	}
	remaining := in.MinSaving - in.Deposited
	switch {
	case remaining <= 0:
		return Reminder{}
	case remaining > in.PendingPocket:
		shown.State, shown.Amount = ReminderAsk, remaining-in.PendingPocket
	default:
		shown.State, shown.Amount = ReminderWaiting, in.PendingPocket
	}
	return shown
}

func urgencyFor(daysLeft int) string {
	switch {
	case daysLeft <= lastDaysLeft:
		return UrgencyLast
	case daysLeft <= soonDaysLeft:
		return UrgencySoon
	default:
		return UrgencyEarly
	}
}
