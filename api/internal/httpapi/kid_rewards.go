package httpapi

import (
	"errors"
	"net/http"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/service"
)

// registerKidRewardsRoutes adds the kid's rewards view: a parent reads any kid, a kid only their own.
func registerKidRewardsRoutes(mux *routeRegistry, deps Deps, scope routeScope) {
	h := kidRewardsHandler{views: deps.RewardViews}
	mux.Handle("GET /api/v1/kids/{id}/rewards", scope.requireAuth(http.HandlerFunc(h.get)))
}

type kidRewardsHandler struct {
	views *service.RewardViews
}

func (h kidRewardsHandler) get(w http.ResponseWriter, r *http.Request) {
	kidID, ok := pathID(w, r)
	if !ok {
		return
	}
	rewards, err := h.views.ForKid(r.Context(), PrincipalFrom(r.Context()), kidID)
	if err != nil {
		writeKidRewardsError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, rewards)
}

func writeKidRewardsError(w http.ResponseWriter, r *http.Request, err error) {
	if errors.Is(err, service.ErrNotFound) {
		WriteError(w, http.StatusNotFound, CodeNotFound, "not found")
		return
	}
	writeInternal(w, r, err)
}
