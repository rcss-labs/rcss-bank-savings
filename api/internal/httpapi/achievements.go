package httpapi

import (
	"bytes"
	"encoding/json"
	"errors"
	"net/http"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/rewards"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/service"
)

type achievementHandlers struct {
	achievements *service.Achievements
}

func writeAchievementError(w http.ResponseWriter, r *http.Request, err error) {
	var invalid service.ErrInvalidInput
	switch {
	case errors.As(err, &invalid):
		WriteError(w, http.StatusBadRequest, CodeInvalidInput, invalid.Message)
	case errors.Is(err, service.ErrNotFound):
		WriteError(w, http.StatusNotFound, CodeNotFound, "not found")
	case errors.Is(err, service.ErrAchievementLocked):
		WriteError(w, http.StatusConflict, CodeConflict, service.ErrAchievementLocked.Error())
	default:
		writeInternal(w, r, err)
	}
}

// registerAchievementsRoutes adds the parent-only achievement definition routes.
func registerAchievementsRoutes(mux *routeRegistry, deps Deps, scope routeScope) {
	h := achievementHandlers{achievements: deps.Achievements}
	mux.Handle("GET /api/v1/rewards/achievements", scope.parentOnly(h.list))
	mux.Handle("POST /api/v1/rewards/achievements", scope.requireAuth(RequireParent(scope.idempotent(http.HandlerFunc(h.create)))))
	mux.Handle("PATCH /api/v1/rewards/achievements/{id}", scope.parentOnly(h.update))
	mux.Handle("DELETE /api/v1/rewards/achievements/{id}", scope.parentOnly(h.delete))
	mux.Handle("GET /api/v1/rewards/icons", scope.parentOnly(h.icons))
}

func (h achievementHandlers) list(w http.ResponseWriter, r *http.Request) {
	list, err := h.achievements.List(r.Context())
	if err != nil {
		writeAchievementError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, list)
}

func (h achievementHandlers) icons(w http.ResponseWriter, r *http.Request) {
	WriteJSON(w, http.StatusOK, rewards.Icons())
}

// create decodes over defaults: an absent "active" means on, an absent "hidden" means shown.
func (h achievementHandlers) create(w http.ResponseWriter, r *http.Request) {
	in := service.Achievement{Active: true}
	if !DecodeJSON(w, r, &in) {
		return
	}
	created, err := h.achievements.Create(r.Context(), PrincipalFrom(r.Context()).UserID, in)
	if err != nil {
		writeAchievementError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusCreated, created)
}

// update decodes the partial body over the current row, so absent fields keep their value
// and an explicit null clears a parameter. The merged row is re-validated.
func (h achievementHandlers) update(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	var raw json.RawMessage
	if !DecodeJSON(w, r, &raw) {
		return
	}
	updated, err := h.achievements.Update(r.Context(), PrincipalFrom(r.Context()).UserID, id,
		func(current *service.Achievement) error {
			var sent map[string]json.RawMessage
			if err := json.Unmarshal(raw, &sent); err != nil {
				return service.ErrInvalidInput{Message: "request body must be a valid achievement patch"}
			}
			oldKind := current.Kind
			dec := json.NewDecoder(bytes.NewReader(raw))
			dec.DisallowUnknownFields()
			if err := dec.Decode(current); err != nil {
				return service.ErrInvalidInput{Message: "request body must be a valid achievement patch"}
			}
			// A new kind starts without the old kind's parameters; only ones the patch sent are kept.
			if current.Kind != oldKind {
				if _, ok := sent["threshold_agorot"]; !ok {
					current.Threshold = nil
				}
				if _, ok := sent["multiple_percent"]; !ok {
					current.MultiplePercent = nil
				}
				if _, ok := sent["target_count"]; !ok {
					current.TargetCount = nil
				}
				if _, ok := sent["streak_rule_id"]; !ok {
					current.StreakRuleID = nil
				}
			}
			return nil
		})
	if err != nil {
		writeAchievementError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, updated)
}

func (h achievementHandlers) delete(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	if err := h.achievements.Delete(r.Context(), PrincipalFrom(r.Context()).UserID, id); err != nil {
		writeAchievementError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
