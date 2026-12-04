package service

import (
	"context"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
)

// RecapStreak is one streak rule's standing at the close of a month, as the recap shows it.
type RecapStreak struct {
	RuleID    int64  `json:"rule_id"`
	Name      string `json:"name"`
	Run       int    `json:"run"`
	Months    int    `json:"months"`
	Qualified bool   `json:"qualified"`
	Completed bool   `json:"completed"`
}

// writeRecap stores the month's recap for the kid. Not implemented yet.
func (e *RewardEngine) writeRecap(ctx context.Context, q Querier, view kidView, month calendar.Date, streaks []RecapStreak) error {
	return nil
}
