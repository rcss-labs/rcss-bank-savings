package store

import (
	"context"
	"database/sql"
	"errors"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
)

// DepositRequest is a row of deposit_requests with the kid's and plan's names, the Jerusalem day it was
// created on, and whether the deposit it produced has since been reversed.
type DepositRequest struct {
	ID              int64
	KidID           int64
	KidName         string
	PlanID          int64
	PlanName        string
	AmountAgorot    money.Agorot
	Source          string
	Note            string
	Status          string
	CreatedAt       time.Time
	CreatedOn       calendar.Date
	DecidedAt       *time.Time
	DecidedBy       *int64
	DeclineReason   string
	LedgerEntryID   *int64
	DepositReversed bool
}

// NewDepositRequest is what a kid writes: a pending request. CreatedAt comes from the injected clock.
type NewDepositRequest struct {
	KidID, PlanID int64
	Amount        money.Agorot
	Source, Note  string
	CreatedAt     time.Time
}

// DepositRequestFilter narrows a list; a nil id or an empty status means "any".
type DepositRequestFilter struct {
	KidID, PlanID *int64
	Status        string
	// OldestFirst orders the list oldest first (a parent's waiting list); the default is newest first.
	OldestFirst bool
	// HideCancelled leaves cancelled requests out unless Status asks for them.
	HideCancelled bool
}

// depositRequestSelect reads a request with its names. $1 is the time zone the creation day is taken in.
const depositRequestSelect = `SELECT r.id, r.kid_id, k.display_name, r.plan_id, p.name, r.amount_agorot, r.source, r.note,
		r.status, r.created_at, (r.created_at AT TIME ZONE $1::text)::date, r.decided_at, r.decided_by,
		r.decline_reason, r.ledger_entry_id,
		coalesce(EXISTS (SELECT 1 FROM ledger_entries x WHERE x.reverses_entry_id = r.ledger_entry_id), false)
	FROM deposit_requests r
	JOIN users k ON k.id = r.kid_id
	JOIN plans p ON p.id = r.plan_id`

func scanDepositRequest(row rowScanner) (DepositRequest, error) {
	var r DepositRequest
	var decidedAt sql.NullTime
	var decidedBy, entryID sql.NullInt64
	err := row.Scan(&r.ID, &r.KidID, &r.KidName, &r.PlanID, &r.PlanName, &r.AmountAgorot, &r.Source, &r.Note,
		&r.Status, &r.CreatedAt, &r.CreatedOn, &decidedAt, &decidedBy, &r.DeclineReason, &entryID, &r.DepositReversed)
	if err != nil {
		return DepositRequest{}, err
	}
	if decidedAt.Valid {
		r.DecidedAt = &decidedAt.Time
	}
	if decidedBy.Valid {
		r.DecidedBy = &decidedBy.Int64
	}
	if entryID.Valid {
		r.LedgerEntryID = &entryID.Int64
	}
	return r, nil
}

