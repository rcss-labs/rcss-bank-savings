package service_test

import (
	"context"
	"errors"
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
