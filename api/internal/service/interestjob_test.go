package service_test

import (
	"context"
	"database/sql"
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/service"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/testutil"
)

// jobWorld is one kid with plans at 79.59% a year (5% a month), opened 2027-06-01 and
// maturing a year later unless a test says otherwise. The clock is set by each test.
type jobWorld struct {
	api    *testutil.API
	job    *service.InterestJob
	loc    *time.Location
	planID int64
	dadID  int64
}

func newJobWorld(t *testing.T) *jobWorld {
	t.Helper()
	api := testutil.NewAPI(t)
	plan := newPlanViaAPI(t, api)
	loc, err := time.LoadLocation("Asia/Jerusalem")
	if err != nil {
		t.Fatal(err)
	}
	w := &jobWorld{api: api, loc: loc, planID: plan.ID, job: service.NewInterestJob(api.Store, api.Clock, loc)}
	if err := api.DB.QueryRow(`SELECT id FROM users WHERE username = 'dad'`).Scan(&w.dadID); err != nil {
		t.Fatal(err)
	}
	w.configure(w.planID, "2027-06-01", "2027-06-01", "2028-06-01", 7959, 7959)
	return w
}

func (w *jobWorld) configure(planID int64, opened, bonusUntil, matures string, bonusBP, baseBP int) {
	w.api.T.Helper()
	_, err := w.api.DB.Exec(`UPDATE plans SET opened_on = $2, bonus_until = $3, matures_on = $4,
		bonus_rate_bp = $5, base_rate_bp = $6 WHERE id = $1`, planID, opened, bonusUntil, matures, bonusBP, baseBP)
	if err != nil {
		w.api.T.Fatal(err)
	}
}

// addPlan copies the first plan's terms into a second plan on the same kid.
func (w *jobWorld) addPlan() int64 {
	w.api.T.Helper()
	var id int64
	err := w.api.DB.QueryRow(`INSERT INTO plans (kid_id, plan_type_id, name, accepts_pocket_money, accepts_external,
			accepts_rollover, bonus_rate_bp, bonus_months, base_rate_bp, term_months, withdrawal_rule, penalty_months,
			tax_rate_bp, is_goal, opened_on, bonus_until, matures_on, created_by)
		SELECT kid_id, plan_type_id, 'Second', accepts_pocket_money, accepts_external, accepts_rollover,
			bonus_rate_bp, bonus_months, base_rate_bp, term_months, withdrawal_rule, penalty_months, tax_rate_bp,
			is_goal, opened_on, bonus_until, matures_on, created_by FROM plans WHERE id = $1 RETURNING id`, w.planID).Scan(&id)
	if err != nil {
		w.api.T.Fatal(err)
	}
	return id
}

func (w *jobWorld) deposit(planID int64, effective string, amount int64) {
	w.api.T.Helper()
	_, err := w.api.DB.Exec(`INSERT INTO ledger_entries (plan_id, kind, amount_agorot, source, effective_date, created_by)
		VALUES ($1, 'deposit', $2, 'external', $3, $4)`, planID, amount, effective, w.dadID)
	if err != nil {
		w.api.T.Fatal(err)
	}
}

func (w *jobWorld) today(day string) {
	w.api.T.Helper()
	d, err := calendar.Parse(day)
	if err != nil {
		w.api.T.Fatal(err)
	}
	w.api.Clock.Set(time.Date(d.Year, d.Month, d.Day, 10, 0, 0, 0, w.loc))
}

func (w *jobWorld) run() service.RunSummary {
	w.api.T.Helper()
	summary, err := w.job.Run(context.Background())
	if err != nil {
		w.api.T.Fatalf("Run: %v", err)
	}
	if len(summary.Errors) != 0 {
		w.api.T.Fatalf("Run errors: %v", summary.Errors)
	}
	return summary
}

type interestRow struct {
	Amount    int64
	Effective string
	Month     string
}

