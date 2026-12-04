package service

import (
	"context"
	"database/sql"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/clock"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
)

// RewardEngine evaluates streaks, challenges and achievements after money moves.
type RewardEngine struct {
	store    *store.Store
	clock    clock.Clock
	loc      *time.Location
	settings *RewardSettings
	awards   *Awards
}

func NewRewardEngine(s *store.Store, clk clock.Clock, loc *time.Location, settings *RewardSettings, awards *Awards) *RewardEngine {
	return &RewardEngine{store: s, clock: clk, loc: loc, settings: settings, awards: awards}
}

// AfterMonthClosed is the InterestJob hook that runs inside a month-close transaction. It must use only tx.
func (e *RewardEngine) AfterMonthClosed(ctx context.Context, tx *sql.Tx, plan Plan, month calendar.Date) error {
	return nil
}

// AfterRun is the InterestJob hook that runs once after all plans of a run.
func (e *RewardEngine) AfterRun(ctx context.Context) error {
	return nil
}

// AfterLedgerChange is the Ledger hook that runs after a money operation has committed.
func (e *RewardEngine) AfterLedgerChange(ctx context.Context, kidID int64) {}
