// Package httpapi holds the HTTP router, handlers and JSON helpers.
package httpapi

import (
	"encoding/json"
	"log"
	"net/http"
)

// Error codes returned in {"error":{"code":...}} bodies.
const (
	CodeInvalidInput         = "invalid_input"
	CodeInvalidCredentials   = "invalid_credentials"
	CodeAccountLocked        = "account_locked"
	CodePasswordChangeNeeded = "password_change_required"
	CodePasswordPolicyFailed = "password_policy_failed"
	CodeUnauthenticated      = "unauthenticated"
	CodeForbidden            = "forbidden"
	CodeNotFound             = "not_found"
	CodeConflict             = "conflict"
	CodePlanNotActive        = "plan_not_active"
	CodePlanLocked           = "plan_locked"
	CodeSourceNotAccepted    = "source_not_accepted"
	CodeCapExceeded          = "cap_exceeded"
	CodeDateOutOfWindow      = "date_out_of_window"
	CodeNegativeBalance      = "negative_balance"
	CodeNotReversible        = "not_reversible"
	CodeAlreadyReversed      = "already_reversed"
	CodePlanTypeNotOffered   = "plan_type_not_offered"
	CodeNothingToRollOver    = "nothing_to_roll_over"
	CodeUsernameTaken        = "username_taken"
	CodeCannotDeactivateSelf = "cannot_deactivate_self"
	CodeLastParent           = "last_parent"
	CodePasswordUnchanged    = "password_unchanged"
	CodeIdempotencyKeyReused = "idempotency_key_reused"
	CodeRequestInProgress    = "request_in_progress"
	CodeFeatureDisabled      = "feature_disabled"
	CodeAwardNotWaiting      = "award_not_waiting"
	CodeAlreadyAwarded       = "already_awarded"
	CodeStreakAmountTooLow   = "streak_amount_too_low"
	CodeRequestNotPending    = "request_not_pending"
	CodeRequestExceedsCap    = "request_exceeds_cap"
	CodeInternal             = "internal"
)

type errorBody struct {
	Error errorDetail `json:"error"`
}

type errorDetail struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}

func WriteJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func WriteError(w http.ResponseWriter, status int, code string, message string) {
	WriteJSON(w, status, errorBody{Error: errorDetail{Code: code, Message: message}})
}

// writeInternal logs an unexpected failure (method, path and cause only; never the request body)
// and answers 500 with a generic message.
func writeInternal(w http.ResponseWriter, r *http.Request, err error) {
	log.Printf("internal error: %s %s: %v", r.Method, r.URL.Path, err)
	WriteError(w, http.StatusInternalServerError, CodeInternal, "internal error")
}
