package httpapi

import (
	"bytes"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/service"
)

type planHandlers struct {
	plans *service.Plans
}

func writePlanError(w http.ResponseWriter, r *http.Request, err error) {
	var invalid service.ErrInvalidInput
	switch {
	case errors.As(err, &invalid):
		WriteError(w, http.StatusBadRequest, CodeInvalidInput, invalid.Message)
	case errors.Is(err, service.ErrPlanTypeNotOffered):
		WriteError(w, http.StatusConflict, CodePlanTypeNotOffered, "this plan type is not offered")
	case errors.Is(err, service.ErrPlanNotActive):
		WriteError(w, http.StatusConflict, CodePlanNotActive, "this plan is not active")
	case errors.Is(err, service.ErrNotFound):
		WriteError(w, http.StatusNotFound, CodeNotFound, "not found")
	default:
		writeInternal(w, r, err)
	}
}

func (h planHandlers) list(w http.ResponseWriter, r *http.Request) {
	var kidID *int64
	if raw := r.URL.Query().Get("kid_id"); raw != "" {
		id, err := strconv.ParseInt(raw, 10, 64)
		if err != nil || id <= 0 {
			WriteError(w, http.StatusBadRequest, CodeInvalidInput, "kid_id must be a positive integer")
			return
		}
		kidID = &id
	}
	plans, err := h.plans.List(r.Context(), PrincipalFrom(r.Context()), kidID)
	if err != nil {
		writePlanError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, plans)
}

func (h planHandlers) get(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	plan, err := h.plans.Get(r.Context(), PrincipalFrom(r.Context()), id)
	if err != nil {
		writePlanError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, plan)
}

func (h planHandlers) open(w http.ResponseWriter, r *http.Request) {
	var req struct {
		KidID         int64           `json:"kid_id"`
		PlanTypeID    int64           `json:"plan_type_id"`
		Name          string          `json:"name"`
		GoalName      *string         `json:"goal_name"`
		GoalAmount    *money.Agorot   `json:"goal_amount_agorot"`
		Emblem        *string         `json:"emblem"`
		TermOverrides json.RawMessage `json:"term_overrides"`
	}
	if !DecodeJSON(w, r, &req) {
		return
	}
	in := service.OpenPlanInput{
		KidID: req.KidID, PlanTypeID: req.PlanTypeID, Name: req.Name,
		GoalName: req.GoalName, GoalAmount: req.GoalAmount, Emblem: req.Emblem,
	}
	// Overrides are decoded over a copy of the plan type's terms, so an absent
	// field keeps the type's value and an explicit null clears a cap. A JSON
	// null for the whole object (or an absent key) means no overrides.
	if len(req.TermOverrides) > 0 && !bytes.Equal(bytes.TrimSpace(req.TermOverrides), []byte("null")) {
		in.ApplyOverrides = func(terms *service.Terms) error {
			dec := json.NewDecoder(bytes.NewReader(req.TermOverrides))
			dec.DisallowUnknownFields()
			if err := dec.Decode(terms); err != nil {
				return service.ErrInvalidInput{Message: "term_overrides must be a valid set of plan terms"}
			}
			return nil
		}
	}
	plan, err := h.plans.Open(r.Context(), PrincipalFrom(r.Context()), in)
	if err != nil {
		writePlanError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusCreated, plan)
}

// update accepts only name, goal_name and goal_amount_agorot; DecodeJSON rejects
// every other field (terms, status, dates) as invalid_input.
func (h planHandlers) update(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	var req struct {
		Name       *string       `json:"name"`
		GoalName   *string       `json:"goal_name"`
		GoalAmount *money.Agorot `json:"goal_amount_agorot"`
	}
	if !DecodeJSON(w, r, &req) {
		return
	}
	plan, err := h.plans.UpdateDetails(r.Context(), PrincipalFrom(r.Context()), id,
		service.PlanPatch{Name: req.Name, GoalName: req.GoalName, GoalAmount: req.GoalAmount})
	if err != nil {
		writePlanError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, plan)
}

// setEmblem is open to kids, so the request struct holds the stamp and nothing else.
func (h planHandlers) setEmblem(w http.ResponseWriter, r *http.Request) {
	// Not pathID: this route answers a bad id with 400, not 404.
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id <= 0 {
		WriteError(w, http.StatusBadRequest, CodeInvalidInput, "id must be a positive integer")
		return
	}
	var req struct {
		Emblem *string `json:"emblem"`
	}
	if !DecodeJSON(w, r, &req) {
		return
	}
	plan, err := h.plans.SetEmblem(r.Context(), PrincipalFrom(r.Context()), id, req.Emblem)
	if err != nil {
		writePlanError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, plan)
}
