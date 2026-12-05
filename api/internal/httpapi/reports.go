package httpapi

import (
	"errors"
	"net/http"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/service"
)

type reportHandlers struct {
	reports *service.Reports
}

func writeReportError(w http.ResponseWriter, r *http.Request, err error) {
	if errors.Is(err, service.ErrNotFound) {
		WriteError(w, http.StatusNotFound, CodeNotFound, "not found")
		return
	}
	writeInternal(w, r, err)
}

// home is for kids only; a parent has no home screen.
func (h reportHandlers) home(w http.ResponseWriter, r *http.Request) {
	principal := PrincipalFrom(r.Context())
	if principal.Role != service.RoleKid {
		WriteError(w, http.StatusForbidden, CodeForbidden, "kids only")
		return
	}
	home, err := h.reports.Home(r.Context(), principal.UserID)
	if err != nil {
		writeReportError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, home)
}

func (h reportHandlers) series(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	series, err := h.reports.Series(r.Context(), PrincipalFrom(r.Context()), id)
	if err != nil {
		writeReportError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, series)
}

func (h reportHandlers) overview(w http.ResponseWriter, r *http.Request) {
	overview, err := h.reports.Overview(r.Context())
	if err != nil {
		writeReportError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, overview)
}

func (h reportHandlers) liability(w http.ResponseWriter, r *http.Request) {
	liability, err := h.reports.Liability(r.Context())
	if err != nil {
		writeReportError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, liability)
}

func (h reportHandlers) summary(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	summary, err := h.reports.Summary(r.Context(), PrincipalFrom(r.Context()), id)
	if err != nil {
		writeReportError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, summary)
}

// kidHome is a parent's view of a kid's home screen.
func (h reportHandlers) kidHome(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	home, err := h.reports.KidHome(r.Context(), id)
	if err != nil {
		writeReportError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, home)
}
