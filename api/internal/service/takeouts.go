package service

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"sort"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/audit"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/takeout"
)

const (
	KindPenalty = "penalty"
	KindTax     = "tax"

	WithdrawalRuleLocked  = "locked"
	WithdrawalRulePenalty = "penalty"

	StatusActive  = "active"
	StatusMatured = "matured"
	StatusClosed  = "closed"
)

// ErrPlanLocked is returned when a locked plan is asked for money before maturity.
var ErrPlanLocked = errors.New("this plan is locked until it matures")

// ErrNothingToRollOver is returned when a rollover would deposit nothing after penalty and tax.
var ErrNothingToRollOver = errors.New("nothing left to roll over; pay out instead")

// TakeOutResult describes money leaving a plan. Entries are the source plan's rows; for a
// rollover, RolloverDeposit is the matching deposit in the target plan. On a dry run the
// entries carry no IDs.
type TakeOutResult struct {
	Entries         []Entry      `json:"entries"`
	ProfitPart      money.Agorot `json:"profit_part_agorot"`
	Penalty         money.Agorot `json:"penalty_agorot"`
	Tax             money.Agorot `json:"tax_agorot"`
	Cash            money.Agorot `json:"cash_agorot"`
	BalanceAfter    money.Agorot `json:"balance_after_agorot"`
	PlanStatusAfter string       `json:"plan_status_after"`
	RolloverDeposit *Entry       `json:"rollover_deposit"`
}

type WithdrawInput struct {
	PlanID int64
	Amount money.Agorot
	Note   string
	DryRun bool
}

type PayOutInput struct {
	PlanID int64
	Amount money.Agorot
	Note   string
	DryRun bool
}

type RollOverInput struct {
	PlanID, TargetPlanID int64
	Amount               money.Agorot
	ChargeTax            bool
	Note                 string
	DryRun               bool
}

// RecentInterestNet is the interest still exposed to the early-withdrawal penalty: the plan's
// last penalty_months live interest entries, less live penalties effective on or after the
// oldest of those entries. Never below zero.
func (l *Ledger) RecentInterestNet(ctx context.Context, q Querier, plan Plan) (money.Agorot, error) {
	entries, err := store.Ledger{}.Entries(ctx, q, plan.ID)
	if err != nil {
		return 0, err
	}
	return recentInterestNet(plan, entries), nil
}

func recentInterestNet(plan Plan, entries []Entry) money.Agorot {
	var interest []Entry
	for _, e := range entries {
		if isLive(e) && e.Kind == KindInterest {
			interest = append(interest, e)
		}
	}
	if plan.PenaltyMonths <= 0 || len(interest) == 0 {
		return 0
	}
	if len(interest) > plan.PenaltyMonths {
		interest = interest[len(interest)-plan.PenaltyMonths:]
	}
	oldest := interest[0].EffectiveDate
	var net money.Agorot
	for _, e := range interest {
		net += e.AmountAgorot
	}
	for _, e := range entries {
		if isLive(e) && e.Kind == KindPenalty && !e.EffectiveDate.Before(oldest) {
			net += e.AmountAgorot // penalties are stored negative
		}
	}
	if net < 0 {
		return 0
	}
	return net
}

func (l *Ledger) Withdraw(ctx context.Context, actor Principal, in WithdrawInput) (TakeOutResult, error) {
	return l.takeOut(ctx, actor, takeOutRequest{kind: KindWithdrawal, planID: in.PlanID, amount: in.Amount, note: in.Note, dryRun: in.DryRun})
}

func (l *Ledger) PayOut(ctx context.Context, actor Principal, in PayOutInput) (TakeOutResult, error) {
	return l.takeOut(ctx, actor, takeOutRequest{kind: KindPayout, planID: in.PlanID, amount: in.Amount, note: in.Note, dryRun: in.DryRun})
}

func (l *Ledger) RollOver(ctx context.Context, actor Principal, in RollOverInput) (TakeOutResult, error) {
	return l.takeOut(ctx, actor, takeOutRequest{
		kind: KindPayout, planID: in.PlanID, targetID: in.TargetPlanID, rollover: true,
		amount: in.Amount, chargeTax: in.ChargeTax, note: in.Note, dryRun: in.DryRun,
	})
}

type takeOutRequest struct {
	kind      string // KindWithdrawal or KindPayout
	planID    int64
	targetID  int64
	rollover  bool
	amount    money.Agorot
	chargeTax bool
	note      string
	dryRun    bool
}

