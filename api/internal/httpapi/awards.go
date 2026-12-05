package httpapi

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/service"
)

type awardHandlers struct {
	awards *service.Awards
}

func writeAwardError(w http.ResponseWriter, r *http.Request, err error) {
	var invalid service.ErrInvalidInput
	switch {
	case errors.As(err, &invalid):
		WriteError(w, http.StatusBadRequest, CodeInvalidInput, invalid.Message)
	case errors.Is(err, service.ErrNotFound):
		WriteError(w, http.StatusNotFound, CodeNotFound, "not found")
	case errors.Is(err, service.ErrAwardNotWaiting):
		WriteError(w, http.StatusConflict, CodeAwardNotWaiting, "this award is not waiting for a decision")
	case errors.Is(err, service.ErrPlanNotActive):
		WriteError(w, http.StatusConflict, CodePlanNotActive, "this plan cannot receive the bonus")
	default:
		writeInternal(w, r, err)
	}
}

// registerAwardsRoutes adds the parent-only award routes and the manual bonus, which is a money POST.
func registerAwardsRoutes(mux *routeRegistry, deps Deps, scope routeScope) {
	h := awardHandlers{awards: deps.Awards}
	mux.Handle("GET /api/v1/rewards/awards", scope.parentOnly(h.list))
	mux.Handle("POST /api/v1/rewards/awards/{id}/approve", scope.parentOnly(h.approve))
	mux.Handle("POST /api/v1/rewards/awards/{id}/decline", scope.parentOnly(h.decline))
	mux.Handle("POST /api/v1/plans/{id}/bonuses", scope.requireAuth(RequireParent(scope.idempotent(http.HandlerFunc(h.manualBonus)))))
}

func (h awardHandlers) list(w http.ResponseWriter, r *http.Request) {
	filter := service.AwardFilter{Status: r.URL.Query().Get("status")}
	if raw := r.URL.Query().Get("kid_id"); raw != "" {
		id, err := strconv.ParseInt(raw, 10, 64)
		if err != nil || id <= 0 {
			WriteError(w, http.StatusBadRequest, CodeInvalidInput, "kid_id must be a positive integer")
			return
		}
		filter.KidID = &id
	}
	awards, err := h.awards.List(r.Context(), filter)
	if err != nil {
		writeAwardError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, awards)
}

// approve takes an optional body {"plan_id": …}; an empty body means "the award's own plan".
func (h awardHandlers) approve(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	var req struct {
		PlanID *int64 `json:"plan_id"`
	}
	raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, MaxBodyBytes))
	if err != nil {
		WriteError(w, http.StatusBadRequest, CodeInvalidInput, "request body must be valid JSON")
		return
	}
	if len(bytes.TrimSpace(raw)) > 0 {
		dec := json.NewDecoder(bytes.NewReader(raw))
		dec.DisallowUnknownFields()
		if err := dec.Decode(&req); err != nil || (req.PlanID != nil && *req.PlanID <= 0) {
			WriteError(w, http.StatusBadRequest, CodeInvalidInput, "plan_id must be a positive whole number")
			return
		}
	}
	award, err := h.awards.Approve(r.Context(), PrincipalFrom(r.Context()), id, req.PlanID)
	if err != nil {
		writeAwardError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, award)
}

func (h awardHandlers) decline(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	award, err := h.awards.Decline(r.Context(), PrincipalFrom(r.Context()), id)
	if err != nil {
		writeAwardError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, award)
}

// manualBonus pays a parent's own bonus into the plan: 201 when recorded, 200 for a dry run.
func (h awardHandlers) manualBonus(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	var req struct {
		Amount json.RawMessage `json:"amount_agorot"`
		Note   string          `json:"note"`
	}
	if !DecodeJSON(w, r, &req) {
		return
	}
	amount, ok := parseWholeAgorot(req.Amount)
	if !ok {
		WriteError(w, http.StatusBadRequest, CodeInvalidInput, "amount_agorot must be a whole number of agorot")
		return
	}
	dryRun := r.URL.Query().Get("dry_run") == "true"
	result, err := h.awards.ManualBonus(r.Context(), PrincipalFrom(r.Context()), service.ManualBonusInput{
		PlanID: id, Amount: amount, Note: req.Note, DryRun: dryRun,
	})
	if err != nil {
		writeAwardError(w, r, err)
		return
	}
	status := http.StatusCreated
	if dryRun {
		status = http.StatusOK
	}
	WriteJSON(w, status, result)
}
