package service

import (
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/clock"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
)

// Reminders tells a kid when to ask for the month's deposit. Later tasks fill in the methods.
type Reminders struct {
	store    *store.Store
	clock    clock.Clock
	loc      *time.Location
	settings *RewardSettings
}

func NewReminders(s *store.Store, clk clock.Clock, loc *time.Location, settings *RewardSettings) *Reminders {
	return &Reminders{store: s, clock: clk, loc: loc, settings: settings}
}