func (w *jobWorld) interest(planID int64) []interestRow {
	w.api.T.Helper()
	rows, err := w.api.DB.Query(`SELECT amount_agorot, effective_date::text, interest_month::text
		FROM ledger_entries WHERE plan_id = $1 AND kind = 'interest' ORDER BY interest_month`, planID)
	if err != nil {
		w.api.T.Fatal(err)
	}
	defer rows.Close()
	var out []interestRow
	for rows.Next() {
		var r interestRow
		if err := rows.Scan(&r.Amount, &r.Effective, &r.Month); err != nil {
			w.api.T.Fatal(err)
		}
		out = append(out, r)
	}
	return out
}

func (w *jobWorld) status(planID int64) string {
	w.api.T.Helper()
	var s string
	if err := w.api.DB.QueryRow(`SELECT status FROM plans WHERE id = $1`, planID).Scan(&s); err != nil {
		w.api.T.Fatal(err)
	}
	return s
}

func wantInterest(t *testing.T, got []interestRow, want ...interestRow) {
	t.Helper()
	if len(got) != len(want) {
		t.Fatalf("interest rows = %+v, want %+v", got, want)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("interest row %d = %+v, want %+v (all: %+v)", i, got[i], want[i], got)
		}
	}
}

func TestRun_CreditsCompletedMonth(t *testing.T) {
	w := newJobWorld(t)
	w.deposit(w.planID, "2027-06-01", 10000)
	w.today("2027-07-01")
	summary := w.run()
	wantInterest(t, w.interest(w.planID), interestRow{500, "2027-07-01", "2027-06-01"})
	if summary.EntriesWritten != 1 || summary.PlansProcessed != 1 {
		t.Errorf("summary = %+v, want 1 plan processed and 1 entry written", summary)
	}
}

func TestRun_DoesNothingMidMonth(t *testing.T) {
	w := newJobWorld(t)
	w.deposit(w.planID, "2027-06-01", 10000)
	w.today("2027-06-30")
	if summary := w.run(); summary.EntriesWritten != 0 {
		t.Errorf("EntriesWritten = %d, want 0", summary.EntriesWritten)
	}
	wantInterest(t, w.interest(w.planID))
}

func TestRun_IsIdempotent(t *testing.T) {
	w := newJobWorld(t)
	w.deposit(w.planID, "2027-06-01", 10000)
	w.today("2027-07-01")
	w.run()
	if summary := w.run(); summary.EntriesWritten != 0 {
		t.Errorf("second run wrote %d entries, want 0", summary.EntriesWritten)
	}
	wantInterest(t, w.interest(w.planID), interestRow{500, "2027-07-01", "2027-06-01"})
}

func TestRun_CatchesUpMissedMonths(t *testing.T) {
	w := newJobWorld(t)
	w.deposit(w.planID, "2027-06-01", 10000)
	w.today("2027-09-15")
	w.run()
	// Each month earns 5% on a balance that includes the interest credited before it.
	wantInterest(t, w.interest(w.planID),
		interestRow{500, "2027-07-01", "2027-06-01"},
		interestRow{525, "2027-08-01", "2027-07-01"},
		interestRow{551, "2027-09-01", "2027-08-01"},
	)
}

func TestRun_WritesZeroEntryForEmptyMonth(t *testing.T) {
	w := newJobWorld(t)
	w.today("2027-07-05")
	w.run()
	wantInterest(t, w.interest(w.planID), interestRow{0, "2027-07-01", "2027-06-01"})

	// The zero entry closes June to backdating.
	_, err := w.api.Ledger.Deposit(context.Background(), service.Principal{UserID: w.dadID, Role: service.RoleParent},
		service.DepositInput{PlanID: w.planID, Amount: 1000, Source: service.SourceExternal, EffectiveDate: &calendar.Date{Year: 2027, Month: 6, Day: 20}})
	if !errors.Is(err, service.ErrDateOutOfWindow) {
		t.Fatalf("backdated deposit err = %v, want ErrDateOutOfWindow", err)
	}
}

