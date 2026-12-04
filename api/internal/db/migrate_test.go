package db_test

import (
	"context"
	"os"
	"sync"
	"testing"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/db"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/testutil"
)

func TestMigrate_AppliesOnceAndIsIdempotent(t *testing.T) {
	ctx := context.Background()
	d := testutil.NewDB(t) // already migrated once
	var before int
	if err := d.QueryRowContext(ctx, `SELECT count(*) FROM schema_migrations`).Scan(&before); err != nil {
		t.Fatal(err)
	}
	if before == 0 {
		t.Fatal("expected at least one recorded migration")
	}
	if err := db.Migrate(ctx, d); err != nil {
		t.Fatalf("second Migrate: %v", err)
	}
	var after int
	if err := d.QueryRowContext(ctx, `SELECT count(*) FROM schema_migrations`).Scan(&after); err != nil {
		t.Fatal(err)
	}
	if after != before {
		t.Fatalf("second Migrate changed recorded versions: %d -> %d", before, after)
	}
}

func TestMigrate_ConcurrentCallsDoNotConflict(t *testing.T) {
	ctx := context.Background()
	d := testutil.NewEmptyDB(t)

	var wg sync.WaitGroup
	errs := make([]error, 2)
	for i := range errs {
		wg.Add(1)
		go func() {
			defer wg.Done()
			errs[i] = db.Migrate(ctx, d)
		}()
	}
	wg.Wait()
	for i, err := range errs {
		if err != nil {
			t.Fatalf("goroutine %d: %v", i, err)
		}
	}
	var total, distinct int
	if err := d.QueryRowContext(ctx, `SELECT count(*), count(DISTINCT version) FROM schema_migrations`).Scan(&total, &distinct); err != nil {
		t.Fatal(err)
	}
	files, err := os.ReadDir("migrations")
	if err != nil {
		t.Fatal(err)
	}
	if total != distinct || total != len(files) {
		t.Fatalf("recorded %d rows (%d distinct) for %d migration files", total, distinct, len(files))
	}
}
