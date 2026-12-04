package httpapi

import (
	"errors"
	"net/http"
	"strconv"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/service"
)

type peopleHandlers struct {
	people *service.People
}

type userResponse struct {
	ID                 int64  `json:"id"`
	Role               string `json:"role"`
	Username           string `json:"username"`
	DisplayName        string `json:"display_name"`
	Language           string `json:"language"`
	PocketMoneyAgorot  int64  `json:"pocket_money_agorot"`
	MinSavingAgorot    int64  `json:"min_saving_agorot"`
	Active             bool   `json:"active"`
	MustChangePassword bool   `json:"must_change_password"`
}

func toUserResponse(u service.User) userResponse {
	return userResponse{ID: u.ID, Role: u.Role, Username: u.Username, DisplayName: u.DisplayName,
		Language: u.Language, PocketMoneyAgorot: u.PocketMoneyAgorot, MinSavingAgorot: u.MinSavingAgorot,
		Active: u.Active, MustChangePassword: u.MustChangePassword}
}

// writePeopleError maps service errors to the API's error codes.
func writePeopleError(w http.ResponseWriter, r *http.Request, err error) {
	var invalid service.ErrInvalidInput
	var policyErr service.ErrPolicy
	switch {
	case errors.As(err, &invalid):
		WriteError(w, http.StatusBadRequest, CodeInvalidInput, invalid.Message)
	case errors.As(err, &policyErr):
		rules := make([]string, len(policyErr.Rules))
		for i, r := range policyErr.Rules {
			rules[i] = string(r)
		}
		WriteJSON(w, http.StatusUnprocessableEntity, map[string]any{"error": map[string]any{
			"code": CodePasswordPolicyFailed, "message": "the password does not meet the password policy", "rules": rules}})
	case errors.Is(err, service.ErrWrongCurrentPassword):
		WriteError(w, http.StatusBadRequest, CodeInvalidCredentials, "the current password is wrong")
	case errors.Is(err, service.ErrAccountLocked):
		WriteError(w, http.StatusLocked, CodeAccountLocked, "account is temporarily locked")
	case errors.Is(err, service.ErrUsernameTaken):
		WriteError(w, http.StatusConflict, CodeUsernameTaken, "that username is already taken")
	case errors.Is(err, service.ErrCannotDeactivateSelf):
		WriteError(w, http.StatusConflict, CodeCannotDeactivateSelf, "you cannot deactivate your own account")
	case errors.Is(err, service.ErrLastParent):
		WriteError(w, http.StatusConflict, CodeLastParent, "the last active parent cannot be deactivated")
	case errors.Is(err, service.ErrPasswordUnchanged):
		WriteError(w, http.StatusBadRequest, CodePasswordUnchanged, "new password must differ from the temporary one")
	case errors.Is(err, service.ErrConflict):
		WriteError(w, http.StatusConflict, CodeConflict, err.Error())
	case errors.Is(err, service.ErrNotFound):
		WriteError(w, http.StatusNotFound, CodeNotFound, "not found")
	default:
		writeInternal(w, r, err)
	}
}

func pathID(w http.ResponseWriter, r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id <= 0 {
		WriteError(w, http.StatusNotFound, CodeNotFound, "not found")
		return 0, false
	}
	return id, true
}

// passwordTooLong guards hashing cost; it writes the 400 itself.
func passwordTooLong(w http.ResponseWriter, values ...string) bool {
	for _, v := range values {
		if len(v) > MaxPasswordBytes {
			WriteError(w, http.StatusBadRequest, CodeInvalidInput, "password is too long")
			return true
		}
	}
	return false
}

func (h peopleHandlers) list(w http.ResponseWriter, r *http.Request) {
	users, err := h.people.ListUsers(r.Context())
	if err != nil {
		writePeopleError(w, r, err)
		return
	}
	out := make([]userResponse, len(users))
	for i, u := range users {
		out[i] = toUserResponse(u)
	}
	WriteJSON(w, http.StatusOK, out)
}

func (h peopleHandlers) create(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Role        string `json:"role"`
		Username    string `json:"username"`
		DisplayName string `json:"display_name"`
		Password    string `json:"password"`
	}
	if !DecodeJSON(w, r, &req) || passwordTooLong(w, req.Password) {
		return
	}
	u, err := h.people.CreateUser(r.Context(), PrincipalFrom(r.Context()).UserID, service.NewAccount{
		Role: req.Role, Username: req.Username, DisplayName: req.DisplayName, Password: req.Password})
	if err != nil {
		writePeopleError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusCreated, toUserResponse(u))
}

func (h peopleHandlers) update(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	var req struct {
		DisplayName       *string `json:"display_name"`
		Language          *string `json:"language"`
		PocketMoneyAgorot *int64  `json:"pocket_money_agorot"`
		MinSavingAgorot   *int64  `json:"min_saving_agorot"`
		Active            *bool   `json:"active"`
	}
	if !DecodeJSON(w, r, &req) {
		return
	}
	u, err := h.people.UpdateUser(r.Context(), PrincipalFrom(r.Context()).UserID, id, service.UserPatch{
		DisplayName: req.DisplayName, Language: req.Language, PocketMoneyAgorot: req.PocketMoneyAgorot,
		MinSavingAgorot: req.MinSavingAgorot, Active: req.Active})
	if err != nil {
		writePeopleError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, toUserResponse(u))
}

func (h peopleHandlers) resetPassword(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	var req struct {
		Password string `json:"password"`
	}
	if !DecodeJSON(w, r, &req) || passwordTooLong(w, req.Password) {
		return
	}
	if err := h.people.ResetPassword(r.Context(), PrincipalFrom(r.Context()).UserID, id, req.Password); err != nil {
		writePeopleError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h peopleHandlers) changeOwnPassword(w http.ResponseWriter, r *http.Request) {
	var req struct {
		CurrentPassword string `json:"current_password"`
		NewPassword     string `json:"new_password"`
	}
	if !DecodeJSON(w, r, &req) || passwordTooLong(w, req.CurrentPassword, req.NewPassword) {
		return
	}
	cookie, err := r.Cookie(SessionCookieName)
	if err != nil { // unreachable behind RequireAuth
		WriteError(w, http.StatusUnauthorized, CodeUnauthenticated, "sign in required")
		return
	}
	err = h.people.ChangeOwnPassword(r.Context(), PrincipalFrom(r.Context()).UserID, cookie.Value,
		req.CurrentPassword, req.NewPassword)
	if err != nil {
		writePeopleError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// updateMe accepts only language; DecodeJSON rejects any other field.
func (h peopleHandlers) updateMe(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Language *string `json:"language"`
	}
	if !DecodeJSON(w, r, &req) {
		return
	}
	if req.Language == nil {
		WriteError(w, http.StatusBadRequest, CodeInvalidInput, "language is required")
		return
	}
	if err := h.people.SetOwnLanguage(r.Context(), PrincipalFrom(r.Context()).UserID, *req.Language); err != nil {
		writePeopleError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, map[string]string{"language": *req.Language})
}