func TestRun_MaturityMidMonth(t *testing.T) {
	w := newJobWorld(t)
	w.configure(w.planID, "2027-06-01", "2027-06-01", "2027-06-16", 7959, 7959)
	w.deposit(w.planID, "2027-06-01", 10000)
	w.today("2027-06-16")
	w.run()
	// Only June 1-15 earn: 15 of 30 days at 5%.
	wantInterest(t, w.interest(w.planID), interestRow{250, "2027-06-16", "2027-06-01"})
	if got := w.status(w.planID); got != "matured" {
		t.Errorf("status = %q, want matured", got)
	}
	w.today("2027-07-20")
	if summary := w.run(); summary.EntriesWritten != 0 {
		t.Errorf("run after maturity wrote %d entries, want 0", summary.EntriesWritten)
	}
	wantInterest(t, w.interest(w.planID), interestRow{250, "2027-06-16", "2027-06-01"})
}

func TestRun_MaturityWithZeroBalanceCloses(t *testing.T) {
	w := newJobWorld(t)
	w.configure(w.planID, "2027-06-01", "2027-06-01", "2027-06-16", 7959, 7959)
	w.today("2027-06-16")
	w.run()
	wantInterest(t, w.interest(w.planID), interestRow{0, "2027-06-16", "2027-06-01"})
	if got := w.status(w.planID); got != "closed" {
		t.Errorf("status = %q, want closed", got)
	}
}

func TestRun_BonusToBaseSwitch(t *testing.T) {
	w := newJobWorld(t)
	w.configure(w.planID, "2027-06-01", "2027-06-10", "2028-06-01", 7959, 400)
	w.deposit(w.planID, "2027-06-01", 10000)
	w.today("2027-07-01")
	w.run()
	wantInterest(t, w.interest(w.planID), interestRow{173, "2027-07-01", "2027-06-01"})
}

func TestRun_MaturityOnFirstOfMonth(t *testing.T) {
	w := newJobWorld(t)
	w.configure(w.planID, "2028-05-01", "2028-05-01", "2028-06-01", 7959, 7959)
	w.deposit(w.planID, "2028-05-01", 10000)
	w.today("2028-06-01")
	w.run()
	// May is the plan's last month; June is never lived in, so it gets no entry.
	wantInterest(t, w.interest(w.planID), interestRow{500, "2028-06-01", "2028-05-01"})
	if got := w.status(w.planID); got != "matured" {
		t.Errorf("status = %q, want matured", got)
	}
	w.today("2028-07-20")
	if summary := w.run(); summary.EntriesWritten != 0 {
		t.Errorf("later run wrote %d entries, want 0", summary.EntriesWritten)
	}
	wantInterest(t, w.interest(w.planID), interestRow{500, "2028-06-01", "2028-05-01"})
}

func TestRun_CatchUpEndingInMaturity(t *testing.T) {
	w := newJobWorld(t)
	w.configure(w.planID, "2027-06-01", "2027-06-01", "2027-08-16", 7959, 7959)
	w.deposit(w.planID, "2027-06-01", 10000)
	w.today("2027-09-15")
	w.run()
	wantInterest(t, w.interest(w.planID),
		interestRow{500, "2027-07-01", "2027-06-01"},
		interestRow{525, "2027-08-01", "2027-07-01"},
		interestRow{267, "2027-08-16", "2027-08-01"},
	)
	if got := w.status(w.planID); got != "matured" {
		t.Errorf("status = %q, want matured", got)
	}
}

func TestRun_ConcurrentRunsCreditOnce(t *testing.T) {
	w := newJobWorld(t)
	planIDs := []int64{w.planID, w.addPlan(), w.addPlan()}
	for _, id := range planIDs {
		w.deposit(id, "2027-06-01", 10000)
	}
	w.today("2027-09-15")

	var wg sync.WaitGroup
	summaries := make([]service.RunSummary, 2)
	errs := make([]error, 2)
	start := make(chan struct{})
	for i := range summaries {
		wg.Add(1)
		go func() {
			defer wg.Done()
			<-start
			summaries[i], errs[i] = w.job.Run(context.Background())
		}()
	}
	close(start)
	wg.Wait()

	for i := range summaries {
		if errs[i] != nil || len(summaries[i].Errors) != 0 {
			t.Fatalf("run %d: err %v, summary errors %v", i, errs[i], summaries[i].Errors)
		}
	}
	if total := summaries[0].EntriesWritten + summaries[1].EntriesWritten; total != 9 {
		t.Errorf("entries written across both runs = %d, want 9", total)
	}
	for _, id := range planIDs {
		if got := w.interest(id); len(got) != 3 {
			t.Errorf("plan %d has %d interest entries, want 3: %+v", id, len(got), got)
		}
	}
}

