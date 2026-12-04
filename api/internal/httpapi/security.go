package httpapi

import (
	"net/http"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/password"
)

type policyResponse struct {
	Role              string `json:"role"`
	MinLength         int    `json:"min_length"`
	RequireLower      bool   `json:"require_lower"`
	RequireUpper      bool   `json:"require_upper"`
	RequireDigit      bool   `json:"require_digit"`
	RequireSymbol     bool   `json:"require_symbol"`
	AllowUsername     bool   `json:"allow_username"`
	ExpiryDays        int    `json:"expiry_days"`
	MaxFailedAttempts int    `json:"max_failed_attempts"`
	LockMinutes       int    `json:"lock_minutes"`
}

func toPolicyResponse(role string, p password.Policy) policyResponse {
	return policyResponse{Role: role, MinLength: p.MinLength, RequireLower: p.RequireLower,
		RequireUpper: p.RequireUpper, RequireDigit: p.RequireDigit, RequireSymbol: p.RequireSymbol,
		AllowUsername: p.AllowUsername, ExpiryDays: p.ExpiryDays,
		MaxFailedAttempts: p.MaxFailedAttempts, LockMinutes: p.LockMinutes}
}

func (h peopleHandlers) listPolicies(w http.ResponseWriter, r *http.Request) {
	out := make([]policyResponse, 0, 2)
	for _, role := range []string{"parent", "kid"} {
		p, err := h.people.PolicyFor(r.Context(), role)
		if err != nil {
			writePeopleError(w, r, err)
			return
		}
		out = append(out, toPolicyResponse(role, p))
	}
	WriteJSON(w, http.StatusOK, out)
}

func (h peopleHandlers) ownPolicy(w http.ResponseWriter, r *http.Request) {
	role := PrincipalFrom(r.Context()).Role
	p, err := h.people.PolicyFor(r.Context(), role)
	if err != nil {
		writePeopleError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, toPolicyResponse(role, p))
}

func (h peopleHandlers) savePolicy(w http.ResponseWriter, r *http.Request) {
	role := r.PathValue("role")
	// Every field is required so a partial body cannot silently switch rules off.
	var req struct {
		MinLength         *int  `json:"min_length"`
		RequireLower      *bool `json:"require_lower"`
		RequireUpper      *bool `json:"require_upper"`
		RequireDigit      *bool `json:"require_digit"`
		RequireSymbol     *bool `json:"require_symbol"`
		AllowUsername     *bool `json:"allow_username"`
		ExpiryDays        *int  `json:"expiry_days"`
		MaxFailedAttempts *int  `json:"max_failed_attempts"`
		LockMinutes       *int  `json:"lock_minutes"`
	}
	if !DecodeJSON(w, r, &req) {
		return
	}
	if req.MinLength == nil || req.RequireLower == nil || req.RequireUpper == nil || req.RequireDigit == nil ||
		req.RequireSymbol == nil || req.AllowUsername == nil || req.ExpiryDays == nil ||
		req.MaxFailedAttempts == nil || req.LockMinutes == nil {
		WriteError(w, http.StatusBadRequest, CodeInvalidInput, "every policy field is required")
		return
	}
	policy := password.Policy{
		MinLength: *req.MinLength, RequireLower: *req.RequireLower, RequireUpper: *req.RequireUpper,
		RequireDigit: *req.RequireDigit, RequireSymbol: *req.RequireSymbol, AllowUsername: *req.AllowUsername,
		ExpiryDays: *req.ExpiryDays, MaxFailedAttempts: *req.MaxFailedAttempts, LockMinutes: *req.LockMinutes,
	}
	if err := h.people.SavePolicy(r.Context(), PrincipalFrom(r.Context()).UserID, role, policy); err != nil {
		writePeopleError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, toPolicyResponse(role, policy))
}
