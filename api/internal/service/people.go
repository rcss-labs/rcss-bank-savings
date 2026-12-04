package service

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5/pgconn"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/audit"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/clock"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/password"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
)

var (
	ErrNotFound             = store.ErrNotFound
	ErrConflict             = errors.New("conflict")
	ErrWrongCurrentPassword = errors.New("current password is wrong")

	ErrUsernameTaken        = errors.New("that username is already taken")
	ErrCannotDeactivateSelf = errors.New("you cannot deactivate your own account")
	ErrLastParent           = errors.New("the last active parent cannot be deactivated")
	ErrPasswordUnchanged    = errors.New("new password must differ from the temporary one")
)

// ErrInvalidInput carries a message safe to show the caller.
type ErrInvalidInput struct{ Message string }

func (e ErrInvalidInput) Error() string { return e.Message }

// conflict wraps ErrConflict with a caller-facing explanation.
func conflict(message string) error { return fmt.Errorf("%w: %s", ErrConflict, message) }

const (
	maxUsernameLength    = 64
	maxDisplayNameLength = 100
	uniqueViolationCode  = "23505"
)

func validLanguage(language string) bool { return language == "he" || language == "en" }

func validRole(role string) bool { return role == RoleParent || role == RoleKid }

// People manages accounts, passwords and password policies.
type People struct {
	store *store.Store
	clock clock.Clock
}

func NewPeople(s *store.Store, clk clock.Clock) *People { return &People{store: s, clock: clk} }

func (p *People) ListUsers(ctx context.Context) ([]User, error) { return p.store.ListUsers(ctx) }

// NewAccount is the input to CreateUser.
type NewAccount struct {
	Role        string
	Username    string
	DisplayName string
	Password    string
}

// CreateUser adds an account with a temporary password the user must replace.
func (p *People) CreateUser(ctx context.Context, actorID int64, in NewAccount) (User, error) {
	in.Username = strings.TrimSpace(in.Username)
	in.DisplayName = strings.TrimSpace(in.DisplayName)
	switch {
	case !validRole(in.Role):
		return User{}, ErrInvalidInput{"role must be parent or kid"}
	case in.Username == "" || utf8.RuneCountInString(in.Username) > maxUsernameLength:
		return User{}, ErrInvalidInput{"username must be 1 to 64 characters"}
	case in.DisplayName == "" || utf8.RuneCountInString(in.DisplayName) > maxDisplayNameLength:
		return User{}, ErrInvalidInput{"display name must be 1 to 100 characters"}
	}
	policy, err := p.store.PolicyForRole(ctx, in.Role)
	if err != nil {
		return User{}, err
	}
	if rules := password.Check(policy, in.Username, in.Password); len(rules) > 0 {
		return User{}, ErrPolicy{Rules: rules}
	}
	hash, err := password.Hash(in.Password)
	if err != nil {
		return User{}, err
	}

	var id int64
	err = p.store.InTx(ctx, func(tx *store.Store) error {
		var err error
		id, err = tx.InsertUser(ctx, store.NewUser{
			Role: in.Role, Username: in.Username, DisplayName: in.DisplayName,
			PasswordHash: hash, PasswordSetAt: p.clock.Now(), MustChangePassword: true,
		})
		if err != nil {
			return err
		}
		return audit.Record(ctx, tx.Tx(), actorID, "user.create", "user", id,
			map[string]any{"role": in.Role, "username": in.Username, "display_name": in.DisplayName})
	})
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == uniqueViolationCode {
		return User{}, ErrUsernameTaken
	}
	if err != nil {
		return User{}, err
	}
	return p.store.UserByID(ctx, id)
}

// UserPatch lists the settings a parent may change; nil fields are left alone.
type UserPatch struct {
	DisplayName       *string
	Language          *string
	PocketMoneyAgorot *int64
	MinSavingAgorot   *int64
	Active            *bool
}

