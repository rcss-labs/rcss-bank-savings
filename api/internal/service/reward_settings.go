package service

import (
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/clock"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
)

// RewardSettings holds the reward switches and the monthly bonus limit a parent edits.
type RewardSettings struct {
	store *store.Store
	clock clock.Clock
	loc   *time.Location
}

func NewRewardSettings(s *store.Store, clk clock.Clock, loc *time.Location) *RewardSettings {
	return &RewardSettings{store: s, clock: clk, loc: loc}
}
