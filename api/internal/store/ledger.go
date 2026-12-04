package store

import (
	"context"
	"database/sql"
	"errors"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
)

// Querier is satisfied by both *sql.DB and *sql.Tx.
type Querier = dbtx

// Entry is a row of ledger_entries. Reversed is true when a later reversal
// entry cancels this one.
type Entry struct {
	ID               int64          `json:"id"`
	PlanID           int64          `json:"plan_id"`
	Kind             string         `json:"kind"`
	AmountAgorot     money.Agorot   `json:"amount_agorot"`
	Source           *string        `json:"source"`
	EffectiveDate    calendar.Date  `json:"effective_date"`
	InterestMonth    *calendar.Date `json:"interest_month"`
	ReversesEntryID  *int64         `json:"reverses_entry_id"`
	GroupID          *string        `json:"group_id"`
	ProfitPartAgorot *money.Agorot  `json:"profit_part_agorot"`
	TaxRateBP        *int           `json:"tax_rate_bp"`
	TaxWaived        bool           `json:"tax_waived"`
	Note             string         `json:"note"`
	CreatedBy        *int64         `json:"created_by"`
	CreatedAt        time.Time      `json:"created_at"`
	Reversed         bool           `json:"reversed"`
}

// Ledger reads and appends ledger rows through whatever Querier the caller
// supplies, so callers control the transaction.
type Ledger struct{}

const entryColumns = `e.id, e.plan_id, e.kind, e.amount_agorot, e.source, e.effective_date, e.interest_month,
	e.reverses_entry_id, e.group_id::text, e.profit_part_agorot, e.tax_rate_bp, e.tax_waived, e.note,
	e.created_by, e.created_at,
	EXISTS (SELECT 1 FROM ledger_entries r WHERE r.reverses_entry_id = e.id)`

func scanEntry(row rowScanner) (Entry, error) {
	var e Entry
	err := row.Scan(&e.ID, &e.PlanID, &e.Kind, &e.AmountAgorot, &e.Source, &e.EffectiveDate, &e.InterestMonth,
		&e.ReversesEntryID, &e.GroupID, &e.ProfitPartAgorot, &e.TaxRateBP, &e.TaxWaived, &e.Note,
		&e.CreatedBy, &e.CreatedAt, &e.Reversed)
	return e, err
}

// Entries returns every entry of a plan (reversals included), oldest effective date first, then by id.
func (Ledger) Entries(ctx context.Context, q Querier, planID int64) ([]Entry, error) {
	rows, err := q.QueryContext(ctx,
		`SELECT `+entryColumns+` FROM ledger_entries e WHERE e.plan_id = $1 ORDER BY e.effective_date, e.id`, planID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Entry{}
	for rows.Next() {
		e, err := scanEntry(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, e)
	}
	return out, rows.Err()
}

// InsertDeposit appends a deposit and returns it as stored.
func (Ledger) InsertDeposit(ctx context.Context, q Querier, e Entry) (Entry, error) {
	return scanEntry(q.QueryRowContext(ctx,
		`WITH ins AS (
			INSERT INTO ledger_entries (plan_id, kind, amount_agorot, source, effective_date, note, created_by)
			VALUES ($1, 'deposit', $2, $3, $4, $5, $6) RETURNING *)
		 SELECT `+entryColumns+` FROM ins e`,
		e.PlanID, e.AmountAgorot, e.Source, e.EffectiveDate, e.Note, e.CreatedBy))
}

// InsertEntry appends any entry (take-out parts, rollover deposits, reversals) with its group and tax fields
// and returns it as stored.
func (Ledger) InsertEntry(ctx context.Context, q Querier, e Entry) (Entry, error) {
	return scanEntry(q.QueryRowContext(ctx,
		`WITH ins AS (
			INSERT INTO ledger_entries (plan_id, kind, amount_agorot, source, effective_date, group_id,
				profit_part_agorot, tax_rate_bp, tax_waived, note, created_by, reverses_entry_id)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING *)
		 SELECT `+entryColumns+` FROM ins e`,
		e.PlanID, e.Kind, e.AmountAgorot, e.Source, e.EffectiveDate, e.GroupID,
		e.ProfitPartAgorot, e.TaxRateBP, e.TaxWaived, e.Note, e.CreatedBy, e.ReversesEntryID))
}

// EntryByID returns one entry, or ErrNotFound.
func (Ledger) EntryByID(ctx context.Context, q Querier, id int64) (Entry, error) {
	e, err := scanEntry(q.QueryRowContext(ctx, `SELECT `+entryColumns+` FROM ledger_entries e WHERE e.id = $1`, id))
	if errors.Is(err, sql.ErrNoRows) {
		return Entry{}, ErrNotFound
	}
	return e, err
}

// EntriesByGroup returns every entry sharing a group id (across plans), oldest id first.
func (Ledger) EntriesByGroup(ctx context.Context, q Querier, groupID string) ([]Entry, error) {
	rows, err := q.QueryContext(ctx,
		`SELECT `+entryColumns+` FROM ledger_entries e WHERE e.group_id = $1 ORDER BY e.id`, groupID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Entry{}
	for rows.Next() {
		e, err := scanEntry(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, e)
	}
	return out, rows.Err()
}

// InsertInterest appends the interest entry for e.InterestMonth. It is written by the
// interest job, so it has no author. A second entry for the same plan and month
// violates the unique index on (plan_id, interest_month).
func (Ledger) InsertInterest(ctx context.Context, q Querier, e Entry) (Entry, error) {
	return scanEntry(q.QueryRowContext(ctx,
		`WITH ins AS (
			INSERT INTO ledger_entries (plan_id, kind, amount_agorot, effective_date, interest_month)
			VALUES ($1, 'interest', $2, $3, $4) RETURNING *)
		 SELECT `+entryColumns+` FROM ins e`,
		e.PlanID, e.AmountAgorot, e.EffectiveDate, e.InterestMonth))
}