// UpdateUser applies a patch. The actor and target rows are locked, and so are all
// active parents when someone is being deactivated, so two parents cannot remove
// each other at the same moment and leave nobody able to sign in.
func (p *People) UpdateUser(ctx context.Context, actorID, id int64, patch UserPatch) (User, error) {
	if patch == (UserPatch{}) {
		return User{}, ErrInvalidInput{"nothing to update"}
	}
	var updated User
	err := p.store.InTx(ctx, func(tx *store.Store) error {
		deactivating := patch.Active != nil && !*patch.Active
		if deactivating && id == actorID {
			return ErrCannotDeactivateSelf
		}
		// Lock {actor, target} plus, when deactivating, every active parent, all in one
		// id-ordered statement. The audit insert below needs a key lock on the actor row, so
		// the actor must be in the set or two parents editing each other can deadlock.
		toLock := []int64{actorID, id}
		if deactivating {
			parentIDs, err := tx.ActiveParentIDs(ctx)
			if err != nil {
				return err
			}
			toLock = append(toLock, parentIDs...)
		}
		locked, err := tx.LockUsers(ctx, toLock)
		if err != nil {
			return err
		}
		user, ok := locked[id]
		if !ok {
			return ErrNotFound
		}
		if deactivating && user.Role == RoleParent && user.Active {
			activeParents := 0
			for _, candidate := range locked {
				if candidate.Role == RoleParent && candidate.Active {
					activeParents++
				}
			}
			if activeParents <= 1 {
				return ErrLastParent
			}
		}
		changes := map[string]any{}
		if patch.DisplayName != nil {
			name := strings.TrimSpace(*patch.DisplayName)
			if name == "" || utf8.RuneCountInString(name) > maxDisplayNameLength {
				return ErrInvalidInput{"display name must be 1 to 100 characters"}
			}
			user.DisplayName = name
			changes["display_name"] = name
		}
		if patch.Language != nil {
			if !validLanguage(*patch.Language) {
				return ErrInvalidInput{"language must be he or en"}
			}
			user.Language = *patch.Language
			changes["language"] = *patch.Language
		}
		if patch.PocketMoneyAgorot != nil {
			user.PocketMoneyAgorot = *patch.PocketMoneyAgorot
			changes["pocket_money_agorot"] = *patch.PocketMoneyAgorot
		}
		if patch.MinSavingAgorot != nil {
			user.MinSavingAgorot = *patch.MinSavingAgorot
			changes["min_saving_agorot"] = *patch.MinSavingAgorot
		}
		if user.PocketMoneyAgorot < 0 || user.MinSavingAgorot < 0 {
			return ErrInvalidInput{"amounts cannot be negative"}
		}
		if user.MinSavingAgorot > user.PocketMoneyAgorot {
			return ErrInvalidInput{"minimum saving cannot exceed pocket money"}
		}
		if patch.Active != nil {
			user.Active = *patch.Active
			changes["active"] = *patch.Active
		}
		if err := tx.UpdateUserSettings(ctx, user); err != nil {
			return err
		}
		if !user.Active {
			if err := tx.DeleteUserSessions(ctx, id, nil); err != nil {
				return err
			}
		}
		updated = user
		return audit.Record(ctx, tx.Tx(), actorID, "user.update", "user", id, changes)
	})
	return updated, err
}

// ResetPassword sets a temporary password chosen by a parent and ends all of
// the user's sessions.
func (p *People) ResetPassword(ctx context.Context, actorID, id int64, plain string) error {
	if id == actorID {
		return ErrInvalidInput{"use change password to change your own password"}
	}
	target, err := p.store.UserByID(ctx, id)
	if err != nil {
		return err
	}
	policy, err := p.store.PolicyForRole(ctx, target.Role)
	if err != nil {
		return err
	}
	if rules := password.Check(policy, target.Username, plain); len(rules) > 0 {
		return ErrPolicy{Rules: rules}
	}
	hash, err := password.Hash(plain)
	if err != nil {
		return err
	}
	return p.store.InTx(ctx, func(tx *store.Store) error {
		// Actor and target in one id-ordered statement (the audit insert needs the actor row).
		locked, err := tx.LockUsers(ctx, []int64{actorID, id})
		if err != nil {
			return err
		}
		if _, ok := locked[id]; !ok {
			return ErrNotFound
		}
		if err := tx.SetPassword(ctx, id, hash, p.clock.Now(), true); err != nil {
			return err
		}
		if err := tx.DeleteUserSessions(ctx, id, nil); err != nil {
			return err
		}
		return audit.Record(ctx, tx.Tx(), actorID, "user.password_reset", "user", id, nil)
	})
}

