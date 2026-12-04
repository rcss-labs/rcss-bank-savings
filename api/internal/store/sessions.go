package store

import (
	"context"
	"database/sql"
	"errors"
	"time"
)

// SessionWithUser is a session joined to its owner.
type SessionWithUser struct {
	TokenHash              []byte
	LastSeenAt             time.Time
	PasswordChangeRequired bool
	UserID                 int64
	Role                   string
	Active                 bool
}

func (s *Store) CreateSession(ctx context.Context, tokenHash []byte, userID int64, now time.Time, passwordChangeRequired bool) error {
	_, err := s.db.ExecContext(ctx,
		`INSERT INTO sessions (token_hash, user_id, created_at, last_seen_at, password_change_required)
		 VALUES ($1, $2, $3, $3, $4)`, tokenHash, userID, now, passwordChangeRequired)
	return err
}

func (s *Store) SessionByTokenHash(ctx context.Context, tokenHash []byte) (SessionWithUser, error) {
	var r SessionWithUser
	err := s.db.QueryRowContext(ctx,
		`SELECT s.token_hash, s.last_seen_at, s.password_change_required, u.id, u.role, u.active
		 FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = $1`, tokenHash).
		Scan(&r.TokenHash, &r.LastSeenAt, &r.PasswordChangeRequired, &r.UserID, &r.Role, &r.Active)
	if errors.Is(err, sql.ErrNoRows) {
		return SessionWithUser{}, ErrNotFound
	}
	return r, err
}

func (s *Store) TouchSession(ctx context.Context, tokenHash []byte, now time.Time) error {
	_, err := s.db.ExecContext(ctx, `UPDATE sessions SET last_seen_at = $2 WHERE token_hash = $1`, tokenHash, now)
	return err
}

func (s *Store) DeleteSession(ctx context.Context, tokenHash []byte) error {
	_, err := s.db.ExecContext(ctx, `DELETE FROM sessions WHERE token_hash = $1`, tokenHash)
	return err
}

// DeleteUserSessionsTx ends every session of a user except the one whose token
// hash is keep (pass nil to end them all).
func DeleteUserSessionsTx(ctx context.Context, tx *sql.Tx, userID int64, keep []byte) error {
	_, err := tx.ExecContext(ctx,
		`DELETE FROM sessions WHERE user_id = $1 AND ($2::bytea IS NULL OR token_hash <> $2::bytea)`,
		userID, keep)
	return err
}

// ClearSessionPasswordFlagTx marks a session as no longer needing a password change.
func ClearSessionPasswordFlagTx(ctx context.Context, tx *sql.Tx, tokenHash []byte) error {
	_, err := tx.ExecContext(ctx,
		`UPDATE sessions SET password_change_required = false WHERE token_hash = $1`, tokenHash)
	return err
}
