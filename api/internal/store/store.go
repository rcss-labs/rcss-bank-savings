// Package store holds the SQL access layer. Row types shared with the service
// package are defined here and aliased there.
package store

import "database/sql"

// Store wraps the database handle used by every query in this package.
type Store struct {
	db *sql.DB
}

func New(db *sql.DB) *Store { return &Store{db: db} }
