// Package testutil holds helpers shared by tests.
package testutil

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"os"
	"testing"

	"github.com/jackc/pgx/v5"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/db"
)

// NewDB returns a connection pool bound to a fresh, migrated, uniquely named schema.
// The schema is dropped at cleanup. The test is skipped when TEST_DATABASE_URL is unset.
func NewDB(t *testing.T) *sql.DB {
	t.Helper()
	d := NewEmptyDB(t)
	if err := db.Migrate(context.Background(), d); err != nil {
		t.Fatalf("migrate test schema: %v", err)
	}
	return d
}

// NewEmptyDB is NewDB without running migrations.
func NewEmptyDB(t *testing.T) *sql.DB {
	t.Helper()
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL is not set; run `make test` to start the test database")
	}
	ctx := context.Background()

	suffix := make([]byte, 6)
	if _, err := rand.Read(suffix); err != nil {
		t.Fatal(err)
	}
	schema := "t_" + hex.EncodeToString(suffix)

	admin, err := db.Open(ctx, url)
	if err != nil {
		t.Fatalf("open test database: %v", err)
	}
	if _, err := admin.ExecContext(ctx, `CREATE SCHEMA `+schema); err != nil {
		admin.Close()
		t.Fatalf("create schema: %v", err)
	}

	// search_path as a startup parameter applies to every pooled connection.
	cfg, err := pgx.ParseConfig(url)
	if err != nil {
		t.Fatal(err)
	}
	cfg.RuntimeParams["search_path"] = schema
	d, err := db.OpenConfig(ctx, cfg)
	if err != nil {
		t.Fatalf("open schema-bound pool: %v", err)
	}

	t.Cleanup(func() {
		d.Close()
		if _, err := admin.ExecContext(context.Background(), `DROP SCHEMA `+schema+` CASCADE`); err != nil {
			t.Errorf("drop schema %s: %v", schema, err)
		}
		admin.Close()
	})
	return d
}
