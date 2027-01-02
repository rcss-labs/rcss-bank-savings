package httpapi

import (
	"bytes"
	"encoding/json"
	"errors"
	"net/http"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/service"
)

type challengeHandlers struct {
	challenges *service.Challenges
}

func writeChallengeError(w http.ResponseWriter, r *http.Request, err error) {
	var invalid service.ErrInvalidInput
	switch {
	case errors.As(err, &invalid):
		WriteError(w, http.StatusBadRequest, CodeInvalidInput, invalid.Message)
	case errors.Is(err, service.ErrNotFound):
		WriteError(w, http.StatusNotFound, CodeNotFound, "not found")
	case errors.Is(err, service.ErrChallengeTermsLocked), errors.Is(err, service.ErrChallengeNotCompletable):
		WriteError(w, http.StatusConflict, CodeConflict, err.Error())
	case errors.Is(err, service.ErrFeatureDisabled):
		WriteError(w, http.StatusConflict, CodeFeatureDisabled, "this feature is switched off")
	case errors.Is(err, service.ErrAlreadyAwarded):
		WriteError(w, http.StatusConflict, CodeAlreadyAwarded, err.Error())
	default:
		writeInternal(w, r, err)
	}
}

// registerChallengesRoutes adds the parent-only challenge definition routes.
func registerChallengesRoutes(mux *routeRegistry, deps Deps, scope routeScope) {
	h := challengeHandlers{challenges: deps.Challenges}
	mux.Handle("GET /api/v1/rewards/challenges", scope.parentOnly(h.list))
	mux.Handle("POST /api/v1/rewards/challenges", scope.requireAuth(RequireParent(scope.idempotent(http.HandlerFunc(h.create)))))
	mux.Handle("PATCH /api/v1/rewards/challenges/{id}", scope.parentOnly(h.update))
	mux.Handle("DELETE /api/v1/rewards/challenges/{id}", scope.parentOnly(h.remove))
	mux.Handle("POST /api/v1/rewards/challenges/{id}/completions", scope.parentOnly(h.complete))
}

func (h challengeHandlers) list(w http.ResponseWriter, r *http.Request) {
	challenges, err := h.challenges.List(r.Context())
	if err != nil {
		writeChallengeError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, challenges)
}

func (h challengeHandlers) create(w http.ResponseWriter, r *http.Request) {
	in := service.Challenge{Active: true} // active unless the body says otherwise
	if !DecodeJSON(w, r, &in) {
		return
	}
	created, err := h.challenges.Create(r.Context(), PrincipalFrom(r.Context()).UserID, in)
	if err != nil {
		writeChallengeError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusCreated, created)
}

// update decodes the partial body over the current row, so absent fields keep their value and an
// explicit null clears an optional one. The merged row is re-validated.
func (h challengeHandlers) update(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	var raw json.RawMessage
	if !DecodeJSON(w, r, &raw) {
		return
	}
	updated, err := h.challenges.Update(r.Context(), PrincipalFrom(r.Context()).UserID, id,
		func(current *service.Challenge) error {
			dec := json.NewDecoder(bytes.NewReader(raw))
			dec.DisallowUnknownFields()
			if err := dec.Decode(current); err != nil {
				return service.ErrInvalidInput{Message: "request body must be a valid challenge patch"}
			}
			return nil
		})
	if err != nil {
		writeChallengeError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, updated)
}

func (h challengeHandlers) remove(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	if err := h.challenges.Delete(r.Context(), PrincipalFrom(r.Context()).UserID, id); err != nil {
		writeChallengeError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// complete marks a parent_decides challenge done for one kid and answers with the award as it stands.
func (h challengeHandlers) complete(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	var in struct {
		KidID int64 `json:"kid_id"`
	}
	if !DecodeJSON(w, r, &in) {
		return
	}
	if in.KidID <= 0 {
		WriteError(w, http.StatusBadRequest, CodeInvalidInput, "kid_id is required")
		return
	}
	award, err := h.challenges.MarkCompleted(r.Context(), PrincipalFrom(r.Context()), id, in.KidID)
	if err != nil {
		writeChallengeError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusCreated, award)
}
