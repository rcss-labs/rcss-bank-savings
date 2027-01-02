package httpapi

import (
	"errors"
	"net/http"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/service"
)

type streakRuleHandlers struct {
	rules *service.StreakRules
}

// registerStreakRulesRoutes adds the parent-only streak rule routes.
func registerStreakRulesRoutes(mux *routeRegistry, deps Deps, scope routeScope) {
	h := streakRuleHandlers{rules: deps.StreakRules}
	mux.Handle("GET /api/v1/rewards/streak-rules", scope.parentOnly(h.list))
	mux.Handle("POST /api/v1/rewards/streak-rules", scope.requireAuth(RequireParent(scope.idempotent(http.HandlerFunc(h.create)))))
	mux.Handle("PATCH /api/v1/rewards/streak-rules/{id}", scope.parentOnly(h.update))
	mux.Handle("DELETE /api/v1/rewards/streak-rules/{id}", scope.parentOnly(h.delete))
}

func writeStreakRuleError(w http.ResponseWriter, r *http.Request, err error) {
	var invalid service.ErrInvalidInput
	var tooLow service.ErrStreakAmountTooLow
	switch {
	case errors.As(err, &invalid):
		WriteError(w, http.StatusBadRequest, CodeInvalidInput, invalid.Message)
	case errors.As(err, &tooLow):
		WriteError(w, http.StatusConflict, CodeStreakAmountTooLow, tooLow.Message)
	case errors.Is(err, service.ErrNotFound):
		WriteError(w, http.StatusNotFound, CodeNotFound, "not found")
	default:
		writeInternal(w, r, err)
	}
}

func (h streakRuleHandlers) list(w http.ResponseWriter, r *http.Request) {
	rules, err := h.rules.List(r.Context())
	if err != nil {
		writeStreakRuleError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, rules)
}

func (h streakRuleHandlers) create(w http.ResponseWriter, r *http.Request) {
	in := service.StreakRuleInput{Active: true}
	if !DecodeJSON(w, r, &in) {
		return
	}
	rule, err := h.rules.Create(r.Context(), PrincipalFrom(r.Context()).UserID, in)
	if err != nil {
		writeStreakRuleError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusCreated, rule)
}

func (h streakRuleHandlers) update(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	var patch service.StreakRulePatch
	if !DecodeJSON(w, r, &patch) {
		return
	}
	rule, err := h.rules.Update(r.Context(), PrincipalFrom(r.Context()).UserID, id, patch)
	if err != nil {
		writeStreakRuleError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, rule)
}

func (h streakRuleHandlers) delete(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	if err := h.rules.Delete(r.Context(), PrincipalFrom(r.Context()).UserID, id); err != nil {
		writeStreakRuleError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
