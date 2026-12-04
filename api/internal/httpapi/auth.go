package httpapi

import (
	"errors"
	"net/http"
	"time"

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
	Language               string `json:"language"`
	PasswordChangeRequired bool   `json:"password_change_required"`
}

// writeSessionCookie sets the session cookie; maxAge is in seconds, and a negative value clears it.
func writeSessionCookie(w http.ResponseWriter, value string, maxAge int, cookieSecure bool) {
	http.SetCookie(w, &http.Cookie{
		Name: SessionCookieName, Value: value, Path: "/", MaxAge: maxAge,
		HttpOnly: true, SameSite: http.SameSiteStrictMode, Secure: cookieSecure,
	})
}

// sessionMaxAge is the cookie lifetime in seconds: the role's idle timeout, so the
// browser forgets the session when the server would expire it.
func sessionMaxAge(role string) int {
	return int(service.IdleTimeout(role) / time.Second)
}

func (h authHandlers) writeMe(w http.ResponseWriter, r *http.Request, status int, p service.Principal) {
	u, err := h.auth.UserByID(r.Context(), p.UserID)
	if err != nil {
		writeInternal(w, r, err)
		return
	}
	WriteJSON(w, status, meResponse{ID: u.ID, Role: u.Role, Username: u.Username,
		DisplayName: u.DisplayName, Language: u.Language, PasswordChangeRequired: p.PasswordChangeRequired})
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
		writeInternal(w, r, err)
	default:
		writeSessionCookie(w, token, sessionMaxAge(p.Role), h.cookieSecure)
		h.writeMe(w, r, http.StatusOK, p)
	}
}

func (h authHandlers) logout(w http.ResponseWriter, r *http.Request) {
	if c, err := r.Cookie(SessionCookieName); err == nil {
		if err := h.auth.Logout(r.Context(), c.Value); err != nil {
			writeInternal(w, r, err)
			return
		}
	}
	// RequireAuth already re-sent the live cookie on this request; drop it so the
	// clearing cookie is the only bank_session Set-Cookie in the response.
	w.Header().Del("Set-Cookie")
	writeSessionCookie(w, "", -1, h.cookieSecure)
	w.WriteHeader(http.StatusNoContent)
}

func (h authHandlers) me(w http.ResponseWriter, r *http.Request) {
	h.writeMe(w, r, http.StatusOK, PrincipalFrom(r.Context()))
}
