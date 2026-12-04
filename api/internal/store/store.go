// Package store holds the SQL access layer. Row types shared with the service
// package are defined here and aliased there.
package store

import (
	"context"
	"database/sql"
)

// dbtx is satisfied by both *sql.DB and *sql.Tx.
type dbtx interface {
	ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error)
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
	QueryContext(ctx context.Context, query string, args ...any) (*sql.Rows, error)
}

// Store wraps the database handle (or an open transaction) used by every query.
type Store struct {
	db  dbtx
	sql *sql.DB // nil for a transaction-bound Store
	tx  *sql.Tx // set for a transaction-bound Store
}

func New(db *sql.DB) *Store { return &Store{db: db, sql: db} }

// Tx returns the open transaction of a transaction-bound Store (nil otherwise),
// for helpers such as audit.Record that write inside the caller's transaction.
func (s *Store) Tx() *sql.Tx { return s.tx }

// InTx runs fn with a Store bound to a new transaction; it commits when fn returns nil.
func (s *Store) InTx(ctx context.Context, fn func(tx *Store) error) error {
	tx, err := s.sql.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := fn(&Store{db: tx, tx: tx}); err != nil {
		return err
	}
	return tx.Commit()
}

// NewTx wraps an existing transaction in a Store (used by audit.Record).
func NewTx(tx *sql.Tx) *Store { return &Store{db: tx, tx: tx} }

// DB returns the query handle (the pool, or the transaction for a transaction-bound Store).
func (s *Store) DB() Querier { return s.db }
