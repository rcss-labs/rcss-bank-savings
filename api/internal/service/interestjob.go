package service

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log"
	"time"

	"github.com/jackc/pgx/v5/pgconn"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/clock"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/interest"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
)

const (
	statusActive  = "active"
	statusMatured = "matured"
	statusClosed  = "closed"

	interestRunHour   = 0
	interestRunMinute = 10

	// idempotencyKeyRetention is how long a stored Idempotency-Key answer stays replayable.
	idempotencyKeyRetention = 24 * time.Hour
)

// RunSummary reports one pass of the interest job. Errors holds one entry per failed
// plan; a failing plan never stops the others.
type RunSummary struct {
	PlansProcessed int
	EntriesWritten int
	Errors         []error
}

// InterestJob credits every completed month of every active plan and matures plans.
type InterestJob struct {
	store *store.Store
	clock clock.Clock
	loc   *time.Location

	// AfterMonthClosed, when set, runs inside the month's transaction right after the
	// interest entry is written. An error rolls the month back. It also runs inside
	// money-operation transactions (deposits, take-outs, reversals) that settle a plan,
	// dry runs included, which are rolled back; it must use only the given tx, must never pay
	// from inside it, and an error there fails the money operation that triggered the settle.
	AfterMonthClosed func(ctx context.Context, tx *sql.Tx, plan Plan, month calendar.Date) error

	// AfterRun, when set, is called once at the end of every Run, after all plans, also when the
	// plans could not be listed (the summary then shows nothing was processed). An error is added
	// to RunSummary.Errors and never stops the run. ctx may already be cancelled (Run stops early
	// then): implementations should check ctx.Err().
	AfterRun func(ctx context.Context, summary RunSummary) error

	// PollEvery is how often Start checks the clock for the next run.
	PollEvery time.Duration
}

func NewInterestJob(s *store.Store, clk clock.Clock, loc *time.Location) *InterestJob {
	return &InterestJob{store: s, clock: clk, loc: loc, PollEvery: time.Minute}
}

// Run credits all interest that is due. It returns an error only when plans cannot be
// listed; per-plan failures go to RunSummary.Errors.
func (j *InterestJob) Run(ctx context.Context) (RunSummary, error) {
	var summary RunSummary
	// Housekeeping rides on the daily run; a failure here must not stop the interest.
	if _, err := j.store.DeleteIdempotencyKeysBefore(ctx, j.clock.Now().Add(-idempotencyKeyRetention)); err != nil {
		summary.Errors = append(summary.Errors, fmt.Errorf("clean up idempotency keys: %w", err))
	}
	planIDs, err := j.store.ActivePlanIDs(ctx)
	if err != nil {
		summary.Errors = append(summary.Errors, j.runAfterRun(ctx, summary)...)
		return summary, fmt.Errorf("list active plans: %w", err)
	}
	for _, planID := range planIDs {
		if err := ctx.Err(); err != nil {
			summary.Errors = append(summary.Errors, err)
			break
		}
		summary.PlansProcessed++
		written, err := j.processPlan(ctx, planID)
		summary.EntriesWritten += written
		if err != nil {
			summary.Errors = append(summary.Errors, fmt.Errorf("plan %d: %w", planID, err))
		}
	}
	summary.Errors = append(summary.Errors, j.runAfterRun(ctx, summary)...)
	return summary, nil
}

// runAfterRun calls the AfterRun hook and returns its failure, if any, as a list to append.
func (j *InterestJob) runAfterRun(ctx context.Context, summary RunSummary) []error {
	if j.AfterRun == nil {
		return nil
	}
	if err := j.AfterRun(ctx, summary); err != nil {
		return []error{fmt.Errorf("after run: %w", err)}
	}
	return nil
}

// processPlan closes the plan's due months one transaction at a time, oldest first.
func (j *InterestJob) processPlan(ctx context.Context, planID int64) (written int, err error) {
	var lastOpenMonth calendar.Date
	for {
		if err := ctx.Err(); err != nil {
			return written, err
		}
		wrote, more, openMonth, err := j.closeNextMonth(ctx, planID)
		if wrote {
			written++
		}
		if err == nil && more && openMonth == lastOpenMonth {
			return written, fmt.Errorf("open month %s did not advance", openMonth)
		}
		lastOpenMonth = openMonth
		if err != nil {
			return written, err
		}
		if !more {
			return written, nil
		}
	}
}

// interestMonthIndex is the unique index on (plan_id, interest_month) for interest entries.
const interestMonthIndex = "ledger_entries_interest_month_key"

// errAlreadyCredited marks a unique violation on (plan, interest_month): another run won the race.
var errAlreadyCredited = errors.New("interest for this month was already credited")

// closeNextMonth handles the plan's open month in its own transaction with the plan row
// locked. wrote says an entry was committed; more says the caller should look again.
func (j *InterestJob) closeNextMonth(ctx context.Context, planID int64) (wrote, more bool, openMonth calendar.Date, err error) {
	err = j.store.InTx(ctx, func(tx *store.Store) error {
		plan, err := tx.PlanForUpdate(ctx, planID)
		if err != nil {
			return err
		}
		closed, updated, month, err := j.closeOpenMonth(ctx, tx, plan)
		openMonth = month
		if err != nil {
			return err
		}
		wrote = closed
		more = closed && updated.Status == statusActive
		return nil
	})
	if errors.Is(err, errAlreadyCredited) {
		// The transaction rolled back; the other run's entry is there on the next look.
		return false, true, openMonth, nil
	}
	if err != nil {
		return false, false, openMonth, err
	}
	return wrote, more, openMonth, nil
}

