package store

import (
	"context"
	"database/sql"
)

// InsertAuditTx appends one audit_log row inside the caller's transaction.
// subjectID 0 means the event has no single subject row.
func InsertAuditTx(ctx context.Context, tx *sql.Tx, actorID int64, action, subjectType string, subjectID int64, detailJSON []byte) error {
	var subject any
	if subjectID != 0 {
		subject = subjectID
	}
	_, err := tx.ExecContext(ctx,
		`INSERT INTO audit_log (actor_id, action, subject_type, subject_id, detail)
		 VALUES ($1, $2, $3, $4, $5::jsonb)`,
		actorID, action, subjectType, subject, string(detailJSON))
	return err
}
