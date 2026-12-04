package service

import (
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/clock"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
)

// StreakRules manages the parent-editable streak rules and their progress.
type StreakRules struct {
	store    *store.Store
	clock    clock.Clock
	loc      *time.Location
	settings *RewardSettings
}

func NewStreakRules(s *store.Store, clk clock.Clock, loc *time.Location, settings *RewardSettings) *StreakRules {
	return &StreakRules{store: s, clock: clk, loc: loc, settings: settings}
}