// ChangeOwnPassword verifies the current password, applies the policy, ends the
// user's other sessions and clears the flag on the session identified by token.
// A wrong current password counts as a failed sign-in attempt so a stolen
// session cannot be used to guess the password without limit.
func (p *People) ChangeOwnPassword(ctx context.Context, userID int64, token, current, next string) error {
	currentHash := hashToken(token)
	// The user row stays locked from the lockout check to the commit, so parallel guesses are
	// checked, counted and locked strictly one after another (as in Auth.Login).
	var outcome error
	err := p.store.InTx(ctx, func(tx *store.Store) error {
		user, err := tx.UserForUpdate(ctx, userID)
		if err != nil {
			return err
		}
		policy, err := tx.PolicyForRole(ctx, user.Role)
		if err != nil {
			return err
		}
		now := p.clock.Now()
		if user.LockedUntil != nil && now.Before(*user.LockedUntil) {
			outcome = ErrAccountLocked
			return nil
		}
		if !password.Verify(user.PasswordHash, current) {
			lockUntil := now.Add(time.Duration(policy.LockMinutes) * time.Minute)
			outcome = ErrWrongCurrentPassword
			// Commit the failure count even though the change was refused.
			return tx.RecordFailedAttempt(ctx, userID, policy.MaxFailedAttempts, lockUntil)
		}
		if user.MustChangePassword && next == current {
			outcome = ErrPasswordUnchanged
			return nil
		}
		if rules := password.Check(policy, user.Username, next); len(rules) > 0 {
			outcome = ErrPolicy{Rules: rules}
			return nil
		}
		hash, err := password.Hash(next)
		if err != nil {
			return err
		}
		if err := tx.SetPassword(ctx, userID, hash, now, false); err != nil {
			return err
		}
		if err := tx.DeleteUserSessions(ctx, userID, currentHash); err != nil {
			return err
		}
		if err := tx.ClearSessionPasswordFlag(ctx, currentHash); err != nil {
			return err
		}
		return audit.Record(ctx, tx.Tx(), userID, "user.password_change", "user", userID, nil)
	})
	if err != nil {
		return err
	}
	return outcome
}

// SetOwnLanguage changes the caller's display language.
func (p *People) SetOwnLanguage(ctx context.Context, userID int64, language string) error {
	if !validLanguage(language) {
		return ErrInvalidInput{"language must be he or en"}
	}
	return p.store.InTx(ctx, func(tx *store.Store) error {
		if err := tx.SetLanguage(ctx, userID, language); err != nil {
			return err
		}
		return audit.Record(ctx, tx.Tx(), userID, "user.language_change", "user", userID, map[string]any{"language": language})
	})
}

// PolicyFor returns the stored policy for a role.
func (p *People) PolicyFor(ctx context.Context, role string) (password.Policy, error) {
	if !validRole(role) {
		return password.Policy{}, ErrNotFound
	}
	return p.store.PolicyForRole(ctx, role)
}

// SavePolicy validates and stores a role's policy. Existing sessions are left
// alone; non-compliant passwords are caught at next sign-in.
func (p *People) SavePolicy(ctx context.Context, actorID int64, role string, policy password.Policy) error {
	if !validRole(role) {
		return ErrNotFound
	}
	if err := password.ValidatePolicy(policy); err != nil {
		return ErrInvalidInput{err.Error()}
	}
	return p.store.InTx(ctx, func(tx *store.Store) error {
		if err := tx.SavePolicy(ctx, role, policy); err != nil {
			return err
		}
		return audit.Record(ctx, tx.Tx(), actorID, "password_policy.update", "password_policy", 0,
			map[string]any{"role": role, "policy": policy})
	})
}
