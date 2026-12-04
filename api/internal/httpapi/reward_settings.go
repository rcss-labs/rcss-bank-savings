package httpapi

import (
	"errors"
	"net/http"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/service"
)

// registerRewardSettingsRoutes adds the parent-only reward switch and limit routes.
func registerRewardSettingsRoutes(mux *routeRegistry, deps Deps, scope routeScope) {
	handlers := rewardSettingsHandlers{settings: deps.RewardSettings}
	mux.Handle("GET /api/v1/rewards/settings", scope.parentOnly(handlers.get))
	mux.Handle("PUT /api/v1/rewards/settings", scope.parentOnly(handlers.saveBank))
	mux.Handle("PUT /api/v1/rewards/settings/kids/{id}", scope.parentOnly(handlers.saveKid))
}

type rewardSettingsHandlers struct {
	settings *service.RewardSettings
}

// rewardBankBody is the bank-wide settings as sent and returned.
type rewardBankBody struct {
	service.Features
	DefaultMonthlyBonusLimitAgorot int64 `json:"default_monthly_bonus_limit_agorot"`
	ForecastWindowMonths           int   `json:"forecast_window_months"`
	ForecastExtraAgorot            int64 `json:"forecast_extra_agorot"`
}

// rewardKidBody is one kid's settings. On a save the path id is authoritative; a kid_id in the body is ignored.
type rewardKidBody struct {
	KidID                   int64 `json:"kid_id"`
	MonthlyBonusLimitAgorot int64 `json:"monthly_bonus_limit_agorot"`
	service.Features
}

type rewardSettingsBody struct {
	Bank rewardBankBody  `json:"bank"`
	Kids []rewardKidBody `json:"kids"`
}

func toRewardBankBody(bank service.BankRewardSettings) rewardBankBody {
	return rewardBankBody{Features: bank.Features, DefaultMonthlyBonusLimitAgorot: int64(bank.DefaultMonthlyBonusLimit),
		ForecastWindowMonths: bank.ForecastWindowMonths, ForecastExtraAgorot: int64(bank.ForecastExtra)}
}

func toRewardKidBody(kid service.KidRewardSettings) rewardKidBody {
	return rewardKidBody{KidID: kid.KidID, MonthlyBonusLimitAgorot: int64(kid.MonthlyBonusLimit), Features: kid.Features}
}

func (h rewardSettingsHandlers) get(w http.ResponseWriter, r *http.Request) {
	bank, kids, err := h.settings.Get(r.Context())
	if err != nil {
		writeRewardSettingsError(w, r, err)
		return
	}
	out := rewardSettingsBody{Bank: toRewardBankBody(bank), Kids: make([]rewardKidBody, len(kids))}
	for i, kid := range kids {
		out.Kids[i] = toRewardKidBody(kid)
	}
	WriteJSON(w, http.StatusOK, out)
}

func (h rewardSettingsHandlers) saveBank(w http.ResponseWriter, r *http.Request) {
	var req rewardBankBody
	if !DecodeJSON(w, r, &req) {
		return
	}
	in := service.BankRewardSettings{Features: req.Features, DefaultMonthlyBonusLimit: money.Agorot(req.DefaultMonthlyBonusLimitAgorot),
		ForecastWindowMonths: req.ForecastWindowMonths, ForecastExtra: money.Agorot(req.ForecastExtraAgorot)}
	if err := h.settings.SaveBank(r.Context(), PrincipalFrom(r.Context()), in); err != nil {
		writeRewardSettingsError(w, r, err)
		return
	}
	bank, _, err := h.settings.Get(r.Context())
	if err != nil {
		writeRewardSettingsError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, toRewardBankBody(bank))
}

func (h rewardSettingsHandlers) saveKid(w http.ResponseWriter, r *http.Request) {
	kidID, ok := pathID(w, r)
	if !ok {
		return
	}
	var req rewardKidBody
	if !DecodeJSON(w, r, &req) {
		return
	}
	in := service.KidRewardSettings{KidID: kidID, Features: req.Features, MonthlyBonusLimit: money.Agorot(req.MonthlyBonusLimitAgorot)}
	if err := h.settings.SaveKid(r.Context(), PrincipalFrom(r.Context()), in); err != nil {
		writeRewardSettingsError(w, r, err)
		return
	}
	_, kids, err := h.settings.Get(r.Context())
	if err != nil {
		writeRewardSettingsError(w, r, err)
		return
	}
	for _, kid := range kids {
		if kid.KidID == kidID {
			WriteJSON(w, http.StatusOK, toRewardKidBody(kid))
			return
		}
	}
	writeRewardSettingsError(w, r, service.ErrNotFound)
}

// writeRewardSettingsError maps the reward settings errors to the API's codes.
func writeRewardSettingsError(w http.ResponseWriter, r *http.Request, err error) {
	var invalid service.ErrInvalidInput
	switch {
	case errors.As(err, &invalid):
		WriteError(w, http.StatusBadRequest, CodeInvalidInput, invalid.Message)
	case errors.Is(err, service.ErrFeatureDisabled):
		WriteError(w, http.StatusConflict, CodeFeatureDisabled, "this feature is switched off")
	case errors.Is(err, service.ErrNotFound):
		WriteError(w, http.StatusNotFound, CodeNotFound, "not found")
	default:
		writeInternal(w, r, err)
	}
}
