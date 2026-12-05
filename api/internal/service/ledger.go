package service

import (
	"context"
	"errors"
	"slices"
	"time"
	"unicode/utf8"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/audit"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/clock"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
)

type (
	Entry   = store.Entry
	Querier = store.Querier
)

// Settler credits every completed month of a locked plan and matures it when due.
type Settler interface {
	SettleLocked(ctx context.Context, tx *store.Store, plan Plan) (Plan, error)
}

// PlanState is a plan's figures derived from its ledger.
type PlanState struct {
	Balance       money.Agorot
	Profit        money.Agorot
	DepositsTotal money.Agorot
	InterestTotal money.Agorot
	// OpenMonthStart is the first day of the oldest month without credited interest;
	// effective dates before it are closed to new entries.
	OpenMonthStart calendar.Date
}

// Ledger reads a plan's entries and records deposits.
type Ledger struct {
	// Settler, when set, brings a plan up to date (due months, maturity) right after its row is locked.
	Settler Settler
	// AfterChange, when set, is called after the transaction of a non-dry-run Deposit, Withdraw,
	// PayOut, RollOver or Reverse has committed, once per affected kid. It never runs on failure
	// or dry run and cannot fail the request.
	AfterChange func(ctx context.Context, kidID int64)

	store *store.Store
	plans *Plans
	clock clock.Clock
	loc   *time.Location
}

// afterChange tells the AfterChange hook which kids' money just changed (each once, in order).
func (l *Ledger) afterChange(ctx context.Context, kidIDs ...int64) {
	if l.AfterChange == nil {
		return
	}
	var told []int64
	for _, id := range kidIDs {
		if !slices.Contains(told, id) {
			told = append(told, id)
			l.AfterChange(ctx, id)
		}
	}
}

func NewLedger(s *store.Store, plans *Plans, clk clock.Clock, loc *time.Location) *Ledger {
	return &Ledger{store: s, plans: plans, clock: clk, loc: loc}
}

// stateOf computes PlanState from entries (reversals included, flagged originals marked Reversed).
func stateOf(plan Plan, entries []Entry) PlanState {
	state := PlanState{OpenMonthStart: calendar.MonthStart(plan.OpenedOn)}
	for _, e := range entries {
		state.Balance += e.AmountAgorot
		if !isLive(e) {
			continue
		}
		switch e.Kind {
		case KindDeposit:
			state.DepositsTotal += e.AmountAgorot
		case KindInterest:
			state.InterestTotal += e.AmountAgorot
			state.Profit += e.AmountAgorot
			if e.InterestMonth != nil {
				if next := calendar.NextMonthStart(*e.InterestMonth); next.After(state.OpenMonthStart) {
					state.OpenMonthStart = next
				}
			}
		case KindBonus:
			state.Profit += e.AmountAgorot
		case KindWithdrawal, KindPayout:
			if e.ProfitPartAgorot != nil {
				state.Profit -= *e.ProfitPartAgorot
			}
		}
	}
	return state
}

// State derives a plan's balance, profit, deposit and interest totals and open month from its ledger.
func (l *Ledger) State(ctx context.Context, q Querier, plan Plan) (PlanState, error) {
	entries, err := store.Ledger{}.Entries(ctx, q, plan.ID)
	if err != nil {
		return PlanState{}, err
	}
	return stateOf(plan, entries), nil
}

// errDryRunRollback ends a dry run's transaction without committing: settling may have written
// interest and a status, and a preview must leave nothing behind.
var errDryRunRollback = errors.New("dry run: roll back")

func endDryRun(err error) error {
	if errors.Is(err, errDryRunRollback) {
		return nil
	}
	return err
}

// settle brings a just-locked plan up to date; without a Settler the plan is used as stored.
func (l *Ledger) settle(ctx context.Context, tx *store.Store, plan Plan) (Plan, error) {
	if l.Settler == nil {
		return plan, nil
	}
	return l.Settler.SettleLocked(ctx, tx, plan)
}

// Entries lists a plan's entries; a kid sees only their own plan and no zero-amount interest lines.
func (l *Ledger) Entries(ctx context.Context, actor Principal, planID int64) ([]Entry, error) {
	plan, err := l.plans.Get(ctx, actor, planID)
	if err != nil {
		return nil, err
	}
	entries, err := store.Ledger{}.Entries(ctx, l.store.DB(), plan.ID)
	if err != nil {
		return nil, err
	}
	if actor.Role != RoleKid {
		return entries, nil
	}
	visible := entries[:0]
	for _, e := range entries {
		if e.Kind == KindInterest && e.AmountAgorot == 0 {
			continue
		}
		visible = append(visible, e)
	}
	return visible, nil
}

// DepositInput is a parent's request to record a deposit. A nil EffectiveDate means today.
type DepositInput struct {
	PlanID        int64
	Amount        money.Agorot
	Source        string
	EffectiveDate *calendar.Date
	Note          string
	DryRun        bool
}

// DepositResult describes the deposit and what it leaves behind. Remaining caps are nil when the plan has no such cap.
type DepositResult struct {
	Entry               *Entry        `json:"entry"`
	BalanceAfter        money.Agorot  `json:"balance_after_agorot"`
	MonthlyCapRemaining *money.Agorot `json:"monthly_cap_remaining_agorot"`
	TotalCapRemaining   *money.Agorot `json:"total_cap_remaining_agorot"`
}

func sourceAccepted(plan Plan, source string) bool {
	switch source {
	case SourcePocketMoney:
		return plan.AcceptsPocketMoney
	case SourceExternal:
		return plan.AcceptsExternal
	}
	return false // rollover deposits are created only by the rollover operation
}

