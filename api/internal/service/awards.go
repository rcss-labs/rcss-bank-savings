package service

import (
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/clock"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
)

// Awards creates, approves, rejects and pays reward awards.
type Awards struct {
	store    *store.Store
	clock    clock.Clock
	loc      *time.Location
	plans    *Plans
	settings *RewardSettings
}

func NewAwards(s *store.Store, clk clock.Clock, loc *time.Location, plans *Plans, settings *RewardSettings) *Awards {
	return &Awards{store: s, clock: clk, loc: loc, plans: plans, settings: settings}
}