// SettleLocked brings a plan whose row the caller has locked in tx up to date: it credits every
// completed month without interest, oldest first, and when today is on or after MaturesOn also the
// final part-month, then marks the plan matured. Money operations call it right after taking the
// lock, so they never trust a status the daily job has not yet written. Plans that are not active
// are returned unchanged.
func (j *InterestJob) SettleLocked(ctx context.Context, tx *store.Store, plan Plan) (Plan, error) {
	for plan.Status == statusActive {
		closed, updated, _, err := j.closeOpenMonth(ctx, tx, plan)
		if err != nil {
			return plan, err
		}
		plan = updated
		if !closed {
			break
		}
	}
	return plan, nil
}

// closeOpenMonth is the one implementation of "close a month". With the plan row locked in tx it
// credits the plan's open month if that month is over (or the plan has matured within it), runs
// AfterMonthClosed, and sets the plan matured or closed when this was its last month. It returns
// whether it wrote an entry, the plan as it now stands, and the month it looked at.
func (j *InterestJob) closeOpenMonth(ctx context.Context, tx *store.Store, plan Plan) (closed bool, updated Plan, month calendar.Date, err error) {
	updated = plan
	if plan.Status != statusActive {
		return false, updated, month, nil
	}
	// Read the ledger only after taking the lock so a concurrent run's entry is visible.
	entries, err := store.Ledger{}.Entries(ctx, tx.DB(), plan.ID)
	if err != nil {
		return false, updated, month, err
	}
	state := stateOf(plan, entries)
	month = state.OpenMonthStart
	today := calendar.Today(j.clock, j.loc)
	nextMonth := calendar.NextMonthStart(month)

	maturesThisMonth := !plan.MaturesOn.Before(month) && plan.MaturesOn.Before(nextMonth)
	var effective calendar.Date
	maturing := false
	switch {
	case maturesThisMonth && !plan.MaturesOn.After(today):
		effective, maturing = plan.MaturesOn, true
	case !nextMonth.After(today):
		effective = nextMonth
		// Maturing on the 1st makes this the plan's last month; the next one is never lived in.
		maturing = nextMonth == plan.MaturesOn
	default:
		return false, updated, month, nil // the open month is still running
	}

	amount := interest.ForMonth(month, balanceBefore(entries, month), movementsIn(entries, month), interest.Terms{
		BonusRateBP: plan.BonusRateBP, BaseRateBP: plan.BaseRateBP, BonusUntil: plan.BonusUntil, MaturesOn: plan.MaturesOn,
	})
	monthCopy := month
	if _, err := (store.Ledger{}).InsertInterest(ctx, tx.Tx(), Entry{
		PlanID: plan.ID, AmountAgorot: amount, EffectiveDate: effective, InterestMonth: &monthCopy,
	}); err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == uniqueViolationCode && pgErr.ConstraintName == interestMonthIndex {
			return false, updated, month, errAlreadyCredited
		}
		return false, updated, month, err
	}
	if j.AfterMonthClosed != nil {
		if err := j.AfterMonthClosed(ctx, tx.Tx(), plan, month); err != nil {
			return false, updated, month, err
		}
	}
	if maturing {
		// Matured unless the final entry leaves nothing; the final interest is never negative.
		finalStatus := statusMatured
		if state.Balance+amount == 0 {
			finalStatus = statusClosed
		}
		if err := tx.SetPlanStatus(ctx, plan.ID, finalStatus); err != nil {
			return false, updated, month, err
		}
		updated.Status = finalStatus
	}
	return true, updated, month, nil
}

// balanceBefore is the closing balance of the day before the month: every entry, reversals
// included, dated before the month starts.
func balanceBefore(entries []Entry, month calendar.Date) money.Agorot {
	var balance money.Agorot
	for _, e := range entries {
		if e.EffectiveDate.Before(month) {
			balance += e.AmountAgorot
		}
	}
	return balance
}

// movementsIn lists the entries dated within the month. Interest for the previous month is
// dated the first of this month, so it counts here, never in the month it was earned for.
func movementsIn(entries []Entry, month calendar.Date) []interest.Movement {
	next := calendar.NextMonthStart(month)
	var movements []interest.Movement
	for _, e := range entries {
		if !e.EffectiveDate.Before(month) && e.EffectiveDate.Before(next) {
			movements = append(movements, interest.Movement{Date: e.EffectiveDate, Amount: e.AmountAgorot})
		}
	}
	return movements
}

// NextInterestRun is the next 00:10 in loc strictly after now.
func NextInterestRun(now time.Time, loc *time.Location) time.Time {
	local := now.In(loc)
	next := time.Date(local.Year(), local.Month(), local.Day(), interestRunHour, interestRunMinute, 0, 0, loc)
	if !next.After(local) {
		next = time.Date(local.Year(), local.Month(), local.Day()+1, interestRunHour, interestRunMinute, 0, 0, loc)
	}
	return next
}

// Start blocks: it runs the job once at once, then every day at 00:10 in the job's zone,
// logging each summary, until ctx ends. Call it in its own goroutine.
func (j *InterestJob) Start(ctx context.Context) {
	for ctx.Err() == nil {
		j.runAndLog(ctx)
		next := NextInterestRun(j.clock.Now(), j.loc)
		// Timers pause while the host sleeps, so poll the clock instead of waiting once.
		for j.clock.Now().Before(next) {
			select {
			case <-ctx.Done():
				return
			case <-time.After(j.PollEvery):
			}
		}
	}
}

func (j *InterestJob) runAndLog(ctx context.Context) {
	summary, err := j.Run(ctx)
	if err != nil {
		log.Printf("interest job: %v", err)
		return
	}
	log.Printf("interest job: %d plans processed, %d entries written, %d errors",
		summary.PlansProcessed, summary.EntriesWritten, len(summary.Errors))
	for _, e := range summary.Errors {
		log.Printf("interest job: %v", e)
	}
}
