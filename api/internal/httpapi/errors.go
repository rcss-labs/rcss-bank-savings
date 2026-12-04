// Package httpapi holds the HTTP router, handlers and JSON helpers.
package httpapi

import (
	"encoding/json"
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
