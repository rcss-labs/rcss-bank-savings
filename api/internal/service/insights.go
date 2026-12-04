package service

import (
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/clock"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
)

// Insights serves forecasts, simulations and earnings.
type Insights struct {
	store    *store.Store
	clock    clock.Clock
	loc      *time.Location
	plans    *Plans
	settings *RewardSettings
}

func NewInsights(s *store.Store, clk clock.Clock, loc *time.Location, plans *Plans, settings *RewardSettings) *Insights {
	return &Insights{store: s, clock: clk, loc: loc, plans: plans, settings: settings}
}
