// Package audit records who changed what. Callers pass the transaction that
// makes the change so the audit row commits or rolls back with it.
package audit

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
)

// Record writes one audit row inside tx. detail is marshalled to JSON (nil
// becomes {}); callers must never put password values or hashes in it.
func Record(ctx context.Context, tx *sql.Tx, actorID int64, action, subjectType string, subjectID int64, detail any) error {
	if tx == nil {
		return errors.New("audit.Record requires a transaction")
	}
	if detail == nil {
		detail = struct{}{}
	}
	encoded, err := json.Marshal(detail)
	if err != nil {
		return fmt.Errorf("encoding audit detail: %w", err)
	}
	return store.NewTx(tx).InsertAudit(ctx, actorID, action, subjectType, subjectID, encoded)
}

// RecordSystem is Record for changes nobody signed in made (the reward engine and the payer):
// the row has a null actor. The same rules apply to detail.
func RecordSystem(ctx context.Context, tx *sql.Tx, action, subjectType string, subjectID int64, detail any) error {
	if tx == nil {
		return errors.New("audit.RecordSystem requires a transaction")
	}
	if detail == nil {
		detail = struct{}{}
	}
	encoded, err := json.Marshal(detail)
	if err != nil {
		return fmt.Errorf("encoding audit detail: %w", err)
	}
	return store.NewTx(tx).InsertSystemAudit(ctx, action, subjectType, subjectID, encoded)
}
