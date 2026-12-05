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

type depositRequestHandlers struct {
	requests *service.DepositRequests
}

// registerDepositRequestsRoutes adds the kid's two writes (ask, cancel), the reads of requests and options,
// and the parent's waiting list, approve and decline.
func registerDepositRequestsRoutes(mux *routeRegistry, deps Deps, scope routeScope) {
	h := depositRequestHandlers{requests: deps.DepositRequests}
	mux.Handle("POST /api/v1/deposit-requests", scope.requireAuth(scope.idempotent(http.HandlerFunc(h.create))))
	mux.Handle("POST /api/v1/deposit-requests/{id}/cancel", scope.requireAuth(http.HandlerFunc(h.cancel)))
	mux.Handle("GET /api/v1/kids/{id}/deposit-requests", scope.requireAuth(http.HandlerFunc(h.listForKid)))
	mux.Handle("GET /api/v1/plans/{id}/deposit-request-options", scope.requireAuth(http.HandlerFunc(h.options)))
	mux.Handle("GET /api/v1/deposit-requests", scope.parentOnly(h.listAll))
	mux.Handle("POST /api/v1/deposit-requests/{id}/approve", scope.requireAuth(RequireParent(scope.idempotent(http.HandlerFunc(h.approve)))))
	mux.Handle("POST /api/v1/deposit-requests/{id}/decline", scope.parentOnly(h.decline))
}

func writeDepositRequestError(w http.ResponseWriter, r *http.Request, err error) {
	var invalid service.ErrInvalidInput
	switch {
	case errors.As(err, &invalid):
		WriteError(w, http.StatusBadRequest, CodeInvalidInput, invalid.Message)
	case errors.Is(err, service.ErrNotParent):
		WriteError(w, http.StatusForbidden, CodeForbidden, "only a parent can decide a deposit request")
	case errors.Is(err, service.ErrCapExceeded):
		WriteError(w, http.StatusConflict, CodeCapExceeded, "this deposit would exceed the plan's deposit cap")
	case errors.Is(err, service.ErrDateOutOfWindow):
		WriteError(w, http.StatusConflict, CodeDateOutOfWindow, "the effective date is outside the allowed window")
	case errors.Is(err, service.ErrRequestForbidden):
		WriteError(w, http.StatusForbidden, CodeForbidden, "only the kid who owns the request can do this")
	case errors.Is(err, service.ErrNotFound):
		WriteError(w, http.StatusNotFound, CodeNotFound, "not found")
	case errors.Is(err, service.ErrFeatureDisabled):
		WriteError(w, http.StatusConflict, CodeFeatureDisabled, "this feature is switched off")
	case errors.Is(err, service.ErrPlanNotActive):
		WriteError(w, http.StatusConflict, CodePlanNotActive, "this plan is not active")
	case errors.Is(err, service.ErrSourceNotAccepted):
		WriteError(w, http.StatusConflict, CodeSourceNotAccepted, "this plan does not accept that deposit source")
	case errors.Is(err, service.ErrRequestExceedsCap):
		WriteError(w, http.StatusConflict, CodeRequestExceedsCap, "this is more than the plan's caps allow")
	case errors.Is(err, service.ErrRequestNotPending):
		WriteError(w, http.StatusConflict, CodeRequestNotPending, "this request is no longer pending")
	default:
		writeInternal(w, r, err)
	}
}

