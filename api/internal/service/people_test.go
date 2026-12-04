package service_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/password"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/service"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/testutil"
)

const parentPassword = "Parent-pass-123!"

// While one transaction holds the active-parent locks, a deactivation must wait;
// once the first commits, the second must see the new state and be refused.
func TestUpdateUser_DeactivationWaitsForParentLocksThenRefuses(t *testing.T) {
	api := testutil.NewAPI(t)
	dad := api.SeedParent("dad", parentPassword)
	mom := api.SeedParent("mom", parentPassword)
	people := service.NewPeople(api.Store, api.Clock)
	ctx := context.Background()
	inactive := false

	done := make(chan error, 1)
	err := api.Store.InTx(ctx, func(tx *store.Store) error {
		if _, err := tx.LockActiveParents(ctx); err != nil {
			return err
		}
		go func() {
			_, err := people.UpdateUser(ctx, dad.UserID, mom.UserID, service.UserPatch{Active: &inactive})
			done <- err
		}()
		select {
		case err := <-done:
			t.Errorf("second deactivation did not wait for the lock (err=%v)", err)
		case <-time.After(300 * time.Millisecond):
		}
		u, err := tx.UserForUpdate(ctx, dad.UserID)
		if err != nil {
			return err
		}
		u.Active = false
		return tx.UpdateUserSettings(ctx, u)
	})
	if err != nil {
		t.Fatal(err)
	}
	select {
	case err := <-done:
		if !errors.Is(err, service.ErrConflict) {
			t.Fatalf("second deactivation err = %v, want ErrConflict", err)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("second deactivation never finished")
	}
}

// A password change waits for the user row, so a reset that commits first wins: the change then
// sees the new hash, refuses the old current password and leaves the reset password in place.
func TestChangeOwnPassword_WaitsForConcurrentResetAndDoesNotOverwriteIt(t *testing.T) {
	api := testutil.NewAPI(t)
	api.SeedParent("dad", parentPassword)
	kid := api.SeedKid("noa", "kidpass123")
	people := service.NewPeople(api.Store, api.Clock)
	ctx := context.Background()

	done := make(chan error, 1)
	err := api.Store.InTx(ctx, func(tx *store.Store) error {
		if _, err := tx.UserForUpdate(ctx, kid.UserID); err != nil {
			return err
		}
		go func() {
			done <- people.ChangeOwnPassword(ctx, kid.UserID, "tok", "kidpass123", "brand-new-pass-9")
		}()
		time.Sleep(300 * time.Millisecond)
		hash, err := password.Hash("reset-pass-777")
		if err != nil {
			return err
		}
		return tx.SetPassword(ctx, kid.UserID, hash, api.Clock.Now(), true)
	})
	if err != nil {
		t.Fatal(err)
	}
	if err := <-done; !errors.Is(err, service.ErrWrongCurrentPassword) {
		t.Fatalf("err = %v, want ErrWrongCurrentPassword", err)
	}
	user, err := api.Store.UserByID(ctx, kid.UserID)
	if err != nil {
		t.Fatal(err)
	}
	if !password.Verify(user.PasswordHash, "reset-pass-777") {
		t.Fatal("the reset password was overwritten")
	}
}
