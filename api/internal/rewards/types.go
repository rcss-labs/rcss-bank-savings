// Package rewards holds the pure rules behind streaks and bonus placement.
package rewards

import (
	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
)

// Entry is one ledger line as the rules see it. For a "reversal" entry,
// ReversedKind and ReversedSource describe the entry it cancels.
type Entry struct {
	Kind           string
	Source         string
	Amount         money.Agorot // signed as stored in the ledger; reversals carry the opposite sign
	Date           calendar.Date
	Live           bool
	ReversedKind   string
	ReversedSource string
}

// Plan is a savings plan together with its ledger entries.
type Plan struct {
	ID         int64
	Status     string
	IsGoal     bool
	GoalAmount *money.Agorot
	OpenedOn   calendar.Date
	MaturesOn  calendar.Date
	Entries    []Entry
}
