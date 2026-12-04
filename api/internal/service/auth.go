// Package service holds business logic between the HTTP handlers and the store.
package service

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/clock"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/password"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
)

// Shared row types live in store (ruling R2) and are re-exported here.
type User = store.User

const (
	RoleParent = store.RoleParent
	RoleKid    = store.RoleKid

	parentIdleTimeout = 24 * time.Hour
	kidIdleTimeout    = 30 * 24 * time.Hour
)

var (
	ErrInvalidCredentials = errors.New("invalid credentials")
	ErrAccountLocked      = errors.New("account locked")
	ErrUnauthenticated    = errors.New("unauthenticated")
	ErrParentExists       = errors.New("a parent account already exists")
)

// ErrPolicy reports which password rules a candidate password failed.
type ErrPolicy struct {
	Rules []password.Rule
}

func (e ErrPolicy) Error() string {
	names := make([]string, len(e.Rules))
	for i, r := range e.Rules {
		names[i] = string(r)
	}
	return "password does not meet the policy: " + strings.Join(names, ", ")
}

// Principal is the authenticated caller attached to a request.
type Principal struct {
	UserID                 int64
	Role                   string
	PasswordChangeRequired bool
}

// Auth implements sign-in, sessions and lockout.
type Auth struct {
	store *store.Store
	clock clock.Clock
	// dummyHash is verified for unknown or inactive users so every failed
	// sign-in costs the same time.
	dummyHash string
}

func NewAuth(s *store.Store, clk clock.Clock) (*Auth, error) {
	random := make([]byte, 16)
	if _, err := rand.Read(random); err != nil {
		return nil, fmt.Errorf("generating dummy password: %w", err)
	}
	dummy, err := password.Hash(base64.RawURLEncoding.EncodeToString(random))
	if err != nil {
		return nil, fmt.Errorf("hashing dummy password: %w", err)
	}
	return &Auth{store: s, clock: clk, dummyHash: dummy}, nil
}

func hashToken(token string) []byte {
	sum := sha256.Sum256([]byte(token))
	return sum[:]
}

// IdleTimeout is how long a session of this role may go unused before it expires.
func IdleTimeout(role string) time.Duration {
	if role == RoleKid {
		return kidIdleTimeout
	}
	return parentIdleTimeout
}

// Login verifies the credentials and starts a session, returning the raw token.
// The user row is locked for the whole attempt, so parallel guesses against one
// account are checked, counted and locked strictly one after another.
func (a *Auth) Login(ctx context.Context, username, plain string) (string, Principal, error) {
	var (
		token     string
		principal Principal
		outcome   error
	)
	err := a.store.WithLockedUser(ctx, username, func(tx *store.Store, user store.User) error {
		now := a.clock.Now()
		if !user.Active {
			password.Verify(a.dummyHash, plain)
			outcome = ErrInvalidCredentials
			return nil
		}
		policy, err := tx.PolicyForRole(ctx, user.Role)
		if err != nil {
			return err
		}
		if user.LockedUntil != nil && now.Before(*user.LockedUntil) {
			outcome = ErrAccountLocked
			return nil
		}
		if !password.Verify(user.PasswordHash, plain) {
			lockUntil := now.Add(time.Duration(policy.LockMinutes) * time.Minute)
			outcome = ErrInvalidCredentials
			// Commit the failure count even though the sign-in failed.
			return tx.RecordFailedAttempt(ctx, user.ID, policy.MaxFailedAttempts, lockUntil)
		}
		if err := tx.ClearFailedAttempts(ctx, user.ID); err != nil {
			return err
		}

		mustChange := user.MustChangePassword ||
			password.Expired(policy, user.PasswordSetAt, now) ||
			len(password.Check(policy, user.Username, plain)) > 0

		tokenBytes := make([]byte, 32)
		if _, err := rand.Read(tokenBytes); err != nil {
			return fmt.Errorf("generating session token: %w", err)
		}
		token = base64.RawURLEncoding.EncodeToString(tokenBytes)
		if err := tx.CreateSession(ctx, hashToken(token), user.ID, now, mustChange); err != nil {
			return err
		}
		principal = Principal{UserID: user.ID, Role: user.Role, PasswordChangeRequired: mustChange}
		return nil
	})
	if errors.Is(err, store.ErrNotFound) {
		password.Verify(a.dummyHash, plain)
		return "", Principal{}, ErrInvalidCredentials
	}
	if err != nil {
		return "", Principal{}, err
	}
	if outcome != nil {
		return "", Principal{}, outcome
	}
	return token, principal, nil
}

// Authenticate resolves a session token, refreshing its idle timer.
func (a *Auth) Authenticate(ctx context.Context, token string) (Principal, error) {
	if token == "" {
		return Principal{}, ErrUnauthenticated
	}
	hash := hashToken(token)
	sess, err := a.store.SessionByTokenHash(ctx, hash)
	if errors.Is(err, store.ErrNotFound) {
		return Principal{}, ErrUnauthenticated
	}
	if err != nil {
		return Principal{}, err
	}
	now := a.clock.Now()
	if !sess.Active || now.Sub(sess.LastSeenAt) > IdleTimeout(sess.Role) {
		if err := a.store.DeleteSession(ctx, hash); err != nil {
			return Principal{}, err
		}
		return Principal{}, ErrUnauthenticated
	}
	if err := a.store.TouchSession(ctx, hash, now); err != nil {
		return Principal{}, err
	}
	return Principal{UserID: sess.UserID, Role: sess.Role, PasswordChangeRequired: sess.PasswordChangeRequired}, nil
}

func (a *Auth) Logout(ctx context.Context, token string) error {
	if token == "" {
		return nil
	}
	return a.store.DeleteSession(ctx, hashToken(token))
}

// CreateFirstParent creates the initial parent account; it refuses when any parent exists.
func (a *Auth) CreateFirstParent(ctx context.Context, username, displayName, plain string) error {
	policy, err := a.store.PolicyForRole(ctx, RoleParent)
	if err != nil {
		return err
	}
	if rules := password.Check(policy, username, plain); len(rules) > 0 {
		return ErrPolicy{Rules: rules}
	}
	hash, err := password.Hash(plain)
	if err != nil {
		return err
	}
	inserted, err := a.store.InsertUserIfNoRole(ctx, RoleParent, store.NewUser{
		Role: RoleParent, Username: username, DisplayName: displayName,
		PasswordHash: hash, PasswordSetAt: a.clock.Now(),
	})
	if err != nil {
		return err
	}
	if !inserted {
		return ErrParentExists
	}
	return nil
}

// UserByID returns the signed-in user's record (for /auth/me).
func (a *Auth) UserByID(ctx context.Context, id int64) (User, error) {
	return a.store.UserByID(ctx, id)
}
