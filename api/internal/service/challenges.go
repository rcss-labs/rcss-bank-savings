package service

import (
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/clock"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
)

// Challenges manages the parent-editable challenges.
type Challenges struct {
	store *store.Store
	clock clock.Clock
	loc   *time.Location
}

func NewChallenges(s *store.Store, clk clock.Clock, loc *time.Location) *Challenges {
	return &Challenges{store: s, clock: clk, loc: loc}
}
