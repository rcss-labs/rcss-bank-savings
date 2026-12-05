package service

import (
	"errors"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/clock"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
)

var (
	// ErrRequestNotPending means the deposit request was already decided, cancelled or expired.
	ErrRequestNotPending = errors.New("this request is no longer pending")
	// ErrRequestExceedsCap means the requested amount no longer fits the plan's caps.
	ErrRequestExceedsCap = errors.New("this request is more than the plan's caps allow")
)

// DepositRequests lets a kid ask a parent to deposit into a plan. Later tasks fill in the methods.
type DepositRequests struct {
	store    *store.Store
	clock    clock.Clock
	loc      *time.Location
	plans    *Plans
	ledger   *Ledger
	settings *RewardSettings
}

func NewDepositRequests(s *store.Store, clk clock.Clock, loc *time.Location, plans *Plans, ledger *Ledger, settings *RewardSettings) *DepositRequests {
	return &DepositRequests{store: s, clock: clk, loc: loc, plans: plans, ledger: ledger, settings: settings}
}
