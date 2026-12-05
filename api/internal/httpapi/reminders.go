package httpapi

import (
	"errors"
	"net/http"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/service"
)

type reminderHandlers struct {
	reminders *service.Reminders
}

// registerRemindersRoutes adds the reminder route: a parent, or the kid themselves, reads it.
func registerRemindersRoutes(mux *routeRegistry, deps Deps, scope routeScope) {
	h := reminderHandlers{reminders: deps.Reminders}
	mux.Handle("GET /api/v1/kids/{id}/reminder", scope.requireAuth(http.HandlerFunc(h.get)))
}

func (h reminderHandlers) get(w http.ResponseWriter, r *http.Request) {
	kidID, ok := pathID(w, r)
	if !ok {
		return
	}
	view, err := h.reminders.ForKid(r.Context(), PrincipalFrom(r.Context()), kidID)
	if errors.Is(err, service.ErrNotFound) {
		WriteError(w, http.StatusNotFound, CodeNotFound, "not found")
		return
	}
	if err != nil {
		writeInternal(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, view)
}
