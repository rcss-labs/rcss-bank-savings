package httpapi

import (
	"context"
	"database/sql"
	"net/http"
	"time"
)

// Pinger is satisfied by the SQLPinger adapter; tests supply a fake.
type Pinger interface {
	Ping(ctx context.Context) error
}

// SQLPinger adapts *sql.DB to Pinger.
func SQLPinger(db *sql.DB) Pinger { return sqlPinger{db} }

type sqlPinger struct{ db *sql.DB }

func (p sqlPinger) Ping(ctx context.Context) error { return p.db.PingContext(ctx) }

func healthHandler(db Pinger) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()
		if err := db.Ping(ctx); err != nil {
			WriteError(w, http.StatusServiceUnavailable, CodeInternal, "database unavailable")
			return
		}
		WriteJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	}
}