// Deposit records a deposit under the plan's row lock so concurrent deposits
// cannot both slip under a cap. A dry run applies every rule inside the same
// locked transaction but inserts and audits nothing, so its Entry carries no ID.
// maxNoteRunes caps the free-text note on deposits, take-outs and reversals.
const maxNoteRunes = 500

func checkNote(note string) error {
	if utf8.RuneCountInString(note) > maxNoteRunes {
		return ErrInvalidInput{"note must be at most 500 characters"}
	}
	return nil
}

func (l *Ledger) Deposit(ctx context.Context, actor Principal, in DepositInput) (DepositResult, error) {
	return l.DepositWith(ctx, actor, in, DepositHooks{})
}

// DepositHooks run inside the deposit's transaction. Either may be nil. A hook error fails and
// rolls back the whole deposit.
type DepositHooks struct {
	AfterLock   func(tx *store.Store, plan Plan) error              // plan row locked and settled; before any check
	AfterInsert func(tx *store.Store, plan Plan, entry Entry) error // entry and audit row written; never on a dry run
}

// DepositWith is Deposit with hooks that take part in the deposit's transaction. AfterChange still
// fires once, after commit, and never on a dry run.
func (l *Ledger) DepositWith(ctx context.Context, actor Principal, in DepositInput, hooks DepositHooks) (DepositResult, error) {
	if err := checkNote(in.Note); err != nil {
		return DepositResult{}, err
	}
	if in.Amount <= 0 || in.Amount > money.MaxAmount {
		return DepositResult{}, ErrInvalidInput{"amount_agorot must be a whole number from 1 up to the maximum amount"}
	}
	if in.Source != SourcePocketMoney && in.Source != SourceExternal && in.Source != SourceRollover {
		return DepositResult{}, ErrInvalidInput{"source must be pocket_money or external"}
	}
	var result DepositResult
	var changedKid int64 // set only when a deposit was really written
	err := l.store.InTx(ctx, func(tx *store.Store) error {
		plan, err := l.plans.LockForUpdate(ctx, tx.Tx(), in.PlanID)
		if err != nil {
			return err
		}
		if plan, err = l.settle(ctx, tx, plan); err != nil {
			return err
		}
		if hooks.AfterLock != nil {
			if err := hooks.AfterLock(tx, plan); err != nil {
				return err
			}
		}
		if plan.Status != "active" {
			return ErrPlanNotActive
		}
		if !sourceAccepted(plan, in.Source) {
			return ErrSourceNotAccepted
		}
		entries, err := store.Ledger{}.Entries(ctx, tx.Tx(), plan.ID)
		if err != nil {
			return err
		}
		today := calendar.Today(l.clock, l.loc)
		effective := today
		if in.EffectiveDate != nil {
			effective = *in.EffectiveDate
		}
		check, err := checkDepositFits(plan, entries, in.Amount, effective, today)
		if err != nil {
			return err
		}
		state, monthAfter, totalAfter := check.state, check.monthAfter, check.totalAfter

		source := in.Source
		entry := Entry{
			PlanID: plan.ID, Kind: KindDeposit, AmountAgorot: in.Amount, Source: &source,
			EffectiveDate: effective, Note: in.Note, CreatedBy: &actor.UserID, CreatedAt: l.clock.Now(),
		}
		if !in.DryRun {
			if entry, err = (store.Ledger{}).InsertDeposit(ctx, tx.Tx(), entry); err != nil {
				return err
			}
			err = audit.Record(ctx, tx.Tx(), actor.UserID, "deposit.create", "plan", plan.ID, map[string]any{
				"entry_id": entry.ID, "amount_agorot": in.Amount, "source": in.Source,
				"effective_date": effective.String(), "note": in.Note,
			})
			if err != nil {
				return err
			}
			if hooks.AfterInsert != nil {
				if err := hooks.AfterInsert(tx, plan, entry); err != nil {
					return err
				}
			}
			changedKid = plan.KidID
		}
		result = DepositResult{
			Entry: &entry, BalanceAfter: state.Balance + in.Amount,
			MonthlyCapRemaining: capRemaining(plan.MonthlyCapAgorot, monthAfter),
			TotalCapRemaining:   capRemaining(plan.TotalCapAgorot, totalAfter),
		}
		if in.DryRun {
			return errDryRunRollback
		}
		return nil
	})
	if err = endDryRun(err); errors.Is(err, store.ErrNotFound) {
		return DepositResult{}, ErrNotFound
	}
	if err == nil && changedKid != 0 {
		l.afterChange(ctx, changedKid)
	}
	return result, err
}

// depositCheck holds the figures a deposit that passed checkDepositFits leaves behind.
type depositCheck struct {
	state                  PlanState
	monthAfter, totalAfter money.Agorot
}

// checkDepositFits applies the date window and the monthly and total caps to a deposit.
// Callers check the plan's status and accepted source first. Shared by deposits and rollovers.
func checkDepositFits(plan Plan, entries []Entry, amount money.Agorot, effective, today calendar.Date) (depositCheck, error) {
	state := stateOf(plan, entries)
	if effective.Before(state.OpenMonthStart) || effective.Before(plan.OpenedOn) ||
		effective.After(today) || !effective.Before(plan.MaturesOn) {
		return depositCheck{}, ErrDateOutOfWindow
	}
	monthAfter, totalAfter := liveDepositsInMonth(entries, effective)+amount, state.DepositsTotal+amount
	if (plan.MonthlyCapAgorot != nil && monthAfter > *plan.MonthlyCapAgorot) ||
		(plan.TotalCapAgorot != nil && totalAfter > *plan.TotalCapAgorot) {
		return depositCheck{}, ErrCapExceeded
	}
	return depositCheck{state: state, monthAfter: monthAfter, totalAfter: totalAfter}, nil
}
