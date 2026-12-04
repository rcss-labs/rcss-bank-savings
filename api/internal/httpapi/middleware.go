package httpapi

import (
	"context"
	"errors"
	"mime"
	"net/http"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/service"
)

// SessionCookieName is the cookie that carries the session token.
const SessionCookieName = "bank_session"

// Authenticator resolves a session token; *service.Auth satisfies it.
type Authenticator interface {
	Authenticate(ctx context.Context, token string) (service.Principal, error)
}

type principalKey struct{}

// PrincipalFrom returns the principal stored by RequireAuth; a missing principal
// yields the zero value (unreachable behind RequireAuth).
func PrincipalFrom(ctx context.Context) service.Principal {
	p, _ := ctx.Value(principalKey{}).(service.Principal)
	return p
}

// routes a session flagged password_change_required may still call.
var flaggedSessionAllowed = map[string]bool{
	"GET /api/v1/auth/me":      true,
	"POST /api/v1/auth/logout": true,
	"POST /api/v1/me/password": true,
	// the forced-change form must be able to show the rules
	"GET /api/v1/security/password-policy": true,
}

// RequireAuth rejects requests without a valid session, attaches the Principal, and
// re-sends the session cookie with a fresh lifetime so it slides with the idle timer.
func RequireAuth(auth Authenticator, cookieSecure bool) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			cookie, err := r.Cookie(SessionCookieName)
			if err != nil {
				WriteError(w, http.StatusUnauthorized, CodeUnauthenticated, "sign in required")
				return
			}
			p, err := auth.Authenticate(r.Context(), cookie.Value)
			if errors.Is(err, service.ErrUnauthenticated) {
				WriteError(w, http.StatusUnauthorized, CodeUnauthenticated, "sign in required")
				return
			}
			if err != nil {
				writeInternal(w, r, err)
				return
			}
			writeSessionCookie(w, cookie.Value, sessionMaxAge(p.Role), cookieSecure)
			if p.PasswordChangeRequired && !flaggedSessionAllowed[r.Method+" "+r.URL.Path] {
				WriteError(w, http.StatusForbidden, CodePasswordChangeNeeded, "you must choose a new password first")
				return
			}
			next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), principalKey{}, p)))
		})
	}
}

// RequireParent must be used inside RequireAuth.
func RequireParent(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if PrincipalFrom(r.Context()).Role != service.RoleParent {
			WriteError(w, http.StatusForbidden, CodeForbidden, "parents only")
			return
		}
		next.ServeHTTP(w, r)
	})
}

// RequireJSONForWrites is a CSRF guard: any request that may change state must be
// application/json, which a cross-site form cannot send.
func RequireJSONForWrites(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet, http.MethodHead, http.MethodOptions:
		default:
			mt, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
			if err != nil || mt != "application/json" {
				WriteError(w, http.StatusBadRequest, CodeInvalidInput, "Content-Type must be application/json")
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}