func TestRun_OnePlanFailingDoesNotStopOthers(t *testing.T) {
	w := newJobWorld(t)
	otherID := w.addPlan()
	w.deposit(w.planID, "2027-06-01", 10000)
	w.deposit(otherID, "2027-06-01", 10000)
	w.today("2027-07-01")

	// The AfterMonthClosed hook runs inside the month's transaction, so failing it
	// for one plan rolls that plan's month back deterministically.
	failing := errors.New("injected failure")
	w.job.AfterMonthClosed = func(_ context.Context, _ *sql.Tx, plan service.Plan, _ calendar.Date) error {
		if plan.ID == w.planID {
			return failing
		}
		return nil
	}
	summary, err := w.job.Run(context.Background())
	if err != nil {
		t.Fatalf("Run: %v", err)
	}
	if len(summary.Errors) != 1 || !errors.Is(summary.Errors[0], failing) {
		t.Fatalf("summary errors = %v, want exactly the injected failure", summary.Errors)
	}
	wantInterest(t, w.interest(w.planID))
	wantInterest(t, w.interest(otherID), interestRow{500, "2027-07-01", "2027-06-01"})
	if summary.EntriesWritten != 1 {
		t.Errorf("EntriesWritten = %d, want 1", summary.EntriesWritten)
	}
}

func TestRun_SkipsMaturedAndClosedPlans(t *testing.T) {
	w := newJobWorld(t)
	closedID := w.addPlan()
	w.deposit(w.planID, "2027-06-01", 10000)
	w.deposit(closedID, "2027-06-01", 10000)
	for id, status := range map[int64]string{w.planID: "matured", closedID: "closed"} {
		if _, err := w.api.DB.Exec(`UPDATE plans SET status = $2 WHERE id = $1`, id, status); err != nil {
			t.Fatal(err)
		}
	}
	w.today("2027-09-15")
	if summary := w.run(); summary.PlansProcessed != 0 || summary.EntriesWritten != 0 {
		t.Errorf("summary = %+v, want nothing processed", summary)
	}
}

func TestRun_DeactivatedKidStillEarns(t *testing.T) {
	w := newJobWorld(t)
	w.deposit(w.planID, "2027-06-01", 10000)
	if _, err := w.api.DB.Exec(`UPDATE users SET active = false WHERE username = 'noa'`); err != nil {
		t.Fatal(err)
	}
	w.today("2027-07-01")
	w.run()
	wantInterest(t, w.interest(w.planID), interestRow{500, "2027-07-01", "2027-06-01"})
}

func TestNextInterestRun(t *testing.T) {
	loc, err := time.LoadLocation("Asia/Jerusalem")
	if err != nil {
		t.Fatal(err)
	}
	at := func(y int, m time.Month, d, h, min int) time.Time { return time.Date(y, m, d, h, min, 0, 0, loc) }
	tests := []struct {
		name      string
		now, want time.Time
	}{
		{"morning waits for the next midnight run", at(2027, 6, 15, 9, 0), at(2027, 6, 16, 0, 10)},
		{"before 00:10 runs later the same day", at(2027, 6, 15, 0, 5), at(2027, 6, 15, 0, 10)},
		{"exactly 00:10 moves to the next day", at(2027, 6, 15, 0, 10), at(2027, 6, 16, 0, 10)},
		{"month end rolls over", at(2027, 6, 30, 23, 59), at(2027, 7, 1, 0, 10)},
		{"clock in another zone is read in Jerusalem", time.Date(2027, 6, 14, 22, 30, 0, 0, time.UTC), at(2027, 6, 16, 0, 10)},
		{"across the spring clock change", at(2027, 3, 25, 12, 0), at(2027, 3, 26, 0, 10)},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := service.NextInterestRun(tt.now, loc); !got.Equal(tt.want) {
				t.Errorf("NextInterestRun(%v) = %v, want %v", tt.now, got, tt.want)
			}
		})
	}
}