func (h depositRequestHandlers) create(w http.ResponseWriter, r *http.Request) {
	var req struct {
		PlanID int64           `json:"plan_id"`
		Amount json.RawMessage `json:"amount_agorot"`
		Source string          `json:"source"`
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
	if req.PlanID <= 0 {
		WriteError(w, http.StatusBadRequest, CodeInvalidInput, "plan_id must be a positive whole number")
		return
	}
	created, err := h.requests.Create(r.Context(), PrincipalFrom(r.Context()), service.CreateRequestInput{
		PlanID: req.PlanID, Amount: amount, Source: req.Source, Note: req.Note,
	})
	if err != nil {
		writeDepositRequestError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusCreated, created)
}

func (h depositRequestHandlers) cancel(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	cancelled, err := h.requests.Cancel(r.Context(), PrincipalFrom(r.Context()), id)
	if err != nil {
		writeDepositRequestError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, cancelled)
}

func (h depositRequestHandlers) listForKid(w http.ResponseWriter, r *http.Request) {
	kidID, ok := pathID(w, r)
	if !ok {
		return
	}
	filter := service.RequestFilter{Status: r.URL.Query().Get("status")}
	if raw := r.URL.Query().Get("plan_id"); raw != "" {
		planID, err := strconv.ParseInt(raw, 10, 64)
		if err != nil || planID <= 0 {
			WriteError(w, http.StatusBadRequest, CodeInvalidInput, "plan_id must be a positive integer")
			return
		}
		filter.PlanID = &planID
	}
	requests, err := h.requests.ListForKid(r.Context(), PrincipalFrom(r.Context()), kidID, filter)
	if err != nil {
		writeDepositRequestError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, requests)
}

func (h depositRequestHandlers) options(w http.ResponseWriter, r *http.Request) {
	planID, ok := pathID(w, r)
	if !ok {
		return
	}
	options, err := h.requests.Options(r.Context(), PrincipalFrom(r.Context()), planID)
	if err != nil {
		writeDepositRequestError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, options)
}

// positiveIDQuery reads an optional positive integer query value; ok is false after a 400 was written.
func positiveIDQuery(w http.ResponseWriter, r *http.Request, name string) (id *int64, ok bool) {
	raw := r.URL.Query().Get(name)
	if raw == "" {
		return nil, true
	}
	value, err := strconv.ParseInt(raw, 10, 64)
	if err != nil || value <= 0 {
		WriteError(w, http.StatusBadRequest, CodeInvalidInput, name+" must be a positive integer")
		return nil, false
	}
	return &value, true
}

func (h depositRequestHandlers) listAll(w http.ResponseWriter, r *http.Request) {
	filter := service.RequestFilter{Status: r.URL.Query().Get("status")}
	var ok bool
	if filter.KidID, ok = positiveIDQuery(w, r, "kid_id"); !ok {
		return
	}
	if filter.PlanID, ok = positiveIDQuery(w, r, "plan_id"); !ok {
		return
	}
	requests, err := h.requests.List(r.Context(), PrincipalFrom(r.Context()), filter)
	if err != nil {
		writeDepositRequestError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, requests)
}

// approve takes no body fields: the request's own plan, amount and source are deposited. Whatever the body
// holds is ignored.
func (h depositRequestHandlers) approve(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	dryRun := r.URL.Query().Get("dry_run") == "true"
	result, err := h.requests.Approve(r.Context(), PrincipalFrom(r.Context()), id, dryRun)
	if err != nil {
		writeDepositRequestError(w, r, err)
		return
	}
	status := http.StatusCreated
	if dryRun {
		status = http.StatusOK
	}
	WriteJSON(w, status, result)
}

// decline takes an optional body {"reason": "..."}; no body means no reason.
func (h depositRequestHandlers) decline(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, MaxBodyBytes))
	if err != nil {
		WriteError(w, http.StatusBadRequest, CodeInvalidInput, "request body must be valid JSON")
		return
	}
	var req struct {
		Reason string `json:"reason"`
	}
	if len(bytes.TrimSpace(raw)) > 0 {
		r.Body = io.NopCloser(bytes.NewReader(raw))
		if !DecodeJSON(w, r, &req) {
			return
		}
	}
	declined, err := h.requests.Decline(r.Context(), PrincipalFrom(r.Context()), id, req.Reason)
	if err != nil {
		writeDepositRequestError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, declined)
}
