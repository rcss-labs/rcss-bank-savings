package store

import (
	"context"
	"database/sql"
	"errors"
	"time"
)

// ErrNotFound is returned when a looked-up row does not exist.
var ErrNotFound = errors.New("not found")

const (
	RoleParent = "parent"
	RoleKid    = "kid"
)

// User is a row of the users table (only the columns auth needs).
type User struct {
	ID                 int64
	Role               string
	Username           string
	DisplayName        string
	PasswordHash       string
	PasswordSetAt      time.Time
	MustChangePassword bool
	Active             bool
	FailedAttempts     int
	LockedUntil        *time.Time
}

// NewUser holds the columns needed to insert a user.
type NewUser struct {
	Role               string
	Username           string
	DisplayName        string
	PasswordHash       string
	PasswordSetAt      time.Time
	MustChangePassword bool
}

const userColumns = `id, role, username, display_name, password_hash, password_set_at,
	must_change_password, active, failed_attempts, locked_until`

func scanUser(row *sql.Row) (User, error) {
	var u User
	var locked sql.NullTime
	err := row.Scan(&u.ID, &u.Role, &u.Username, &u.DisplayName, &u.PasswordHash, &u.PasswordSetAt,
		&u.MustChangePassword, &u.Active, &u.FailedAttempts, &locked)
	if errors.Is(err, sql.ErrNoRows) {
		return User{}, ErrNotFound
	}
	if err != nil {
		return User{}, err
	}
	if locked.Valid {
		t := locked.Time
		u.LockedUntil = &t
	}
	return u, nil
}

// UserByUsername matches case-insensitively (the unique index is on lower(username)).
func (s *Store) UserByUsername(ctx context.Context, username string) (User, error) {
	return scanUser(s.db.QueryRowContext(ctx,
		`SELECT `+userColumns+` FROM users WHERE lower(username) = lower($1)`, username))
}

func (s *Store) UserByID(ctx context.Context, id int64) (User, error) {
	return scanUser(s.db.QueryRowContext(ctx, `SELECT `+userColumns+` FROM users WHERE id = $1`, id))
}

func (s *Store) InsertUser(ctx context.Context, u NewUser) (int64, error) {
	var id int64
	err := s.db.QueryRowContext(ctx,
		`INSERT INTO users (role, username, display_name, password_hash, password_set_at, must_change_password)
		 VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
		u.Role, u.Username, u.DisplayName, u.PasswordHash, u.PasswordSetAt, u.MustChangePassword).Scan(&id)
	return id, err
}

// CountUsersWithRole is used to refuse create-parent when a parent already exists.
func (s *Store) CountUsersWithRole(ctx context.Context, role string) (int, error) {
	var n int
	err := s.db.QueryRowContext(ctx, `SELECT count(*) FROM users WHERE role = $1`, role).Scan(&n)
	return n, err
}

// RecordFailedAttempt adds one failed attempt atomically. When the count reaches
// maxAttempts the account is locked until lockUntil and the count resets to zero.
func (s *Store) RecordFailedAttempt(ctx context.Context, userID int64, maxAttempts int, lockUntil time.Time) error {
	_, err := s.db.ExecContext(ctx,
		`UPDATE users SET
		   failed_attempts = CASE WHEN failed_attempts + 1 >= $2 THEN 0 ELSE failed_attempts + 1 END,
		   locked_until    = CASE WHEN failed_attempts + 1 >= $2 THEN $3::timestamptz ELSE locked_until END
		 WHERE id = $1`, userID, maxAttempts, lockUntil)
	return err
}

// ClearFailedAttempts resets the counter and any expired lock after a successful sign-in.
func (s *Store) ClearFailedAttempts(ctx context.Context, userID int64) error {
	_, err := s.db.ExecContext(ctx,
		`UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE id = $1`, userID)
	return err
}

// WithLockedUser runs fn in a transaction holding a row lock on the named user
// (case-insensitive), so concurrent sign-ins for one account run one at a time.
// fn receives a Store bound to that transaction and the freshly read row; the
// transaction commits when fn returns nil. ErrNotFound is returned, without
// calling fn, when the user does not exist.
func (s *Store) WithLockedUser(ctx context.Context, username string, fn func(tx *Store, u User) error) error {
	return s.inTx(ctx, func(tx *Store) error {
		u, err := scanUser(tx.db.QueryRowContext(ctx,
			`SELECT `+userColumns+` FROM users WHERE lower(username) = lower($1) FOR UPDATE`, username))
		if err != nil {
			return err
		}
		return fn(tx, u)
	})
}

// InsertUserIfNoRole inserts u only when no user with that role exists, atomically
// (an advisory lock serialises concurrent callers). It reports whether it inserted.
func (s *Store) InsertUserIfNoRole(ctx context.Context, role string, u NewUser) (bool, error) {
	inserted := false
	err := s.inTx(ctx, func(tx *Store) error {
		if _, err := tx.db.ExecContext(ctx, `SELECT pg_advisory_xact_lock(hashtext('first-user-of-role:' || $1))`, role); err != nil {
			return err
		}
		n, err := tx.CountUsersWithRole(ctx, role)
		if err != nil || n > 0 {
			return err
		}
		if _, err := tx.InsertUser(ctx, u); err != nil {
			return err
		}
		inserted = true
		return nil
	})
	return inserted, err
}
