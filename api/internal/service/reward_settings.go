package service

import (
	"context"
	"errors"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/audit"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/clock"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
)

// ErrFeatureDisabled means a reward feature is switched off for the bank or for the kid.
var ErrFeatureDisabled = errors.New("this feature is switched off")

const (
	minForecastWindowMonths = 1
	maxForecastWindowMonths = 12
	minReminderStartDay     = 1
	maxReminderStartDay     = 28
)

// Features are the reward switches; each one is on or off for the bank and for each kid.
type Features struct {
	Streaks      bool `json:"streaks"`
	Challenges   bool `json:"challenges"`
	Achievements bool `json:"achievements"`
	Forecast     bool `json:"forecast"`
	Simulator    bool `json:"simulator"`
	Earnings     bool `json:"earnings"`
	Recap        bool `json:"recap"`
	Requests     bool `json:"requests"`
}

// BankRewardSettings is the bank-wide row: the switches, the default monthly bonus limit that
// kids without their own limit follow, and the forecast knobs.
type BankRewardSettings struct {
	Features
	DefaultMonthlyBonusLimit money.Agorot
	ForecastWindowMonths     int
	ForecastExtra            money.Agorot
	ReminderStartDay         int // day of the month the reminders start, 1 to 28
}

// KidRewardSettings is one kid's own switches and monthly bonus limit.
type KidRewardSettings struct {
	KidID int64
	Features
	MonthlyBonusLimit money.Agorot
}

// EffectiveRewards is what applies to one kid: a feature is on only when the bank and the kid
// both have it on.
type EffectiveRewards struct {
	Features             Features
	MonthlyBonusLimit    money.Agorot
	ForecastWindowMonths int
	ForecastExtra        money.Agorot
	ReminderStartDay     int
}

// RewardSettings holds the reward switches and the monthly bonus limit a parent edits.
type RewardSettings struct {
	store *store.Store
	clock clock.Clock
	loc   *time.Location
}

func NewRewardSettings(s *store.Store, clk clock.Clock, loc *time.Location) *RewardSettings {
	return &RewardSettings{store: s, clock: clk, loc: loc}
}

// Effective returns what applies to kidID. A kid without a row has every switch on and follows the
// bank's default limit.
func (r *RewardSettings) Effective(ctx context.Context, q store.Querier, kidID int64) (EffectiveRewards, error) {
	bank, err := store.BankRewardRow(ctx, q)
	if err != nil {
		return EffectiveRewards{}, err
	}
	kidFeatures, limit := allFeatures(true), money.Agorot(bank.MonthlyBonusLimitAgorot)
	kid, err := store.KidRewardRow(ctx, q, kidID)
	switch {
	case err == nil:
		kidFeatures, limit = featuresOf(kid), money.Agorot(kid.MonthlyBonusLimitAgorot)
	case !errors.Is(err, store.ErrNotFound):
		return EffectiveRewards{}, err
	}
	return EffectiveRewards{
		Features:             andFeatures(featuresOf(bank), kidFeatures),
		MonthlyBonusLimit:    limit,
		ForecastWindowMonths: bank.ForecastWindowMonths,
		ForecastExtra:        money.Agorot(bank.ForecastExtraAgorot),
		ReminderStartDay:     bank.ReminderStartDay,
	}, nil
}

// Get returns the bank row and every kid, with the defaults standing in for kids without a row.
func (r *RewardSettings) Get(ctx context.Context) (BankRewardSettings, []KidRewardSettings, error) {
	bankRow, err := store.BankRewardRow(ctx, r.store.DB())
	if err != nil {
		return BankRewardSettings{}, nil, err
	}
	bank := bankSettingsOf(bankRow)
	kidRows, err := store.KidRewardRows(ctx, r.store.DB())
	if err != nil {
		return BankRewardSettings{}, nil, err
	}
	rowByKid := make(map[int64]store.RewardSettingsRow, len(kidRows))
	for _, row := range kidRows {
		rowByKid[row.KidID] = row
	}
	users, err := r.store.ListUsers(ctx)
	if err != nil {
		return BankRewardSettings{}, nil, err
	}
	var kids []KidRewardSettings
	for _, u := range users {
		if u.Role != RoleKid {
			continue
		}
		kid := KidRewardSettings{KidID: u.ID, Features: allFeatures(true), MonthlyBonusLimit: bank.DefaultMonthlyBonusLimit}
		if row, ok := rowByKid[u.ID]; ok {
			kid = kidSettingsOf(row)
		}
		kids = append(kids, kid)
	}
	return bank, kids, nil
}

