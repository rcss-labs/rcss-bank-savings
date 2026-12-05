package httpapi

import (
	"errors"
	"net/http"
	"strconv"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/service"
)

type insightHandlers struct {
	insights *service.Insights
}

// registerInsightsRoutes adds the read-only forecast, simulation and earnings routes. A parent or
// the owning kid may call them; nothing is saved.
func registerInsightsRoutes(mux *routeRegistry, deps Deps, scope routeScope) {
	h := insightHandlers{insights: deps.Insights}
	mux.Handle("GET /api/v1/plans/{id}/forecast", scope.requireAuth(http.HandlerFunc(h.forecast)))
	mux.Handle("GET /api/v1/plans/{id}/simulation", scope.requireAuth(http.HandlerFunc(h.simulation)))
	mux.Handle("GET /api/v1/kids/{id}/earnings", scope.requireAuth(http.HandlerFunc(h.earnings)))
}

func writeInsightError(w http.ResponseWriter, r *http.Request, err error) {
	var invalid service.ErrInvalidInput
	var unavailable service.ErrInsightUnavailable
	switch {
	case errors.As(err, &invalid):
		WriteError(w, http.StatusBadRequest, CodeInvalidInput, invalid.Message)
	case errors.As(err, &unavailable):
		WriteError(w, http.StatusConflict, CodeConflict, unavailable.Message)
	case errors.Is(err, service.ErrFeatureDisabled):
		WriteError(w, http.StatusConflict, CodeFeatureDisabled, "this feature is switched off")
	case errors.Is(err, service.ErrNotFound):
		WriteError(w, http.StatusNotFound, CodeNotFound, "not found")
	default:
		writeInternal(w, r, err)
	}
}

func (h insightHandlers) forecast(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	view, err := h.insights.Forecast(r.Context(), PrincipalFrom(r.Context()), id)
	if err != nil {
		writeInsightError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, view)
}

func (h insightHandlers) simulation(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	query := r.URL.Query()
	deposit, depositOK := bareInteger(query.Get("monthly_deposit_agorot"))
	months, monthsOK := bareInteger(query.Get("months"))
	if !depositOK || !monthsOK {
		WriteError(w, http.StatusBadRequest, CodeInvalidInput, "monthly_deposit_agorot and months must be whole numbers")
		return
	}
	view, err := h.insights.Simulate(r.Context(), PrincipalFrom(r.Context()), id, money.Agorot(deposit), int(min(months, 1<<31-1)))
	if err != nil {
		writeInsightError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, view)
}

func (h insightHandlers) earnings(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	view, err := h.insights.Earnings(r.Context(), PrincipalFrom(r.Context()), id)
	if err != nil {
		writeInsightError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, view)
}

// bareInteger accepts only digits: no sign, decimal point, exponent or spaces.
func bareInteger(raw string) (int64, bool) {
	if raw == "" || len(raw) > 18 {
		return 0, false
	}
	for _, char := range raw {
		if char < '0' || char > '9' {
			return 0, false
		}
	}
	value, err := strconv.ParseInt(raw, 10, 64)
	return value, err == nil
}