func (l *Ledger) takeOut(ctx context.Context, actor Principal, req takeOutRequest) (TakeOutResult, error) {
	if err := checkNote(req.note); err != nil {
		return TakeOutResult{}, err
	}
	if req.amount <= 0 || req.amount > money.MaxAmount {
		return TakeOutResult{}, ErrInvalidInput{"amount_agorot must be a whole number from 1 up to the maximum amount"}
	}
	if req.rollover && req.targetID == req.planID {
		return TakeOutResult{}, ErrInvalidInput{"target_plan_id must be a different plan"}
	}
	groupID, err := newUUID()
	if err != nil {
		return TakeOutResult{}, err
	}
	var result TakeOutResult
	var changedKids []int64 // set only when entries were really written
	err = l.store.InTx(ctx, func(tx *store.Store) error {
		plan, target, err := l.lockPlans(ctx, tx, req)
		if err != nil {
			return err
		}
		if req.kind == KindWithdrawal {
			if plan.Status != StatusActive {
				return ErrPlanNotActive
			}
			if plan.WithdrawalRule == WithdrawalRuleLocked {
				return ErrPlanLocked
			}
		} else if plan.Status != StatusMatured {
			return ErrPlanNotActive
		}
		if req.rollover {
			if target.KidID != plan.KidID {
				return ErrInvalidInput{"target_plan_id must be one of the same kid's plans"}
			}
			if target.Status != StatusActive {
				return ErrPlanNotActive
			}
			if !target.AcceptsRollover {
				return ErrSourceNotAccepted
			}
		}

		entries, err := store.Ledger{}.Entries(ctx, tx.Tx(), plan.ID)
		if err != nil {
			return err
		}
		state := stateOf(plan, entries)
		chargeTax := req.chargeTax || !req.rollover
		splitInput := takeout.Input{
			Amount: req.amount, Balance: state.Balance, Profit: state.Profit,
			RecentInterestNet: recentInterestNet(plan, entries),
			ApplyPenalty:      req.kind == KindWithdrawal && plan.WithdrawalRule == WithdrawalRulePenalty,
			TaxRateBP:         plan.TaxRateBP, ChargeTax: chargeTax,
		}
		split, err := takeout.Split(splitInput)
		if errors.Is(err, takeout.ErrAmountExceedsBalance) {
			return ErrNegativeBalance
		}
		if err != nil {
			return err
		}
		// A rollover is marked tax-waived only when the parent skipped a tax that would have been above zero.
		taxWaived := false
		if req.rollover && !chargeTax {
			withTax := splitInput // a copy, so the two splits cannot drift apart
			withTax.ChargeTax = true
			taxed, err := takeout.Split(withTax)
			if err != nil {
				return err
			}
			taxWaived = taxed.Tax > 0
		}
		// A withdrawal or payout may leave zero cash (penalty and tax take it all) and is still
		// recorded; a rollover would deposit nothing, so it is refused.
		if req.rollover && split.Cash <= 0 {
			return ErrNothingToRollOver
		}

		today := calendar.Today(l.clock, l.loc)
		parts := buildTakeOutEntries(plan, req, split, taxWaived, groupID, today, actor.UserID, l.clock.Now())

		var deposit *Entry
		var targetEntries []Entry
		if req.rollover {
			if targetEntries, err = (store.Ledger{}).Entries(ctx, tx.Tx(), target.ID); err != nil {
				return err
			}
			if _, err := checkDepositFits(target, targetEntries, split.Cash, today, today); err != nil {
				return err
			}
			source := SourceRollover
			deposit = &Entry{
				PlanID: target.ID, Kind: KindDeposit, AmountAgorot: split.Cash, Source: &source,
				EffectiveDate: today, GroupID: &groupID, Note: req.note, CreatedBy: &actor.UserID, CreatedAt: l.clock.Now(),
			}
			if err := CheckNoNegativeDay(targetEntries, *deposit); err != nil {
				return err
			}
		}
		if err := CheckNoNegativeDay(entries, parts...); err != nil {
			return err
		}

		balanceAfter := state.Balance - req.amount
		statusAfter := plan.Status
		if req.kind == KindPayout && balanceAfter == 0 {
			statusAfter = StatusClosed
		}
		if !req.dryRun {
			for i := range parts {
				if parts[i], err = (store.Ledger{}).InsertEntry(ctx, tx.Tx(), parts[i]); err != nil {
					return err
				}
			}
			if deposit != nil {
				stored, err := (store.Ledger{}).InsertEntry(ctx, tx.Tx(), *deposit)
				if err != nil {
					return err
				}
				deposit = &stored
			}
			if statusAfter != plan.Status {
				if err := tx.SetPlanStatus(ctx, plan.ID, statusAfter); err != nil {
					return err
				}
			}
			detail := map[string]any{
				"group_id": groupID, "amount_agorot": req.amount, "profit_part_agorot": split.ProfitPart,
				"penalty_agorot": split.Penalty, "tax_agorot": split.Tax, "cash_agorot": split.Cash,
				"note": req.note, "plan_status_after": statusAfter,
			}
			action := "ledger.withdraw"
			switch {
			case req.rollover:
				action = "ledger.rollover"
				detail["target_plan_id"], detail["tax_waived"] = target.ID, taxWaived
			case req.kind == KindPayout:
				action = "ledger.payout"
			}
			if err := audit.Record(ctx, tx.Tx(), actor.UserID, action, "plan", plan.ID, detail); err != nil {
				return err
			}
			changedKids = []int64{plan.KidID}
			if req.rollover {
				changedKids = append(changedKids, target.KidID)
			}
		}
		result = TakeOutResult{
			Entries: parts, ProfitPart: split.ProfitPart, Penalty: split.Penalty, Tax: split.Tax, Cash: split.Cash,
			BalanceAfter: balanceAfter, PlanStatusAfter: statusAfter, RolloverDeposit: deposit,
		}
		if req.dryRun {
			return errDryRunRollback
		}
		return nil
	})
	if err = endDryRun(err); errors.Is(err, store.ErrNotFound) {
		return TakeOutResult{}, ErrNotFound
	}
	if err == nil {
		l.afterChange(ctx, changedKids...)
	}
	return result, err
}