// SaveBank replaces the bank-wide settings and audits the change.
func (r *RewardSettings) SaveBank(ctx context.Context, actor Principal, in BankRewardSettings) error {
	if err := validateRewardLimit(in.DefaultMonthlyBonusLimit); err != nil {
		return err
	}
	if in.ForecastWindowMonths < minForecastWindowMonths || in.ForecastWindowMonths > maxForecastWindowMonths {
		return ErrInvalidInput{"forecast window must be from 1 to 12 months"}
	}
	if in.ForecastExtra <= 0 || in.ForecastExtra > money.MaxAmount {
		return ErrInvalidInput{"forecast extra must be a whole amount from 1 up to the maximum amount"}
	}
	if in.ReminderStartDay < minReminderStartDay || in.ReminderStartDay > maxReminderStartDay {
		return ErrInvalidInput{"reminder start day must be from 1 to 28"}
	}
	return r.store.InTx(ctx, func(tx *store.Store) error {
		if err := store.UpdateBankRewardRow(ctx, tx.DB(), bankRowOf(in)); err != nil {
			return err
		}
		return audit.Record(ctx, tx.Tx(), actor.UserID, "reward_settings.update_bank", "reward_settings", 0,
			map[string]any{"features": in.Features, "default_monthly_bonus_limit_agorot": int64(in.DefaultMonthlyBonusLimit),
				"forecast_window_months": in.ForecastWindowMonths, "forecast_extra_agorot": int64(in.ForecastExtra),
				"reminder_start_day": in.ReminderStartDay})
	})
}

// SaveKid replaces one kid's settings and audits the change. A user who is not a kid is ErrNotFound.
func (r *RewardSettings) SaveKid(ctx context.Context, actor Principal, in KidRewardSettings) error {
	if err := validateRewardLimit(in.MonthlyBonusLimit); err != nil {
		return err
	}
	return r.store.InTx(ctx, func(tx *store.Store) error {
		kid, err := tx.UserForUpdate(ctx, in.KidID)
		if err != nil {
			return err
		}
		if kid.Role != RoleKid {
			return ErrNotFound
		}
		if err := store.UpsertKidRewardRow(ctx, tx.DB(), kidRowOf(in)); err != nil {
			return err
		}
		return audit.Record(ctx, tx.Tx(), actor.UserID, "reward_settings.update_kid", "user", in.KidID,
			map[string]any{"features": in.Features, "monthly_bonus_limit_agorot": int64(in.MonthlyBonusLimit)})
	})
}

func validateRewardLimit(limit money.Agorot) error {
	if limit < 0 || limit > money.MaxAmount {
		return ErrInvalidInput{"monthly bonus limit must be a whole amount from 0 up to the maximum amount"}
	}
	return nil
}

func allFeatures(on bool) Features {
	return Features{Streaks: on, Challenges: on, Achievements: on, Forecast: on, Simulator: on, Earnings: on, Recap: on, Requests: on}
}

func andFeatures(a, b Features) Features {
	return Features{
		Streaks: a.Streaks && b.Streaks, Challenges: a.Challenges && b.Challenges,
		Achievements: a.Achievements && b.Achievements, Forecast: a.Forecast && b.Forecast,
		Simulator: a.Simulator && b.Simulator, Earnings: a.Earnings && b.Earnings, Recap: a.Recap && b.Recap,
		Requests: a.Requests && b.Requests,
	}
}

func featuresOf(row store.RewardSettingsRow) Features {
	return Features{Streaks: row.Streaks, Challenges: row.Challenges, Achievements: row.Achievements,
		Forecast: row.Forecast, Simulator: row.Simulator, Earnings: row.Earnings, Recap: row.Recap, Requests: row.Requests}
}

func bankSettingsOf(row store.RewardSettingsRow) BankRewardSettings {
	return BankRewardSettings{Features: featuresOf(row), DefaultMonthlyBonusLimit: money.Agorot(row.MonthlyBonusLimitAgorot),
		ForecastWindowMonths: row.ForecastWindowMonths, ForecastExtra: money.Agorot(row.ForecastExtraAgorot),
		ReminderStartDay: row.ReminderStartDay}
}

func kidSettingsOf(row store.RewardSettingsRow) KidRewardSettings {
	return KidRewardSettings{KidID: row.KidID, Features: featuresOf(row), MonthlyBonusLimit: money.Agorot(row.MonthlyBonusLimitAgorot)}
}

func bankRowOf(in BankRewardSettings) store.RewardSettingsRow {
	return store.RewardSettingsRow{Streaks: in.Streaks, Challenges: in.Challenges, Achievements: in.Achievements,
		Forecast: in.Forecast, Simulator: in.Simulator, Earnings: in.Earnings, Recap: in.Recap, Requests: in.Requests,
		MonthlyBonusLimitAgorot: int64(in.DefaultMonthlyBonusLimit), ForecastWindowMonths: in.ForecastWindowMonths,
		ForecastExtraAgorot: int64(in.ForecastExtra), ReminderStartDay: in.ReminderStartDay}
}

func kidRowOf(in KidRewardSettings) store.RewardSettingsRow {
	return store.RewardSettingsRow{KidID: in.KidID, Streaks: in.Streaks, Challenges: in.Challenges,
		Achievements: in.Achievements, Forecast: in.Forecast, Simulator: in.Simulator, Earnings: in.Earnings,
		Recap: in.Recap, Requests: in.Requests, MonthlyBonusLimitAgorot: int64(in.MonthlyBonusLimit)}
}
