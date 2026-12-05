package service

import (
	"context"
	"errors"
	"sort"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/audit"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
)

// ErrAlreadyReversed is returned when an entry already has a reversal.
var ErrAlreadyReversed = errors.New("entry has already been reversed")

// ErrNotReversible carries a message safe to show the caller.
type ErrNotReversible struct{ Message string }

func (e ErrNotReversible) Error() string { return e.Message }

type ReverseInput struct {
	EntryID int64
	Note    string
	DryRun  bool
}

// Reverse cancels a deposit, bonus, withdrawal or payout by appending reversal entries. A
// withdrawal or payout is reversed with every entry of its group (penalty, tax and any linked
// rollover deposit). All reversal entries of one operation share a new group id and each points
// at its own original. Originals and credited interest are never touched. On a dry run nothing
// is written and the returned entries have ID 0.
func (l *Ledger) Reverse(ctx context.Context, actor Principal, in ReverseInput) ([]Entry, error) {
	if err := checkNote(in.Note); err != nil {
		return nil, err
	}
	groupID, err := newUUID()
	if err != nil {
		return nil, err
	}
	var result []Entry
	var changedKids []int64 // set only when reversals were really written
	err = l.store.InTx(ctx, func(tx *store.Store) error {
		ledger := store.Ledger{}
		target, err := ledger.EntryByID(ctx, tx.Tx(), in.EntryID)
		if err != nil {
			return err
		}
		if err := reversible(target); err != nil {
			return err
		}
		originals := []Entry{target}
		if target.GroupID != nil && (target.Kind == KindWithdrawal || target.Kind == KindPayout) {
			if originals, err = ledger.EntriesByGroup(ctx, tx.Tx(), *target.GroupID); err != nil {
				return err
			}
		}

		// Lock every affected plan, lower id first, before reading entries again.
		planIDs := distinctPlanIDs(originals)
		// All rows are locked before any is settled: settling may take the kid lock, and no plan
		// lock may be taken while it is held.
		locked := map[int64]Plan{}
		for _, id := range planIDs {
			if locked[id], err = l.plans.LockForUpdate(ctx, tx.Tx(), id); err != nil {
				return err
			}
		}
		plans := map[int64]Plan{}
		for _, id := range planIDs {
			if plans[id], err = l.settle(ctx, tx, locked[id]); err != nil {
				return err
			}
		}
		// Re-read under the lock so a concurrent reversal cannot slip past the check.
		if target, err = ledger.EntryByID(ctx, tx.Tx(), in.EntryID); err != nil {
			return err
		}
		if err := reversible(target); err != nil {
			return err
		}

		entriesByPlan := map[int64][]Entry{}
		reversals := map[int64][]Entry{}
		var ordered []Entry
		for _, original := range originals {
			planEntries, ok := entriesByPlan[original.PlanID]
			if !ok {
				if planEntries, err = ledger.Entries(ctx, tx.Tx(), original.PlanID); err != nil {
					return err
				}
				entriesByPlan[original.PlanID] = planEntries
			}
			effective := original.EffectiveDate
			if open := stateOf(plans[original.PlanID], planEntries).OpenMonthStart; effective.Before(open) {
				effective = open
			}
			// A plan that matured mid-month has its open month in the future; never date a reversal ahead of today.
			if today := calendar.Today(l.clock, l.loc); effective.After(today) {
				effective = today
			}
			originalID, group := original.ID, groupID
			reversal := Entry{
				PlanID: original.PlanID, Kind: KindReversal, AmountAgorot: -original.AmountAgorot,
				EffectiveDate: effective, ReversesEntryID: &originalID, GroupID: &group,
				Note: in.Note, CreatedBy: &actor.UserID, CreatedAt: l.clock.Now(),
			}
			reversals[original.PlanID] = append(reversals[original.PlanID], reversal)
			ordered = append(ordered, reversal)
		}
		for _, id := range planIDs {
			if err := CheckNoNegativeDay(entriesByPlan[id], reversals[id]...); err != nil {
				return err
			}
		}

		if !in.DryRun {
			for i := range ordered {
				if ordered[i], err = ledger.InsertEntry(ctx, tx.Tx(), ordered[i]); err != nil {
					return err
				}
			}
			// A closed plan that gets money back is matured once more; a matured plan left empty is closed.
			for _, id := range planIDs {
				balance := sumAmounts(entriesByPlan[id]) + sumAmounts(reversals[id])
				newStatus := plans[id].Status
				switch {
				case newStatus == StatusClosed && balance > 0:
					newStatus = StatusMatured
				case newStatus == StatusMatured && balance == 0:
					// Nothing is left to pay out, so the plan is finished.
					newStatus = StatusClosed
				}
				if newStatus != plans[id].Status {
					if err := tx.SetPlanStatus(ctx, id, newStatus); err != nil {
						return err
					}
				}
			}
			reversalIDs := make([]int64, len(ordered))
			for i, e := range ordered {
				reversalIDs[i] = e.ID
			}
			detail := map[string]any{
				"entry_id": target.ID, "kind": target.Kind, "reversal_group_id": groupID,
				"reversal_entry_ids": reversalIDs, "note": in.Note,
			}
			if err := audit.Record(ctx, tx.Tx(), actor.UserID, "ledger.reverse", "plan", target.PlanID, detail); err != nil {
				return err
			}
			for _, id := range planIDs {
				changedKids = append(changedKids, plans[id].KidID)
			}
		}
		result = ordered
		if in.DryRun {
			return errDryRunRollback
		}
		return nil
	})
	if err = endDryRun(err); errors.Is(err, store.ErrNotFound) {
		return nil, ErrNotFound
	}
	if err == nil {
		l.afterChange(ctx, changedKids...)
	}
	return result, err
}

func reversible(e Entry) error {
	switch e.Kind {
	case KindDeposit, KindBonus, KindWithdrawal, KindPayout:
	default:
		return ErrNotReversible{"only deposits, bonuses, withdrawals and payouts can be reversed"}
	}
	if e.Reversed {
		return ErrAlreadyReversed
	}
	if e.Kind == KindDeposit && e.Source != nil && *e.Source == SourceRollover {
		return ErrNotReversible{"a rollover deposit cannot be reversed on its own; reverse the payout it came from"}
	}
	return nil
}

func distinctPlanIDs(entries []Entry) []int64 {
	seen := map[int64]bool{}
	var ids []int64
	for _, e := range entries {
		if !seen[e.PlanID] {
			seen[e.PlanID] = true
			ids = append(ids, e.PlanID)
		}
	}
	sort.Slice(ids, func(i, j int) bool { return ids[i] < ids[j] })
	return ids
}

func sumAmounts(entries []Entry) (total money.Agorot) {
	for _, e := range entries {
		total += e.AmountAgorot
	}
	return total
}
