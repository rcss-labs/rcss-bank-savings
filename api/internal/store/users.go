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
	Language           string
	PocketMoneyAgorot  int64
	MinSavingAgorot    int64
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
	must_change_password, active, failed_attempts, locked_until, language, pocket_money_agorot, min_saving_agorot`

type rowScanner interface{ Scan(dest ...any) error }

func scanUser(row rowScanner) (User, error) {
	var u User
	var locked sql.NullTime
	err := row.Scan(&u.ID, &u.Role, &u.Username, &u.DisplayName, &u.PasswordHash, &u.PasswordSetAt,
		&u.MustChangePassword, &u.Active, &u.FailedAttempts, &locked,
		&u.Language, &u.PocketMoneyAgorot, &u.MinSavingAgorot)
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

// ListUsers returns every user, parents first, then by name.
func (s *Store) ListUsers(ctx context.Context) ([]User, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT `+userColumns+` FROM users ORDER BY role = 'parent' DESC, lower(display_name), id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var users []User
	for rows.Next() {
		u, err := scanUser(rows)
		if err != nil {
			return nil, err
		}
		users = append(users, u)
	}
	return users, rows.Err()
}

// UserForUpdate reads a user and locks the row until the transaction ends.
func (s *Store) UserForUpdate(ctx context.Context, id int64) (User, error) {
	return scanUser(s.db.QueryRowContext(ctx, `SELECT `+userColumns+` FROM users WHERE id = $1 FOR UPDATE`, id))
}

// LockActiveParents locks every active parent row (in id order, so concurrent
// callers cannot deadlock) and returns how many there are.
func (s *Store) LockActiveParents(ctx context.Context) (int, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT id FROM users WHERE role = 'parent' AND active ORDER BY id FOR UPDATE`)
	if err != nil {
		return 0, err
	}
	defer rows.Close()
	n := 0
	for rows.Next() {
		n++
	}
	return n, rows.Err()
}

// ActiveParentIDs lists the active parents without locking them.
func (s *Store) ActiveParentIDs(ctx context.Context) ([]int64, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT id FROM users WHERE role = 'parent' AND active ORDER BY id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var ids []int64
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}

// LockUsers locks the named rows FOR UPDATE in ascending id order in one statement, so
// transactions that lock overlapping sets cannot deadlock, and returns the fresh rows. A
// missing id is simply absent from the map.
func (s *Store) LockUsers(ctx context.Context, ids []int64) (map[int64]User, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT `+userColumns+` FROM users WHERE id = ANY($1) ORDER BY id FOR UPDATE`, ids)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	locked := make(map[int64]User, len(ids))
	for rows.Next() {
		u, err := scanUser(rows)
		if err != nil {
			return nil, err
		}
		locked[u.ID] = u
	}
	return locked, rows.Err()
}

// UpdateUserSettings writes the administrator-editable columns of u.
func (s *Store) UpdateUserSettings(ctx context.Context, u User) error {
	_, err := s.db.ExecContext(ctx,
		`UPDATE users SET display_name = $2, language = $3, pocket_money_agorot = $4,
		        min_saving_agorot = $5, active = $6 WHERE id = $1`,
		u.ID, u.DisplayName, u.Language, u.PocketMoneyAgorot, u.MinSavingAgorot, u.Active)
	return err
}

// SetLanguage changes only the display language.
func (s *Store) SetLanguage(ctx context.Context, id int64, language string) error {
	_, err := s.db.ExecContext(ctx, `UPDATE users SET language = $2 WHERE id = $1`, id, language)
	return err
}

// SetPassword stores a new hash, resets lockout state and sets the must-change flag.
func (s *Store) SetPassword(ctx context.Context, id int64, hash string, setAt time.Time, mustChange bool) error {
	_, err := s.db.ExecContext(ctx,
		`UPDATE users SET password_hash = $2, password_set_at = $3, must_change_password = $4,
		        failed_attempts = 0, locked_until = NULL WHERE id = $1`,
		id, hash, setAt, mustChange)
	return err
}

// WithLockedUser runs fn in a transaction holding a row lock on the named user
// (case-insensitive), so concurrent sign-ins for one account run one at a time.
// fn receives a Store bound to that transaction and the freshly read row; the
// transaction commits when fn returns nil. ErrNotFound is returned, without
// calling fn, when the user does not exist.
func (s *Store) WithLockedUser(ctx context.Context, username string, fn func(tx *Store, u User) error) error {
	return s.InTx(ctx, func(tx *Store) error {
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
	err := s.InTx(ctx, func(tx *Store) error {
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
