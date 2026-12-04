package store

import (
	"context"
	"database/sql"
	"errors"
	"time"
)

// IdempotencyRecord is a stored Idempotency-Key row. StatusCode and Body are nil while the
// original request is still running (or died before finishing).
type IdempotencyRecord struct {
	RequestHash []byte
	StatusCode  *int
	Body        []byte
}

// ClaimIdempotencyKey inserts an in-progress row. The primary key decides the race: exactly one
// concurrent caller gets claimed == true.
func (s *Store) ClaimIdempotencyKey(ctx context.Context, userID int64, key string, requestHash []byte, now time.Time) (claimed bool, err error) {
	res, err := s.db.ExecContext(ctx,
		`INSERT INTO idempotency_keys (user_id, key, request_hash, created_at) VALUES ($1, $2, $3, $4)
		 ON CONFLICT (user_id, key) DO NOTHING`, userID, key, requestHash, now)
	if err != nil {
		return false, err
	}
	n, err := res.RowsAffected()
	return n == 1, err
}

// IdempotencyRecord returns the row for (user, key); found is false when there is none.
func (s *Store) IdempotencyRecord(ctx context.Context, userID int64, key string) (rec IdempotencyRecord, found bool, err error) {
	var status sql.NullInt32
	err = s.db.QueryRowContext(ctx,
		`SELECT request_hash, status_code, response_body FROM idempotency_keys WHERE user_id = $1 AND key = $2`,
		userID, key).Scan(&rec.RequestHash, &status, &rec.Body)
	if errors.Is(err, sql.ErrNoRows) {
		return rec, false, nil
	}
	if err != nil {
		return rec, false, err
	}
	if status.Valid {
		code := int(status.Int32)
		rec.StatusCode = &code
	}
	return rec, true, nil
}

// CompleteIdempotencyKey stores the finished response for a claimed key.
func (s *Store) CompleteIdempotencyKey(ctx context.Context, userID int64, key string, status int, body []byte) error {
	_, err := s.db.ExecContext(ctx,
		`UPDATE idempotency_keys SET status_code = $3, response_body = $4 WHERE user_id = $1 AND key = $2`,
		userID, key, status, body)
	return err
}

// ReleaseIdempotencyKey deletes a claimed key so it can be tried again.
func (s *Store) ReleaseIdempotencyKey(ctx context.Context, userID int64, key string) error {
	_, err := s.db.ExecContext(ctx, `DELETE FROM idempotency_keys WHERE user_id = $1 AND key = $2`, userID, key)
	return err
}

// DeleteIdempotencyKeysBefore removes rows created before cutoff and returns how many.
func (s *Store) DeleteIdempotencyKeysBefore(ctx context.Context, cutoff time.Time) (int64, error) {
	res, err := s.db.ExecContext(ctx, `DELETE FROM idempotency_keys WHERE created_at < $1`, cutoff)
	if err != nil {
		return 0, err
	}
	return res.RowsAffected()
}