// lockPlans locks the source (and rollover target) plan rows, lower id first so two
// concurrent operations on the same pair cannot deadlock.
func (l *Ledger) lockPlans(ctx context.Context, tx *store.Store, req takeOutRequest) (plan, target Plan, err error) {
	ids := []int64{req.planID}
	if req.rollover {
		ids = append(ids, req.targetID)
		sort.Slice(ids, func(i, j int) bool { return ids[i] < ids[j] })
	}
	// Lock every row before settling any: settling may close a month, which takes the kid lock,
	// and no plan lock may be taken while the kid lock is held.
	locked := make(map[int64]Plan, len(ids))
	for _, id := range ids {
		row, lockErr := l.plans.LockForUpdate(ctx, tx.Tx(), id)
		if errors.Is(lockErr, store.ErrNotFound) && id == req.targetID && req.rollover {
			return Plan{}, Plan{}, ErrInvalidInput{"target_plan_id does not exist"}
		}
		if lockErr != nil {
			return Plan{}, Plan{}, lockErr
		}
		locked[id] = row
	}
	for _, id := range ids {
		settled, settleErr := l.settle(ctx, tx, locked[id])
		if settleErr != nil {
			return Plan{}, Plan{}, settleErr
		}
		if id == req.planID {
			plan = settled
		} else {
			target = settled
		}
	}
	return plan, target, nil
}

// buildTakeOutEntries returns the source plan's rows. The withdrawal or payout carries the full
// profit part (State.Profit subtracts it once); penalty and tax rows carry none.
func buildTakeOutEntries(plan Plan, req takeOutRequest, split takeout.Result, taxWaived bool, groupID string,
	today calendar.Date, actorID int64, now time.Time) []Entry {
	rate := plan.TaxRateBP
	base := Entry{PlanID: plan.ID, EffectiveDate: today, GroupID: &groupID, Note: req.note, CreatedBy: &actorID, CreatedAt: now}
	main := base
	main.Kind, main.AmountAgorot = req.kind, -split.Cash
	profitPart := split.ProfitPart
	main.ProfitPartAgorot, main.TaxRateBP = &profitPart, &rate
	main.TaxWaived = taxWaived
	parts := []Entry{main}
	if split.Penalty > 0 {
		e := base
		e.Kind, e.AmountAgorot = KindPenalty, -split.Penalty
		parts = append(parts, e)
	}
	if split.Tax > 0 {
		e := base
		e.Kind, e.AmountAgorot, e.TaxRateBP = KindTax, -split.Tax, &rate
		parts = append(parts, e)
	}
	return parts
}

// newUUID returns a random version 4 UUID.
func newUUID() (string, error) {
	var b [16]byte
	if _, err := rand.Read(b[:]); err != nil {
		return "", err
	}
	b[6] = b[6]&0x0f | 0x40
	b[8] = b[8]&0x3f | 0x80
	return fmt.Sprintf("%x-%x-%x-%x-%x", b[0:4], b[4:6], b[6:8], b[8:10], b[10:]), nil
}
