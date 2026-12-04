package service

import (
	"context"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
)

// evaluateAchievements checks the kid's achievements. closing is the month that has just closed,
// or nil when the evaluation is not tied to a month close. Not implemented yet.
func (e *RewardEngine) evaluateAchievements(ctx context.Context, q Querier, view kidView, closing *calendar.Date) error {
	return nil
}
