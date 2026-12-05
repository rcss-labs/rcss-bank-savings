package store

import (
	"context"
	"database/sql"
	"errors"
)

// RewardSettingsRow is one reward_settings row. KidID 0 means the bank-wide row, which alone
// carries the forecast knobs; kid rows leave them at 0.
type RewardSettingsRow struct {
	KidID                   int64
	Streaks                 bool
	Challenges              bool
	Achievements            bool
	Forecast                bool
	Simulator               bool
	Earnings                bool
	Recap                   bool
	Requests                bool
	MonthlyBonusLimitAgorot int64
	ForecastWindowMonths    int
	ForecastExtraAgorot     int64
	ReminderStartDay        int // bank row only; 0 on kid rows
}

const rewardSettingsColumns = `coalesce(kid_id, 0), streaks_enabled, challenges_enabled, achievements_enabled,
	forecast_enabled, simulator_enabled, earnings_enabled, recap_enabled, monthly_bonus_limit_agorot,
	coalesce(forecast_window_months, 0), coalesce(forecast_extra_agorot, 0),
	requests_enabled, coalesce(reminder_start_day, 0)`

func scanRewardSettings(row interface{ Scan(dest ...any) error }) (RewardSettingsRow, error) {
	var r RewardSettingsRow
	err := row.Scan(&r.KidID, &r.Streaks, &r.Challenges, &r.Achievements, &r.Forecast, &r.Simulator,
		&r.Earnings, &r.Recap, &r.MonthlyBonusLimitAgorot, &r.ForecastWindowMonths, &r.ForecastExtraAgorot,
		&r.Requests, &r.ReminderStartDay)
	return r, err
}

// BankRewardRow reads the bank-wide row. It is seeded by the migration, so ErrNotFound means a broken database.
func BankRewardRow(ctx context.Context, q Querier) (RewardSettingsRow, error) {
	r, err := scanRewardSettings(q.QueryRowContext(ctx,
		`SELECT `+rewardSettingsColumns+` FROM reward_settings WHERE kid_id IS NULL`))
	if errors.Is(err, sql.ErrNoRows) {
		return RewardSettingsRow{}, ErrNotFound
	}
	return r, err
}

// KidRewardRow reads one kid's row, or returns ErrNotFound when the kid has none yet.
func KidRewardRow(ctx context.Context, q Querier, kidID int64) (RewardSettingsRow, error) {
	r, err := scanRewardSettings(q.QueryRowContext(ctx,
		`SELECT `+rewardSettingsColumns+` FROM reward_settings WHERE kid_id = $1`, kidID))
	if errors.Is(err, sql.ErrNoRows) {
		return RewardSettingsRow{}, ErrNotFound
	}
	return r, err
}

// KidRewardRows lists every kid row, in kid id order.
func KidRewardRows(ctx context.Context, q Querier) ([]RewardSettingsRow, error) {
	rows, err := q.QueryContext(ctx,
		`SELECT `+rewardSettingsColumns+` FROM reward_settings WHERE kid_id IS NOT NULL ORDER BY kid_id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []RewardSettingsRow
	for rows.Next() {
		r, err := scanRewardSettings(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

// UpdateBankRewardRow overwrites the bank-wide row.
func UpdateBankRewardRow(ctx context.Context, q Querier, r RewardSettingsRow) error {
	_, err := q.ExecContext(ctx, `UPDATE reward_settings SET
		streaks_enabled = $1, challenges_enabled = $2, achievements_enabled = $3, forecast_enabled = $4,
		simulator_enabled = $5, earnings_enabled = $6, recap_enabled = $7, monthly_bonus_limit_agorot = $8,
		forecast_window_months = $9, forecast_extra_agorot = $10, requests_enabled = $11, reminder_start_day = $12
		WHERE kid_id IS NULL`,
		r.Streaks, r.Challenges, r.Achievements, r.Forecast, r.Simulator, r.Earnings, r.Recap,
		r.MonthlyBonusLimitAgorot, r.ForecastWindowMonths, r.ForecastExtraAgorot, r.Requests, r.ReminderStartDay)
	return err
}

// UpsertKidRewardRow writes one kid's row, inserting it the first time. The caller holds the kid's
// user row lock, so two saves for the same kid cannot both take the insert path.
func UpsertKidRewardRow(ctx context.Context, q Querier, r RewardSettingsRow) error {
	res, err := q.ExecContext(ctx, `UPDATE reward_settings SET
		streaks_enabled = $1, challenges_enabled = $2, achievements_enabled = $3, forecast_enabled = $4,
		simulator_enabled = $5, earnings_enabled = $6, recap_enabled = $7, monthly_bonus_limit_agorot = $8,
		requests_enabled = $9
		WHERE kid_id = $10`,
		r.Streaks, r.Challenges, r.Achievements, r.Forecast, r.Simulator, r.Earnings, r.Recap,
		r.MonthlyBonusLimitAgorot, r.Requests, r.KidID)
	if err != nil {
		return err
	}
	if n, err := res.RowsAffected(); err != nil || n > 0 {
		return err
	}
	_, err = q.ExecContext(ctx, `INSERT INTO reward_settings (kid_id, streaks_enabled, challenges_enabled,
		achievements_enabled, forecast_enabled, simulator_enabled, earnings_enabled, recap_enabled,
		monthly_bonus_limit_agorot, requests_enabled) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
		r.KidID, r.Streaks, r.Challenges, r.Achievements, r.Forecast, r.Simulator, r.Earnings, r.Recap,
		r.MonthlyBonusLimitAgorot, r.Requests)
	return err
}