// InsertDepositRequest writes a pending request and returns its id. It writes nothing else.
func InsertDepositRequest(ctx context.Context, q Querier, in NewDepositRequest) (int64, error) {
	var id int64
	err := q.QueryRowContext(ctx,
		`INSERT INTO deposit_requests (kid_id, plan_id, amount_agorot, source, note, created_at)
		 VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
		in.KidID, in.PlanID, in.Amount, in.Source, in.Note, in.CreatedAt).Scan(&id)
	return id, err
}

// DepositRequestByID reads one request; tz is the zone name the creation day is taken in. A missing id is ErrNotFound.
func DepositRequestByID(ctx context.Context, q Querier, id int64, tz string) (DepositRequest, error) {
	r, err := scanDepositRequest(q.QueryRowContext(ctx, depositRequestSelect+` WHERE r.id = $2`, tz, id))
	if errors.Is(err, sql.ErrNoRows) {
		return DepositRequest{}, ErrNotFound
	}
	return r, err
}

// ListDepositRequests returns the matching requests, newest first unless the filter asks for oldest first.
func ListDepositRequests(ctx context.Context, q Querier, filter DepositRequestFilter, tz string) ([]DepositRequest, error) {
	rows, err := q.QueryContext(ctx,
		depositRequestSelect+` WHERE ($2::bigint IS NULL OR r.kid_id = $2) AND ($3::bigint IS NULL OR r.plan_id = $3)
		   AND ($4::text = '' OR r.status = $4)
		   AND ($5::boolean = false OR $4::text <> '' OR r.status <> 'cancelled')
		 ORDER BY (CASE WHEN $6::boolean THEN r.created_at END) ASC, (CASE WHEN $6::boolean THEN r.id END) ASC,
		          r.created_at DESC, r.id DESC`,
		tz, nullableInt64(filter.KidID), nullableInt64(filter.PlanID), filter.Status, filter.HideCancelled, filter.OldestFirst)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []DepositRequest{}
	for rows.Next() {
		r, err := scanDepositRequest(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

// PendingRequestTotal is the sum of the plan's pending requests that still count: money kids have asked for
// and no parent has decided, on a plan that is active and not matured on today. It applies that predicate
// itself, so the answer does not depend on the expiry sweep having run.
func PendingRequestTotal(ctx context.Context, q Querier, planID int64, today calendar.Date) (money.Agorot, error) {
	var total int64
	err := q.QueryRowContext(ctx,
		`SELECT coalesce(sum(r.amount_agorot), 0)
		 FROM deposit_requests r JOIN plans p ON p.id = r.plan_id
		 WHERE r.plan_id = $1 AND r.status = 'pending' AND p.status = 'active' AND p.matures_on > $2`,
		planID, today).Scan(&total)
	return money.Agorot(total), err
}

// DepositRequestForUpdate reads one request and locks its row (FOR UPDATE, the request row only) until the
// transaction ends. A missing id is ErrNotFound.
func DepositRequestForUpdate(ctx context.Context, q Querier, id int64, tz string) (DepositRequest, error) {
	r, err := scanDepositRequest(q.QueryRowContext(ctx, depositRequestSelect+` WHERE r.id = $2 FOR UPDATE OF r`, tz, id))
	if errors.Is(err, sql.ErrNoRows) {
		return DepositRequest{}, ErrNotFound
	}
	return r, err
}

// MarkRequestDeposited moves a pending request to deposited, recording the entry it produced and who decided.
// The caller holds the request row lock and has checked it is pending; a request that is not is an error.
func MarkRequestDeposited(ctx context.Context, q Querier, id, entryID, decidedBy int64, at time.Time) error {
	res, err := q.ExecContext(ctx,
		`UPDATE deposit_requests SET status = 'deposited', ledger_entry_id = $2, decided_by = $3, decided_at = $4
		 WHERE id = $1 AND status = 'pending'`, id, entryID, decidedBy, at)
	if err != nil {
		return err
	}
	if n, err := res.RowsAffected(); err != nil || n != 1 {
		if err != nil {
			return err
		}
		return errors.New("deposit request is not pending")
	}
	return nil
}

// DeclineDepositRequest moves a pending request to declined with the reason. It reports false when the
// request is not pending (or does not exist). It touches only the request row.
func DeclineDepositRequest(ctx context.Context, q Querier, id, decidedBy int64, reason string, at time.Time) (bool, error) {
	res, err := q.ExecContext(ctx,
		`UPDATE deposit_requests SET status = 'declined', decline_reason = $3, decided_by = $2, decided_at = $4
		 WHERE id = $1 AND status = 'pending'`, id, decidedBy, reason, at)
	if err != nil {
		return false, err
	}
	n, err := res.RowsAffected()
	return n == 1, err
}

// CancelDepositRequest moves the kid's own pending request to cancelled. It reports false when there is no
// such pending request of that kid. It touches only the request row.
func CancelDepositRequest(ctx context.Context, q Querier, id, kidID int64, at time.Time) (bool, error) {
	res, err := q.ExecContext(ctx,
		`UPDATE deposit_requests SET status = 'cancelled', decided_at = $3
		 WHERE id = $1 AND kid_id = $2 AND status = 'pending'`, id, kidID, at)
	if err != nil {
		return false, err
	}
	n, err := res.RowsAffected()
	return n == 1, err
}

// ExpireDepositRequests turns every pending request whose plan is no longer active, or matures on or before
// today, into expired. It is one statement and runs outside any transaction.
func ExpireDepositRequests(ctx context.Context, q Querier, today calendar.Date, at time.Time) (int, error) {
	res, err := q.ExecContext(ctx,
		`UPDATE deposit_requests r SET status = 'expired', decided_at = $2
		 FROM plans p
		 WHERE p.id = r.plan_id AND r.status = 'pending' AND (p.status <> 'active' OR p.matures_on <= $1)`,
		today, at)
	if err != nil {
		return 0, err
	}
	n, err := res.RowsAffected()
	return int(n), err
}
