package service

import (
	"context"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
)

// evaluateChallenges checks the kid's challenges. closing is the month that has just closed, or nil
// when the evaluation is not tied to a month close. Not implemented yet.
func (e *RewardEngine) evaluateChallenges(ctx context.Context, q Querier, view kidView, closing *calendar.Date) error {
	return nil
}
