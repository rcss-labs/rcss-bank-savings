package store

import (
	"context"
)

// InsertAudit appends one audit_log row inside the caller's transaction.
// subjectID 0 means the event has no single subject row.
func (s *Store) InsertAudit(ctx context.Context, actorID int64, action, subjectType string, subjectID int64, detailJSON []byte) error {
	return s.insertAudit(ctx, actorID, action, subjectType, subjectID, detailJSON)
}

// InsertSystemAudit is InsertAudit for a change made by the system itself: the actor is null.
func (s *Store) InsertSystemAudit(ctx context.Context, action, subjectType string, subjectID int64, detailJSON []byte) error {
	return s.insertAudit(ctx, nil, action, subjectType, subjectID, detailJSON)
}

func (s *Store) insertAudit(ctx context.Context, actor any, action, subjectType string, subjectID int64, detailJSON []byte) error {
	var subject any
	if subjectID != 0 {
		subject = subjectID
	}
	_, err := s.db.ExecContext(ctx,
		`INSERT INTO audit_log (actor_id, action, subject_type, subject_id, detail)
		 VALUES ($1, $2, $3, $4, $5::jsonb)`,
		actor, action, subjectType, subject, string(detailJSON))
	return err
}
