package httpapi

import (
	"errors"
	"net/http"
	"regexp"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/service"
)

type recapHandlers struct {
	recaps *service.Recaps
}

func writeRecapError(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, service.ErrNotFound):
		WriteError(w, http.StatusNotFound, CodeNotFound, "not found")
	case errors.Is(err, service.ErrRecapForbidden):
		WriteError(w, http.StatusForbidden, CodeForbidden, "only the kid can mark a recap as seen")
	default:
		writeInternal(w, r, err)
	}
}

// registerRecapsRoutes adds the recap routes: a parent or the kid reads, only the kid marks one seen.
func registerRecapsRoutes(mux *routeRegistry, deps Deps, scope routeScope) {
	h := recapHandlers{recaps: deps.Recaps}
	mux.Handle("GET /api/v1/kids/{id}/recaps", scope.requireAuth(http.HandlerFunc(h.list)))
	mux.Handle("POST /api/v1/kids/{id}/recaps/{month}/seen", scope.requireAuth(http.HandlerFunc(h.markSeen)))
}

func (h recapHandlers) list(w http.ResponseWriter, r *http.Request) {
	kidID, ok := pathID(w, r)
	if !ok {
		return
	}
	recaps, err := h.recaps.List(r.Context(), PrincipalFrom(r.Context()), kidID)
	if err != nil {
		writeRecapError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, recaps)
}

var recapMonthFormat = regexp.MustCompile(`^\d{4}-\d{2}$`)

func (h recapHandlers) markSeen(w http.ResponseWriter, r *http.Request) {
	kidID, ok := pathID(w, r)
	if !ok {
		return
	}
	month, ok := parseRecapMonth(r.PathValue("month"))
	if !ok {
		WriteError(w, http.StatusBadRequest, CodeInvalidInput, "month must look like 2026-06")
		return
	}
	if err := h.recaps.MarkSeen(r.Context(), PrincipalFrom(r.Context()), kidID, month); err != nil {
		writeRecapError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func parseRecapMonth(raw string) (calendar.Date, bool) {
	if !recapMonthFormat.MatchString(raw) {
		return calendar.Date{}, false
	}
	parsed, err := time.Parse("2006-01", raw)
	if err != nil {
		return calendar.Date{}, false
	}
	return calendar.Date{Year: parsed.Year(), Month: parsed.Month(), Day: 1}, true
}
