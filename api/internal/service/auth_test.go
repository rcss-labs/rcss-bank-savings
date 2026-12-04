package service_test

import (
	"context"
	"errors"
	"sync"
	"testing"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/password"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/service"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/testutil"
)

func TestCreateFirstParent_RefusesWhenParentExists(t *testing.T) {
	api := testutil.NewAPI(t)
	ctx := context.Background()
	if err := api.Auth.CreateFirstParent(ctx, "dad", "Dad", "Parent-pass-123!"); err != nil {
		t.Fatal(err)
	}
	err := api.Auth.CreateFirstParent(ctx, "mom", "Mom", "Parent-pass-456!")
	if !errors.Is(err, service.ErrParentExists) {
		t.Fatalf("err = %v", err)
	}
	// The created parent can sign in and is not flagged.
	token, p, err := api.Auth.Login(ctx, "dad", "Parent-pass-123!")
	if err != nil || token == "" || p.Role != "parent" || p.PasswordChangeRequired {
		t.Fatalf("login: %v %+v", err, p)
	}
}

func TestCreateFirstParent_EnforcesPolicy(t *testing.T) {
	api := testutil.NewAPI(t)
	err := api.Auth.CreateFirstParent(context.Background(), "dad", "Dad", "short")
	var pe service.ErrPolicy
	if !errors.As(err, &pe) || len(pe.Rules) == 0 {
		t.Fatalf("err = %v", err)
	}
	found := false
	for _, r := range pe.Rules {
		found = found || r == password.RuleMinLength
	}
	if !found {
		t.Fatalf("rules = %v", pe.Rules)
	}
	var n int
	if err := api.DB.QueryRow(`SELECT count(*) FROM users`).Scan(&n); err != nil || n != 0 {
		t.Fatalf("user created despite policy failure: %d %v", n, err)
	}
}

func TestCreateFirstParent_ConcurrentRunsCreateOnlyOne(t *testing.T) {
	api := testutil.NewAPI(t)
	errs := make(chan error, 2)
	var wg sync.WaitGroup
	for _, name := range []string{"dad", "mom"} {
		wg.Add(1)
		go func() {
			defer wg.Done()
			errs <- api.Auth.CreateFirstParent(context.Background(), name, name, "Parent-pass-123!")
		}()
	}
	wg.Wait()
	close(errs)
	created := 0
	for err := range errs {
		if err == nil {
			created++
		} else if !errors.Is(err, service.ErrParentExists) {
			t.Fatalf("unexpected error: %v", err)
		}
	}
	var n int
	if err := api.DB.QueryRow(`SELECT count(*) FROM users WHERE role = 'parent'`).Scan(&n); err != nil {
		t.Fatal(err)
	}
	if created != 1 || n != 1 {
		t.Fatalf("created=%d parents=%d, want 1 and 1", created, n)
	}
}
