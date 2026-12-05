package service

import (
	"context"
	"errors"
	"strings"
	"unicode/utf8"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/audit"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
)

// ErrNotParent means only a parent may decide a deposit request.
var ErrNotParent = errors.New("only a parent can decide a deposit request")

const maxDeclineReasonRunes = 200

// List is a parent's waiting list: requests of every kid, oldest first (R11), with kid and plan names.
// Cancelled requests are left out unless the filter's status asks for them. It ignores the `requests`
// switch, so a parent still sees what was asked before the feature was turned off.
func (d *DepositRequests) List(ctx context.Context, actor Principal, filter RequestFilter) ([]DepositRequest, error) {
	if actor.Role != RoleParent {
		return nil, ErrNotParent
	}
	if filter.Status != "" && !validRequestStatus(filter.Status) {
		return nil, ErrInvalidInput{"status must be pending, deposited, declined, cancelled or expired"}
	}
	if err := d.ExpirePending(ctx); err != nil {
		return nil, err
	}
	filter.OldestFirst, filter.HideCancelled = true, true
	rows, err := store.ListDepositRequests(ctx, d.store.DB(), filter, d.loc.String())
	if err != nil {
		return nil, err
	}
	today := d.today()
	out := make([]DepositRequest, 0, len(rows))
	for _, row := range rows {
		out = append(out, requestView(row, today))
	}
	return out, nil
}

// Approve records the request exactly as asked (its plan, amount, source and note, dated today) through the
// ordinary deposit path and marks the request deposited in the same transaction. Lock order: the plan row
// (taken by DepositWith), then the kid lock, then the request row. A dry run previews and writes nothing.
// A refusal by the deposit path leaves the request pending, except that an inactive plan expires it.
func (d *DepositRequests) Approve(ctx context.Context, actor Principal, requestID int64, dryRun bool) (DepositResult, error) {
	if actor.Role != RoleParent {
		return DepositResult{}, ErrNotParent
	}
	if err := d.ExpirePending(ctx); err != nil {
		return DepositResult{}, err
	}
	request, err := store.DepositRequestByID(ctx, d.store.DB(), requestID, d.loc.String())
	if err != nil {
		return DepositResult{}, err
	}
	if request.Status == "expired" {
		// Only an ended plan expires a request, so say that rather than "not pending".
		return DepositResult{}, ErrPlanNotActive
	}
	if request.Status != "pending" {
		return DepositResult{}, ErrRequestNotPending
	}
	tz := d.loc.String()
	result, err := d.ledger.DepositWith(ctx, actor, DepositInput{
		PlanID: request.PlanID, Amount: request.AmountAgorot, Source: request.Source, Note: request.Note, DryRun: dryRun,
	}, DepositHooks{
		AfterLock: func(tx *store.Store, plan Plan) error {
			if err := store.LockKid(ctx, tx.DB(), plan.KidID); err != nil {
				return err
			}
			locked, err := store.DepositRequestForUpdate(ctx, tx.DB(), requestID, tz)
			if err != nil {
				return err
			}
			if locked.Status == "expired" {
				return ErrPlanNotActive
			}
			if locked.Status != "pending" {
				return ErrRequestNotPending
			}
			return nil
		},
		AfterInsert: func(tx *store.Store, plan Plan, entry Entry) error {
			if err := store.MarkRequestDeposited(ctx, tx.DB(), requestID, entry.ID, actor.UserID, d.clock.Now()); err != nil {
				return err
			}
			return audit.Record(ctx, tx.Tx(), actor.UserID, "deposit_request.approve", "deposit_request", requestID, map[string]any{
				"request_id": requestID, "entry_id": entry.ID, "amount_agorot": entry.AmountAgorot,
			})
		},
	})
	if errors.Is(err, ErrPlanNotActive) {
		// The refused deposit rolled back everything, including any expiry; expire in a statement of its own.
		if expireErr := d.ExpirePending(ctx); expireErr != nil {
			return DepositResult{}, expireErr
		}
	}
	return result, err
}

// Decline moves a pending request to declined with the trimmed reason (empty is allowed, at most 200
// characters). It takes only the request row, so it works with the feature off and on any plan.
func (d *DepositRequests) Decline(ctx context.Context, actor Principal, requestID int64, reason string) (DepositRequest, error) {
	if actor.Role != RoleParent {
		return DepositRequest{}, ErrNotParent
	}
	reason = strings.TrimSpace(reason)
	if utf8.RuneCountInString(reason) > maxDeclineReasonRunes {
		return DepositRequest{}, ErrInvalidInput{"reason must be at most 200 characters"}
	}
	if err := d.ExpirePending(ctx); err != nil {
		return DepositRequest{}, err
	}
	tz := d.loc.String()
	var declined DepositRequest
	err := d.store.InTx(ctx, func(tx *store.Store) error {
		changed, err := store.DeclineDepositRequest(ctx, tx.DB(), requestID, actor.UserID, reason, d.clock.Now())
		if err != nil {
			return err
		}
		row, err := store.DepositRequestByID(ctx, tx.DB(), requestID, tz)
		if err != nil {
			return err
		}
		if !changed {
			return ErrRequestNotPending
		}
		if err := audit.Record(ctx, tx.Tx(), actor.UserID, "deposit_request.decline", "deposit_request", requestID, map[string]any{
			"request_id": requestID, "kid_id": row.KidID, "plan_id": row.PlanID, "amount_agorot": row.AmountAgorot, "reason": reason,
		}); err != nil {
			return err
		}
		declined = requestView(row, d.today())
		return nil
	})
	return declined, err
}
