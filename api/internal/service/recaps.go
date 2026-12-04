package service

import (
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/clock"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
)

// Recaps builds and serves the monthly recaps.
type Recaps struct {
	store *store.Store
	clock clock.Clock
	loc   *time.Location
}

func NewRecaps(s *store.Store, clk clock.Clock, loc *time.Location) *Recaps {
	return &Recaps{store: s, clock: clk, loc: loc}
}
