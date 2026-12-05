package service_test

import (
	"context"
	"errors"
	"slices"
	"testing"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/audit"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/service"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
)

func countInterestRows(t *testing.T, w *jobWorld) int {
	t.Helper()
	var n int
	if err := w.api.DB.QueryRow(`SELECT count(*) FROM ledger_entries WHERE kind = 'interest'`).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func TestRun_CallsAfterRunOnceAfterAllPlans(t *testing.T) {
	w := newJobWorld(t)
	w.addPlan()
	w.today("2027-07-02")
	var interestRowsSeen []int
	w.job.AfterRun = func(context.Context, service.RunSummary) error {
		interestRowsSeen = append(interestRowsSeen, countInterestRows(t, w))
		return nil
	}
	w.run()
	if !slices.Equal(interestRowsSeen, []int{2}) {
		t.Fatalf("AfterRun saw interest row counts %v, want one call that saw both plans' June interest ([2])", interestRowsSeen)
	}
}

func TestRun_AfterRunErrorIsReportedNotFatal(t *testing.T) {
	w := newJobWorld(t)
	w.today("2027-07-02")
	boom := errors.New("engine failed")
	w.job.AfterRun = func(context.Context, service.RunSummary) error { return boom }
	summary, err := w.job.Run(context.Background())
	if err != nil {
		t.Fatalf("Run returned %v, want the failure only in the summary", err)
	}
	if len(summary.Errors) != 1 || !errors.Is(summary.Errors[0], boom) {
		t.Fatalf("summary errors = %v, want exactly the AfterRun error", summary.Errors)
	}
	if summary.EntriesWritten != 1 {
		t.Fatalf("entries written = %d, want the plan's interest to be written anyway", summary.EntriesWritten)
	}
}

// changeWorld is a kid with two plans that both accept rollovers; the first holds money.
type changeWorld struct {
	*jobWorld
	dad    service.Principal
	kidID  int64
	target int64
	calls  []int64
	seen   []int
}

func newChangeWorld(t *testing.T) *changeWorld {
	t.Helper()
	w := newJobWorld(t)
	w.today("2027-06-15")
	cw := &changeWorld{jobWorld: w, dad: service.Principal{UserID: w.dadID, Role: service.RoleParent}}
	if err := w.api.DB.QueryRow(`SELECT kid_id FROM plans WHERE id = $1`, w.planID).Scan(&cw.kidID); err != nil {
		t.Fatal(err)
	}
	cw.target = w.addPlan()
	if _, err := w.api.DB.Exec(`UPDATE plans SET accepts_rollover = true`); err != nil {
		t.Fatal(err)
	}
	w.api.Ledger.AfterChange = func(_ context.Context, kidID int64) {
		cw.calls = append(cw.calls, kidID)
		cw.seen = append(cw.seen, cw.ledgerRows())
	}
	return cw
}

func (cw *changeWorld) ledgerRows() int {
	var n int
	if err := cw.api.DB.QueryRow(`SELECT count(*) FROM ledger_entries`).Scan(&n); err != nil {
		cw.api.T.Fatal(err)
	}
	return n
}

// expectOneCall asserts the operation that just ran produced exactly one callback for the kid, at a
// moment when its ledger rows were already visible to another connection.
func (cw *changeWorld) expectOneCall(t *testing.T, name string, rowsBefore int) {
	t.Helper()
	if !slices.Equal(cw.calls, []int64{cw.kidID}) {
		t.Fatalf("%s: AfterChange calls = %v, want exactly [%d]", name, cw.calls, cw.kidID)
	}
	if after := cw.ledgerRows(); cw.seen[0] != after || after == rowsBefore {
		t.Fatalf("%s: callback saw %d ledger rows, want the committed %d (before: %d)", name, cw.seen[0], after, rowsBefore)
	}
	cw.calls, cw.seen = nil, nil
}

func TestLedger_AfterChange_CalledAfterCommit(t *testing.T) {
	cw := newChangeWorld(t)
	ctx := context.Background()
	ledger := cw.api.Ledger

	before := cw.ledgerRows()
	if _, err := ledger.Deposit(ctx, cw.dad, service.DepositInput{PlanID: cw.planID, Amount: 100000, Source: service.SourceExternal}); err != nil {
		t.Fatal(err)
	}
	cw.expectOneCall(t, "deposit", before)

	before = cw.ledgerRows()
	withdrawal, err := ledger.Withdraw(ctx, cw.dad, service.WithdrawInput{PlanID: cw.planID, Amount: 1000})
	if err != nil {
		t.Fatal(err)
	}
	cw.expectOneCall(t, "withdrawal", before)

	before = cw.ledgerRows()
	if _, err := ledger.Reverse(ctx, cw.dad, service.ReverseInput{EntryID: withdrawal.Entries[0].ID}); err != nil {
		t.Fatal(err)
	}
	cw.expectOneCall(t, "reversal", before)

	if _, err := cw.api.DB.Exec(`UPDATE plans SET status = 'matured' WHERE id = $1`, cw.planID); err != nil {
		t.Fatal(err)
	}
	before = cw.ledgerRows()
	if _, err := ledger.PayOut(ctx, cw.dad, service.PayOutInput{PlanID: cw.planID, Amount: 1000}); err != nil {
		t.Fatal(err)
	}
	cw.expectOneCall(t, "payout", before)

	before = cw.ledgerRows()
	if _, err := ledger.RollOver(ctx, cw.dad, service.RollOverInput{PlanID: cw.planID, TargetPlanID: cw.target, Amount: money.Agorot(1000), ChargeTax: true}); err != nil {
		t.Fatal(err)
	}
	cw.expectOneCall(t, "rollover (two plans, one kid)", before)

	// Reversing the rollover touches both plans of the one kid and still tells the kid once.
	var payout int64
	if err := cw.api.DB.QueryRow(`SELECT max(id) FROM ledger_entries WHERE kind = 'payout'`).Scan(&payout); err != nil {
		t.Fatal(err)
	}
	before = cw.ledgerRows()
	if _, err := ledger.Reverse(ctx, cw.dad, service.ReverseInput{EntryID: payout}); err != nil {
		t.Fatal(err)
	}
	cw.expectOneCall(t, "reversal of a rollover (two plans, one kid)", before)
}

func TestLedger_AfterChange_NotCalledOnDryRunOrFailure(t *testing.T) {
	cw := newChangeWorld(t)
	ctx := context.Background()
	ledger := cw.api.Ledger
	if _, err := ledger.Deposit(ctx, cw.dad, service.DepositInput{PlanID: cw.planID, Amount: 5000, Source: service.SourceExternal}); err != nil {
		t.Fatal(err)
	}
	deposit := cw.ledgerEntryID(t)
	cw.calls, cw.seen = nil, nil

	if _, err := ledger.Deposit(ctx, cw.dad, service.DepositInput{PlanID: cw.planID, Amount: 100, Source: service.SourceExternal, DryRun: true}); err != nil {
		t.Fatal(err)
	}
	if _, err := ledger.Withdraw(ctx, cw.dad, service.WithdrawInput{PlanID: cw.planID, Amount: 100, DryRun: true}); err != nil {
		t.Fatal(err)
	}
	if _, err := ledger.Reverse(ctx, cw.dad, service.ReverseInput{EntryID: deposit, DryRun: true}); err != nil {
		t.Fatal(err)
	}
	if _, err := cw.api.DB.Exec(`UPDATE plans SET status = 'matured' WHERE id = $1`, cw.planID); err != nil {
		t.Fatal(err)
	}
	if _, err := ledger.PayOut(ctx, cw.dad, service.PayOutInput{PlanID: cw.planID, Amount: 100, DryRun: true}); err != nil {
		t.Fatal(err)
	}
	if _, err := ledger.RollOver(ctx, cw.dad, service.RollOverInput{PlanID: cw.planID, TargetPlanID: cw.target, Amount: 100, ChargeTax: true, DryRun: true}); err != nil {
		t.Fatal(err)
	}
	if _, err := cw.api.DB.Exec(`UPDATE plans SET status = 'active' WHERE id = $1`, cw.planID); err != nil {
		t.Fatal(err)
	}
	if _, err := ledger.Withdraw(ctx, cw.dad, service.WithdrawInput{PlanID: cw.planID, Amount: 999999}); !errors.Is(err, service.ErrNegativeBalance) {
		t.Fatalf("overdrawing withdrawal error = %v, want ErrNegativeBalance", err)
	}
	if _, err := ledger.Deposit(ctx, cw.dad, service.DepositInput{PlanID: cw.planID, Amount: -5, Source: service.SourceExternal}); err == nil {
		t.Fatal("a negative deposit was accepted")
	}
	if len(cw.calls) != 0 {
		t.Fatalf("AfterChange called %v for dry runs and failures, want no calls", cw.calls)
	}
}

func (cw *changeWorld) ledgerEntryID(t *testing.T) int64 {
	t.Helper()
	var id int64
	if err := cw.api.DB.QueryRow(`SELECT max(id) FROM ledger_entries WHERE kind = 'deposit'`).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return id
}

func TestRecordSystem_WritesNullActor(t *testing.T) {
	w := newJobWorld(t)
	err := w.api.Store.InTx(context.Background(), func(tx *store.Store) error {
		return audit.RecordSystem(context.Background(), tx.Tx(), "award.paid", "award", 7, map[string]any{"amount_agorot": 500})
	})
	if err != nil {
		t.Fatal(err)
	}
	var actorIsNull bool
	var subjectType string
	var subjectID int64
	var amount int64
	err = w.api.DB.QueryRow(`SELECT actor_id IS NULL, subject_type, subject_id, (detail->>'amount_agorot')::bigint
		FROM audit_log WHERE action = 'award.paid'`).Scan(&actorIsNull, &subjectType, &subjectID, &amount)
	if err != nil {
		t.Fatalf("no award.paid audit row: %v", err)
	}
	if !actorIsNull || subjectType != "award" || subjectID != 7 || amount != 500 {
		t.Fatalf("audit row = actor null %v, %s %d, amount %d; want a null actor, award 7, 500", actorIsNull, subjectType, subjectID, amount)
	}
}

func (cw *changeWorld) auditRows() int {
	var n int
	if err := cw.api.DB.QueryRow(`SELECT count(*) FROM audit_log`).Scan(&n); err != nil {
		cw.api.T.Fatal(err)
	}
	return n
}

func TestLedger_DepositWith_HooksRunInsideTheTransaction(t *testing.T) {
	cw := newChangeWorld(t)
	ctx := context.Background()
	in := service.DepositInput{PlanID: cw.planID, Amount: 1000, Source: service.SourceExternal}
	rowsBefore, auditBefore := cw.ledgerRows(), cw.auditRows()

	boom := errors.New("hook failed")
	var lockedPlan int64
	_, err := cw.api.Ledger.DepositWith(ctx, cw.dad, in, service.DepositHooks{
		AfterLock: func(_ *store.Store, plan service.Plan) error { lockedPlan = plan.ID; return nil },
		AfterInsert: func(_ *store.Store, _ service.Plan, entry service.Entry) error {
			if entry.ID == 0 {
				t.Error("AfterInsert saw an entry without an ID")
			}
			return boom
		},
	})
	if !errors.Is(err, boom) {
		t.Fatalf("err = %v, want the AfterInsert error", err)
	}
	if lockedPlan != cw.planID {
		t.Errorf("AfterLock saw plan %d, want %d", lockedPlan, cw.planID)
	}
	if cw.ledgerRows() != rowsBefore || cw.auditRows() != auditBefore || len(cw.calls) != 0 {
		t.Fatalf("a failed hook left rows %d->%d, audit %d->%d, AfterChange calls %v; want nothing written",
			rowsBefore, cw.ledgerRows(), auditBefore, cw.auditRows(), cw.calls)
	}

	hooked := 0
	count := func() error { hooked++; return nil }
	if _, err := cw.api.Ledger.DepositWith(ctx, cw.dad, in, service.DepositHooks{
		AfterLock:   func(*store.Store, service.Plan) error { return count() },
		AfterInsert: func(*store.Store, service.Plan, service.Entry) error { return count() },
	}); err != nil {
		t.Fatal(err)
	}
	if hooked != 2 {
		t.Errorf("hooks ran %d times, want 2", hooked)
	}
	cw.expectOneCall(t, "deposit with hooks", rowsBefore)
}

func TestLedger_DepositWith_DryRunSkipsAfterInsert(t *testing.T) {
	cw := newChangeWorld(t)
	rowsBefore, auditBefore := cw.ledgerRows(), cw.auditRows()
	lockRan, insertRan := false, false
	_, err := cw.api.Ledger.DepositWith(context.Background(), cw.dad,
		service.DepositInput{PlanID: cw.planID, Amount: 1000, Source: service.SourceExternal, DryRun: true},
		service.DepositHooks{
			AfterLock:   func(*store.Store, service.Plan) error { lockRan = true; return nil },
			AfterInsert: func(*store.Store, service.Plan, service.Entry) error { insertRan = true; return nil },
		})
	if err != nil {
		t.Fatal(err)
	}
	if !lockRan || insertRan {
		t.Errorf("AfterLock ran = %v, AfterInsert ran = %v, want true and false", lockRan, insertRan)
	}
	if cw.ledgerRows() != rowsBefore || cw.auditRows() != auditBefore || len(cw.calls) != 0 {
		t.Errorf("a dry run wrote rows or called AfterChange")
	}
}
