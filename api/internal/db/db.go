// Package db opens the PostgreSQL connection and applies embedded migrations.
package db

import (
	"context"
	"database/sql"
	"fmt"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/stdlib"
)

// Open connects to PostgreSQL and verifies the connection.
func Open(ctx context.Context, url string) (*sql.DB, error) {
	cfg, err := pgx.ParseConfig(url)
	if err != nil {
		return nil, fmt.Errorf("parse database url: %w", err)
	}
	return OpenConfig(ctx, cfg)
}

// OpenLimited is Open with a server-side limit on every statement, lock waits included.
func OpenLimited(ctx context.Context, url string, statementTimeout time.Duration) (*sql.DB, error) {
	cfg, err := pgx.ParseConfig(url)
	if err != nil {
		return nil, fmt.Errorf("parse database url: %w", err)
	}
	cfg.RuntimeParams["statement_timeout"] = strconv.FormatInt(statementTimeout.Milliseconds(), 10)
	return OpenConfig(ctx, cfg)
}

// OpenConfig is Open for an already-parsed config (used by tests to set search_path).
func OpenConfig(ctx context.Context, cfg *pgx.ConnConfig) (*sql.DB, error) {
	d := stdlib.OpenDB(*cfg)
	if err := d.PingContext(ctx); err != nil {
		d.Close()
		return nil, fmt.Errorf("ping database: %w", err)
	}
	return d, nil
}
