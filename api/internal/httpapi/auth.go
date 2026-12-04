package httpapi

import (
	"errors"
	"net/http"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/service"
)

type authHandlers struct {
	auth         *service.Auth
	cookieSecure bool
}

type loginRequest struct {
	Username string `json:"username"`
	Password string `json:"password"`
}

type meResponse struct {
	ID                     int64  `json:"id"`
	Role                   string `json:"role"`
	Username               string `json:"username"`
	DisplayName            string `json:"display_name"`
	PasswordChangeRequired bool   `json:"password_change_required"`
}

func (h authHandlers) setSessionCookie(w http.ResponseWriter, value string, maxAge int) {
	http.SetCookie(w, &http.Cookie{
		Name: SessionCookieName, Value: value, Path: "/", MaxAge: maxAge,
		HttpOnly: true, SameSite: http.SameSiteStrictMode, Secure: h.cookieSecure,
	})
}

func (h authHandlers) writeMe(w http.ResponseWriter, r *http.Request, status int, p service.Principal) {
	u, err := h.auth.UserByID(r.Context(), p.UserID)
	if err != nil {
		WriteError(w, http.StatusInternalServerError, CodeInternal, "internal error")
		return
	}
	WriteJSON(w, status, meResponse{ID: u.ID, Role: u.Role, Username: u.Username,
		DisplayName: u.DisplayName, PasswordChangeRequired: p.PasswordChangeRequired})
}

func (h authHandlers) login(w http.ResponseWriter, r *http.Request) {
	var req loginRequest
	if !DecodeJSON(w, r, &req) {
		return
	}
	if req.Username == "" || req.Password == "" {
		WriteError(w, http.StatusBadRequest, CodeInvalidInput, "username and password are required")
		return
	}
	if len(req.Password) > MaxPasswordBytes {
		WriteError(w, http.StatusBadRequest, CodeInvalidInput, "password is too long")
		return
	}
	token, p, err := h.auth.Login(r.Context(), req.Username, req.Password)
	switch {
	case errors.Is(err, service.ErrInvalidCredentials):
		WriteError(w, http.StatusUnauthorized, CodeInvalidCredentials, "wrong username or password")
	case errors.Is(err, service.ErrAccountLocked):
		WriteError(w, http.StatusLocked, CodeAccountLocked, "account is temporarily locked")
	case err != nil:
		WriteError(w, http.StatusInternalServerError, CodeInternal, "internal error")
	default:
		h.setSessionCookie(w, token, 0)
		h.writeMe(w, r, http.StatusOK, p)
	}
}

func (h authHandlers) logout(w http.ResponseWriter, r *http.Request) {
	if c, err := r.Cookie(SessionCookieName); err == nil {
		if err := h.auth.Logout(r.Context(), c.Value); err != nil {
			WriteError(w, http.StatusInternalServerError, CodeInternal, "internal error")
			return
		}
	}
	h.setSessionCookie(w, "", -1)
	w.WriteHeader(http.StatusNoContent)
}

func (h authHandlers) me(w http.ResponseWriter, r *http.Request) {
	h.writeMe(w, r, http.StatusOK, PrincipalFrom(r.Context()))
}
