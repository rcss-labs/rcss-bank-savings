package httpapi

import (
	"bytes"
	"encoding/json"
	"errors"
	"net/http"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/service"
)

type planTypeHandlers struct {
	planTypes *service.PlanTypes
}

func writePlanTypeError(w http.ResponseWriter, err error) {
	var invalid service.ErrInvalidInput
	switch {
	case errors.As(err, &invalid):
		WriteError(w, http.StatusBadRequest, CodeInvalidInput, invalid.Message)
	case errors.Is(err, service.ErrNotFound):
		WriteError(w, http.StatusNotFound, CodeNotFound, "not found")
	default:
		WriteError(w, http.StatusInternalServerError, CodeInternal, "internal error")
	}
}

func (h planTypeHandlers) list(w http.ResponseWriter, r *http.Request) {
	types, err := h.planTypes.List(r.Context())
	if err != nil {
		writePlanTypeError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, types)
}

func (h planTypeHandlers) get(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	pt, err := h.planTypes.Get(r.Context(), id)
	if err != nil {
		writePlanTypeError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, pt)
}

func (h planTypeHandlers) create(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Name        string `json:"name"`
		Description string `json:"description"`
		Offered     *bool  `json:"offered"`
		service.Terms
	}
	if !DecodeJSON(w, r, &req) {
		return
	}
	in := service.PlanType{Name: req.Name, Description: req.Description, Offered: true, Terms: req.Terms}
	if req.Offered != nil {
		in.Offered = *req.Offered
	}
	pt, err := h.planTypes.Create(r.Context(), PrincipalFrom(r.Context()).UserID, in)
	if err != nil {
		writePlanTypeError(w, err)
		return
	}
	WriteJSON(w, http.StatusCreated, pt)
}

// update decodes the partial body over the current row, so absent fields keep
// their value and an explicit null clears a cap. The merged row is re-validated.
func (h planTypeHandlers) update(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	var raw json.RawMessage
	if !DecodeJSON(w, r, &raw) {
		return
	}
	pt, err := h.planTypes.Update(r.Context(), PrincipalFrom(r.Context()).UserID, id,
		func(current *service.PlanType) error {
			dec := json.NewDecoder(bytes.NewReader(raw))
			dec.DisallowUnknownFields()
			if err := dec.Decode(current); err != nil {
				return service.ErrInvalidInput{Message: "request body must be a valid plan type patch"}
			}
			return nil
		})
	if err != nil {
		writePlanTypeError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, pt)
}
