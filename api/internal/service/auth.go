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

func idleTimeout(role string) time.Duration {
	if role == RoleKid {
		return kidIdleTimeout
	}
	return parentIdleTimeout
}

// Login verifies the credentials and starts a session, returning the raw token.
func (a *Auth) Login(ctx context.Context, username, plain string) (string, Principal, error) {
	now := a.clock.Now()

	user, err := a.store.UserByUsername(ctx, username)
	if errors.Is(err, store.ErrNotFound) || (err == nil && !user.Active) {
		password.Verify(a.dummyHash, plain)
		return "", Principal{}, ErrInvalidCredentials
	}
	if err != nil {
		return "", Principal{}, err
	}

	policy, err := a.store.PolicyForRole(ctx, user.Role)
	if err != nil {
		return "", Principal{}, err
	}
	if user.LockedUntil != nil && now.Before(*user.LockedUntil) {
		return "", Principal{}, ErrAccountLocked
	}

	if !password.Verify(user.PasswordHash, plain) {
		lockUntil := now.Add(time.Duration(policy.LockMinutes) * time.Minute)
		if err := a.store.RecordFailedAttempt(ctx, user.ID, policy.MaxFailedAttempts, lockUntil); err != nil {
			return "", Principal{}, err
		}
		return "", Principal{}, ErrInvalidCredentials
	}
	if err := a.store.ClearFailedAttempts(ctx, user.ID); err != nil {
		return "", Principal{}, err
	}

	mustChange := user.MustChangePassword ||
		password.Expired(policy, user.PasswordSetAt, now) ||
		len(password.Check(policy, user.Username, plain)) > 0

	tokenBytes := make([]byte, 32)
	if _, err := rand.Read(tokenBytes); err != nil {
		return "", Principal{}, fmt.Errorf("generating session token: %w", err)
	}
	token := base64.RawURLEncoding.EncodeToString(tokenBytes)
	if err := a.store.CreateSession(ctx, hashToken(token), user.ID, now, mustChange); err != nil {
		return "", Principal{}, err
	}
	return token, Principal{UserID: user.ID, Role: user.Role, PasswordChangeRequired: mustChange}, nil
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
	if !sess.Active || now.Sub(sess.LastSeenAt) > idleTimeout(sess.Role) {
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
	n, err := a.store.CountUsersWithRole(ctx, RoleParent)
	if err != nil {
		return err
	}
	if n > 0 {
		return ErrParentExists
	}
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
	_, err = a.store.InsertUser(ctx, store.NewUser{
		Role: RoleParent, Username: username, DisplayName: displayName,
		PasswordHash: hash, PasswordSetAt: a.clock.Now(),
	})
	return err
}

// UserByID returns the signed-in user's record (for /auth/me).
func (a *Auth) UserByID(ctx context.Context, id int64) (User, error) {
	return a.store.UserByID(ctx, id)
}
