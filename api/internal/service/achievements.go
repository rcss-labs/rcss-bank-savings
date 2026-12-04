package service

import (
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/clock"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
)

// Achievements manages the achievement catalogue.
type Achievements struct {
	store *store.Store
	clock clock.Clock
	loc   *time.Location
}

func NewAchievements(s *store.Store, clk clock.Clock, loc *time.Location) *Achievements {
	return &Achievements{store: s, clock: clk, loc: loc}
}
