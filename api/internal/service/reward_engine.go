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

// AfterMonthClosed is the InterestJob hook. It runs inside every month-close transaction, which
// includes money-operation transactions (dry runs too, rolled back): it must use only tx, never
// pay from inside it, and an error fails the money operation that triggered the close.
func (e *RewardEngine) AfterMonthClosed(ctx context.Context, tx *sql.Tx, plan Plan, month calendar.Date) error {
	return nil
}

// AfterRun is the InterestJob hook that runs once after all plans of a run.
func (e *RewardEngine) AfterRun(ctx context.Context, summary RunSummary) error {
	return nil
}

// AfterLedgerChange is the Ledger hook that runs after a money operation has committed.
func (e *RewardEngine) AfterLedgerChange(ctx context.Context, kidID int64) {}
