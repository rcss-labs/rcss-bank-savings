package service

import (
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/clock"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
)

// RewardViews builds what a kid sees of their rewards.
type RewardViews struct {
	store    *store.Store
	clock    clock.Clock
	loc      *time.Location
	settings *RewardSettings
}

func NewRewardViews(s *store.Store, clk clock.Clock, loc *time.Location, settings *RewardSettings) *RewardViews {
	return &RewardViews{store: s, clock: clk, loc: loc, settings: settings}
}
