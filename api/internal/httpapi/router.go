package httpapi

import (
	"net/http"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/service"
)

// Deps are the collaborators handlers need.
type Deps struct {
	Auth         *service.Auth
	CookieSecure bool
}

func NewRouter(db Pinger, deps Deps) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/v1/health", healthHandler(db))

	if deps.Auth != nil {
		auth := authHandlers{auth: deps.Auth, cookieSecure: deps.CookieSecure}
		requireAuth := RequireAuth(deps.Auth)
		mux.HandleFunc("POST /api/v1/auth/login", auth.login)
		mux.Handle("POST /api/v1/auth/logout", requireAuth(http.HandlerFunc(auth.logout)))
		mux.Handle("GET /api/v1/auth/me", requireAuth(http.HandlerFunc(auth.me)))
	}
	return RequireJSONForWrites(mux)
}
