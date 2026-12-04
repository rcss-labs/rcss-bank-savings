package service_test

import (
	"context"
	"errors"
	"sync"
	"testing"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/service"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/testutil"
)

// awardWorld is a parent and a kid with two open plans, on 2026-06-15, with a 5000 monthly bonus limit.
type awardWorld struct {
	api          *testutil.API
	ctx          context.Context
	dad          service.Principal
	kidID        int64
	planA, planB int64
	achievements []int64 // distinct achievement ids, so one kid can hold several awards
	next         int
}

func newAwardWorld(t *testing.T) *awardWorld {
	t.Helper()
	api := testutil.NewAPI(t)
	plan := newPlanViaAPI(t, api)
	w := &awardWorld{api: api, ctx: t.Context(), kidID: plan.KidID, planA: plan.ID}
	if err := api.DB.QueryRow(`SELECT id FROM users WHERE username = 'dad'`).Scan(&w.dad.UserID); err != nil {
		t.Fatal(err)
	}
	w.dad.Role = service.RoleParent
	w.planB = w.openPlan(plan.KidID, plan.PlanTypeID)
	rows, err := api.DB.Query(`SELECT id FROM achievements ORDER BY id`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			t.Fatal(err)
		}
		w.achievements = append(w.achievements, id)
	}
	w.setLimit(5000)
	return w
}

func (w *awardWorld) openPlan(kidID, planTypeID int64) int64 {
	w.api.T.Helper()
	res := w.api.LoginAs("dad", parentPassword).Do("POST", "/api/v1/plans", map[string]any{"kid_id": kidID, "plan_type_id": planTypeID, "name": "Second"})
	if res.Status != 201 {
		w.api.T.Fatalf("open plan: %d %s", res.Status, res.Body)
	}
	var plan service.Plan
	res.JSON(&plan)
	return plan.ID
}

func (w *awardWorld) setLimit(limit int64) {
	w.api.T.Helper()
	if _, err := w.api.DB.Exec(`UPDATE reward_settings SET monthly_bonus_limit_agorot = $1 WHERE kid_id IS NULL`, limit); err != nil {
		w.api.T.Fatal(err)
	}
}

// award creates a due award for the kid; target may be nil (placement then decides).
func (w *awardWorld) award(bonus int64, target *int64) service.Award {
	w.api.T.Helper()
	return w.awardFor(w.kidID, bonus, target)
}

func (w *awardWorld) awardFor(kidID, bonus int64, target *int64) service.Award {
	w.api.T.Helper()
	june := calendar.Date{Year: 2026, Month: 6, Day: 1}
	w.next++
	created, ok, err := w.api.Awards.Create(w.ctx, w.api.DB, service.NewAward{
		KidID: kidID, SourceKind: "achievement", RuleID: w.achievements[w.next-1], Title: "Award " + string(rune('A'+w.next-1)),
		RecapMonth: june, EarnedOn: calendar.Date{Year: 2026, Month: 6, Day: 15}, Bonus: money.Agorot(bonus), TargetPlanID: target,
		PlacementFrom: june, PlacementTo: calendar.Date{Year: 2026, Month: 6, Day: 30},
	})
	if err != nil || !ok {
		w.api.T.Fatalf("create award: created=%v err=%v", ok, err)
	}
	return created
}

func (w *awardWorld) pocketMoney(planID, amount int64) {
	w.api.T.Helper()
	_, err := w.api.Ledger.Deposit(w.ctx, w.dad, service.DepositInput{PlanID: planID, Amount: money.Agorot(amount), Source: service.SourcePocketMoney})
	if err != nil {
		w.api.T.Fatal(err)
	}
}

func (w *awardWorld) get(id int64) service.Award {
	w.api.T.Helper()
	all, err := w.api.Awards.List(w.ctx, service.AwardFilter{})
	if err != nil {
		w.api.T.Fatal(err)
	}
	for _, a := range all {
		if a.ID == id {
			return a
		}
	}
	w.api.T.Fatalf("award %d not listed", id)
	return service.Award{}
}

func (w *awardWorld) bonusEntries() []int64 {
	w.api.T.Helper()
	rows, err := w.api.DB.Query(`SELECT amount_agorot FROM ledger_entries WHERE kind = 'bonus' ORDER BY id`)
	if err != nil {
		w.api.T.Fatal(err)
	}
	defer rows.Close()
	var out []int64
	for rows.Next() {
		var v int64
		if err := rows.Scan(&v); err != nil {
			w.api.T.Fatal(err)
		}
		out = append(out, v)
	}
	return out
}

func (w *awardWorld) payDue() int {
	w.api.T.Helper()
	n, err := w.api.Awards.PayDue(w.ctx, nil)
	if err != nil {
		w.api.T.Fatal(err)
	}
	return n
}

func wantStatus(t *testing.T, got service.Award, status, reason string) {
	t.Helper()
	gotReason := ""
	if got.WaitingReason != nil {
		gotReason = *got.WaitingReason
	}
	if got.Status != status || gotReason != reason {
		t.Fatalf("award %q is %s/%q, want %s/%q", got.Title, got.Status, gotReason, status, reason)
	}
}

func TestPayDue_PaysIntoNamedPlan(t *testing.T) {
	w := newAwardWorld(t)
	a := w.award(2000, &w.planB)
	if n := w.payDue(); n != 1 {
		t.Fatalf("paid %d, want 1", n)
	}
	got := w.get(a.ID)
	wantStatus(t, got, "paid", "")
	var planID int64
	if err := w.api.DB.QueryRow(`SELECT plan_id FROM ledger_entries WHERE id = $1`, *got.LedgerEntryID).Scan(&planID); err != nil || planID != w.planB {
		t.Fatalf("bonus went to plan %d (%v), want %d", planID, err, w.planB)
	}
}

func TestPayDue_PaysIntoPlanWithMostPocketMoney(t *testing.T) {
	w := newAwardWorld(t)
	w.pocketMoney(w.planA, 3000)
	w.pocketMoney(w.planB, 5000)
	a := w.award(1000, nil)
	w.payDue()
	got := w.get(a.ID)
	wantStatus(t, got, "paid", "")
	var planID int64
	if err := w.api.DB.QueryRow(`SELECT plan_id FROM ledger_entries WHERE id = $1`, *got.LedgerEntryID).Scan(&planID); err != nil || planID != w.planB {
		t.Fatalf("bonus went to plan %d (%v), want the 5000 plan %d", planID, err, w.planB)
	}
}

func TestPayDue_NoPocketMoneyPlan_WaitsForPlacement(t *testing.T) {
	w := newAwardWorld(t)
	a := w.award(1000, nil)
	if n := w.payDue(); n != 0 {
		t.Fatalf("paid %d, want 0", n)
	}
	wantStatus(t, w.get(a.ID), "waiting", "no_plan")
	if len(w.bonusEntries()) != 0 {
		t.Fatal("a bonus was written without a plan")
	}
}

func TestPayDue_MonthlyLimit(t *testing.T) {
	w := newAwardWorld(t)
	first, second, third := w.award(3000, &w.planA), w.award(3000, &w.planA), w.award(2000, &w.planA)
	if n := w.payDue(); n != 2 {
		t.Fatalf("paid %d, want 2", n)
	}
	wantStatus(t, w.get(first.ID), "paid", "")
	got := w.get(second.ID)
	wantStatus(t, got, "waiting", "monthly_limit")
	if got.TargetPlanID == nil || *got.TargetPlanID != w.planA {
		t.Fatalf("waiting award target = %v, want the plan kept (%d)", got.TargetPlanID, w.planA)
	}
	wantStatus(t, w.get(third.ID), "paid", "")
}

func TestPayDue_LimitZero_EverythingWaits(t *testing.T) {
	w := newAwardWorld(t)
	w.setLimit(0)
	a := w.award(100, &w.planA)
	if n := w.payDue(); n != 0 {
		t.Fatalf("paid %d, want 0", n)
	}
	wantStatus(t, w.get(a.ID), "waiting", "monthly_limit")
}

func TestPayDue_LimitCountsManualAndApprovedBonuses(t *testing.T) {
	w := newAwardWorld(t)
	manual, err := w.api.Awards.ManualBonus(w.ctx, w.dad, service.ManualBonusInput{PlanID: w.planA, Amount: 4000, Note: "Well done"})
	if err != nil {
		t.Fatal(err)
	}
	over := w.award(2000, &w.planA)
	w.payDue()
	wantStatus(t, w.get(over.ID), "waiting", "monthly_limit")

	// An approved-past-limit bonus counts toward the month: 4000 manual + 2000 approved = 6000 > 5000.
	if _, err := w.api.Awards.Approve(w.ctx, w.dad, over.ID, nil); err != nil {
		t.Fatal(err)
	}
	stillOver := w.award(100, &w.planA)
	w.payDue()
	wantStatus(t, w.get(stillOver.ID), "waiting", "monthly_limit")

	// A reversed bonus no longer counts.
	if _, err := w.api.Ledger.Reverse(w.ctx, w.dad, service.ReverseInput{EntryID: manual.Entry.ID}); err != nil {
		t.Fatal(err)
	}
	if _, err := w.api.Ledger.Reverse(w.ctx, w.dad, service.ReverseInput{EntryID: *w.get(over.ID).LedgerEntryID}); err != nil {
		t.Fatal(err)
	}
	afterReversal := w.award(2000, &w.planA)
	w.payDue()
	wantStatus(t, w.get(afterReversal.ID), "paid", "")

	// A bonus dated last month does not count; 2000 + 3000 is exactly the limit.
	if _, err := w.api.DB.Exec(`INSERT INTO ledger_entries (plan_id, kind, amount_agorot, effective_date, note)
		VALUES ($1, 'bonus', 3000, '2026-05-20', 'old')`, w.planA); err != nil {
		t.Fatal(err)
	}
	lastMonthIgnored := w.award(3000, &w.planA)
	w.payDue()
	wantStatus(t, w.get(lastMonthIgnored.ID), "paid", "")
}

func TestPayDue_ConcurrentPayersPayOnce(t *testing.T) {
	w := newAwardWorld(t)
	w.setLimit(8000)
	for _, bonus := range []int64{3000, 3000, 2000} {
		w.award(bonus, &w.planA)
	}
	runPayersInParallel(t, w)
	if got := w.bonusEntries(); len(got) != 3 {
		t.Fatalf("bonus entries = %v, want exactly three", got)
	}
}

func TestPayDue_ConcurrentPayersNeverPassTheLimit(t *testing.T) {
	w := newAwardWorld(t)
	for range 4 {
		w.award(2000, &w.planA)
	}
	runPayersInParallel(t, w)
	var total int64
	for _, v := range w.bonusEntries() {
		total += v
	}
	if total != 4000 {
		t.Fatalf("paid %d this month with a limit of 5000 and awards of 2000, want exactly 4000", total)
	}
}

func runPayersInParallel(t *testing.T, w *awardWorld) {
	t.Helper()
	var wg sync.WaitGroup
	errs := make(chan error, 2)
	for range 2 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, err := w.api.Awards.PayDue(context.Background(), nil)
			errs <- err
		}()
	}
	wg.Wait()
	close(errs)
	for err := range errs {
		if err != nil {
			t.Fatal(err)
		}
	}
}

func TestPayDue_PlanMaturedSinceDecision_Waits(t *testing.T) {
	w := newAwardWorld(t)
	a := w.award(1000, &w.planA)
	// The plan matures today; its stored status is still active until the interest job runs.
	if _, err := w.api.DB.Exec(`UPDATE plans SET opened_on = '2025-06-15', bonus_until = '2025-09-15', matures_on = '2026-06-15' WHERE id = $1`, w.planA); err != nil {
		t.Fatal(err)
	}
	if n := w.payDue(); n != 0 {
		t.Fatalf("paid %d, want 0", n)
	}
	wantStatus(t, w.get(a.ID), "waiting", "no_plan")
}

func TestPayDue_BonusEntryShape(t *testing.T) {
	w := newAwardWorld(t)
	w.pocketMoney(w.planA, 1000)
	plan, err := w.api.Store.PlanByID(w.ctx, w.planA)
	if err != nil {
		t.Fatal(err)
	}
	before, err := w.api.Ledger.State(w.ctx, w.api.DB, plan)
	if err != nil {
		t.Fatal(err)
	}
	a := w.award(1500, &w.planA)
	w.payDue()
	entry, err := store.Ledger{}.EntryByID(w.ctx, w.api.DB, *w.get(a.ID).LedgerEntryID)
	if err != nil {
		t.Fatal(err)
	}
	if entry.Kind != "bonus" || entry.AmountAgorot != 1500 || entry.EffectiveDate.String() != "2026-06-15" ||
		entry.CreatedBy != nil || entry.Note != a.Title {
		t.Fatalf("entry = %+v, want a 1500 bonus dated today with no author and the award title as note", entry)
	}
	after, err := w.api.Ledger.State(w.ctx, w.api.DB, plan)
	if err != nil {
		t.Fatal(err)
	}
	if after.Profit != before.Profit+1500 || after.DepositsTotal != before.DepositsTotal {
		t.Fatalf("profit %d -> %d, deposits %d -> %d; want profit +1500 and deposits unchanged",
			before.Profit, after.Profit, before.DepositsTotal, after.DepositsTotal)
	}
}

func TestPayDue_AuditsAsSystem(t *testing.T) {
	w := newAwardWorld(t)
	a := w.award(1000, &w.planA)
	w.payDue()
	var n int
	if err := w.api.DB.QueryRow(`SELECT count(*) FROM audit_log WHERE action = 'bonus.pay' AND subject_id = $1 AND actor_id IS NULL`, a.ID).Scan(&n); err != nil || n != 1 {
		t.Fatalf("system audit rows for bonus.pay = %d (%v), want 1", n, err)
	}
}

// waiting returns an award that waits on the monthly limit with planA as its target.
func (w *awardWorld) waiting(bonus int64) service.Award {
	w.api.T.Helper()
	w.setLimit(0)
	a := w.award(bonus, &w.planA)
	w.payDue()
	wantStatus(w.api.T, w.get(a.ID), "waiting", "monthly_limit")
	return a
}

func TestApprove_PaysPastTheLimit_AndIsAudited(t *testing.T) {
	w := newAwardWorld(t)
	a := w.waiting(2000)
	got, err := w.api.Awards.Approve(w.ctx, w.dad, a.ID, nil)
	if err != nil {
		t.Fatal(err)
	}
	wantStatus(t, got, "paid", "")
	if got.DecidedBy == nil || *got.DecidedBy != w.dad.UserID || got.DecidedAt == nil || got.LedgerEntryID == nil {
		t.Fatalf("approved award = %+v, want decided by the parent with a ledger entry", got)
	}
	var n int
	if err := w.api.DB.QueryRow(`SELECT count(*) FROM audit_log WHERE action = 'award.approve' AND subject_id = $1 AND actor_id = $2`, a.ID, w.dad.UserID).Scan(&n); err != nil || n != 1 {
		t.Fatalf("award.approve audit rows = %d (%v), want 1", n, err)
	}
}

func TestApprove_NeedsAPlanWhenNoneKnown(t *testing.T) {
	w := newAwardWorld(t)
	a := w.award(1000, nil)
	w.payDue() // no pocket money anywhere: waits with no plan
	var invalid service.ErrInvalidInput
	if _, err := w.api.Awards.Approve(w.ctx, w.dad, a.ID, nil); !errors.As(err, &invalid) {
		t.Fatalf("approve without any plan: %v, want ErrInvalidInput", err)
	}
	got, err := w.api.Awards.Approve(w.ctx, w.dad, a.ID, &w.planB)
	if err != nil {
		t.Fatal(err)
	}
	wantStatus(t, got, "paid", "")
}

func TestApprove_PlanOfAnotherKidRefused(t *testing.T) {
	w := newAwardWorld(t)
	a := w.waiting(1000)
	other := w.api.SeedKid("lior", "kidpass123")
	var planTypeID int64
	if err := w.api.DB.QueryRow(`SELECT plan_type_id FROM plans WHERE id = $1`, w.planA).Scan(&planTypeID); err != nil {
		t.Fatal(err)
	}
	foreign := w.openPlan(other.UserID, planTypeID)
	if _, err := w.api.Awards.Approve(w.ctx, w.dad, a.ID, &foreign); !errors.Is(err, service.ErrPlanNotActive) {
		t.Fatalf("approve into another kid's plan: %v, want ErrPlanNotActive", err)
	}
	wantStatus(t, w.get(a.ID), "waiting", "monthly_limit")
}

func TestApprove_Twice_SecondIsRefused(t *testing.T) {
	w := newAwardWorld(t)
	a := w.waiting(1000)
	if _, err := w.api.Awards.Approve(w.ctx, w.dad, a.ID, nil); err != nil {
		t.Fatal(err)
	}
	if _, err := w.api.Awards.Approve(w.ctx, w.dad, a.ID, nil); !errors.Is(err, service.ErrAwardNotWaiting) {
		t.Fatalf("second approve: %v, want ErrAwardNotWaiting", err)
	}
	if got := w.bonusEntries(); len(got) != 1 {
		t.Fatalf("bonus entries = %v, want one", got)
	}
}

func TestApprove_MaturedPlanRefused(t *testing.T) {
	w := newAwardWorld(t)
	a := w.waiting(1000)
	if _, err := w.api.DB.Exec(`UPDATE plans SET opened_on = '2025-06-15', bonus_until = '2025-09-15', matures_on = '2026-06-15' WHERE id = $1`, w.planA); err != nil {
		t.Fatal(err)
	}
	if _, err := w.api.Awards.Approve(w.ctx, w.dad, a.ID, nil); !errors.Is(err, service.ErrPlanNotActive) {
		t.Fatalf("approve into a matured plan: %v, want ErrPlanNotActive", err)
	}
}

func TestDecline_KeepsTheAwardEarned_PaysNothing(t *testing.T) {
	w := newAwardWorld(t)
	a := w.waiting(1000)
	got, err := w.api.Awards.Decline(w.ctx, w.dad, a.ID)
	if err != nil {
		t.Fatal(err)
	}
	wantStatus(t, got, "declined", "")
	if got.DecidedBy == nil || *got.DecidedBy != w.dad.UserID {
		t.Fatalf("declined award decided_by = %v, want the parent", got.DecidedBy)
	}
	if len(w.bonusEntries()) != 0 {
		t.Fatal("declining paid something")
	}
	var n int
	if err := w.api.DB.QueryRow(`SELECT count(*) FROM audit_log WHERE action = 'award.decline' AND subject_id = $1`, a.ID).Scan(&n); err != nil || n != 1 {
		t.Fatalf("award.decline audit rows = %d (%v), want 1", n, err)
	}
	if _, ok, err := w.api.Awards.Create(w.ctx, w.api.DB, service.NewAward{
		KidID: w.kidID, SourceKind: "achievement", RuleID: w.achievements[0], Title: "again",
		RecapMonth: calendar.Date{Year: 2026, Month: 6, Day: 1}, EarnedOn: calendar.Date{Year: 2026, Month: 6, Day: 15}, Bonus: 1000,
	}); err != nil || ok {
		t.Fatalf("a declined award must still count as earned: created=%v err=%v", ok, err)
	}
}

func TestDecline_ThenApproveRefused(t *testing.T) {
	w := newAwardWorld(t)
	a := w.waiting(1000)
	if _, err := w.api.Awards.Decline(w.ctx, w.dad, a.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := w.api.Awards.Approve(w.ctx, w.dad, a.ID, nil); !errors.Is(err, service.ErrAwardNotWaiting) {
		t.Fatalf("approve after decline: %v, want ErrAwardNotWaiting", err)
	}
}

func TestManualBonus_WritesEntryAwardAndAudit(t *testing.T) {
	w := newAwardWorld(t)
	w.pocketMoney(w.planA, 1000)
	res, err := w.api.Awards.ManualBonus(w.ctx, w.dad, service.ManualBonusInput{PlanID: w.planA, Amount: 700, Note: "Helped a lot"})
	if err != nil {
		t.Fatal(err)
	}
	if res.Entry.Kind != "bonus" || res.Entry.AmountAgorot != 700 || res.Entry.CreatedBy == nil || *res.Entry.CreatedBy != w.dad.UserID {
		t.Fatalf("entry = %+v, want a 700 bonus authored by the parent", res.Entry)
	}
	if res.BalanceAfter != 1700 {
		t.Fatalf("balance after = %d, want 1700", res.BalanceAfter)
	}
	a := res.Award
	if a.SourceKind != "manual" || a.Status != "paid" || a.Title != "Helped a lot" || a.LedgerEntryID == nil || *a.LedgerEntryID != res.Entry.ID {
		t.Fatalf("award = %+v, want a paid manual award titled with the note", a)
	}
	var n int
	if err := w.api.DB.QueryRow(`SELECT count(*) FROM audit_log WHERE action = 'bonus.manual' AND actor_id = $1`, w.dad.UserID).Scan(&n); err != nil || n != 1 {
		t.Fatalf("bonus.manual audit rows = %d (%v), want 1", n, err)
	}
	// An empty note gets the default title; the manual bonus is not limited (limit 5000, this is 6000).
	res, err = w.api.Awards.ManualBonus(w.ctx, w.dad, service.ManualBonusInput{PlanID: w.planA, Amount: 6000})
	if err != nil {
		t.Fatalf("manual bonus past the limit: %v", err)
	}
	if res.Award.Title != "Bonus" {
		t.Fatalf("title = %q, want Bonus", res.Award.Title)
	}
}

func TestManualBonus_DryRunWritesNothing(t *testing.T) {
	w := newAwardWorld(t)
	var before, after [3]int
	count := func(dst *[3]int) {
		if err := w.api.DB.QueryRow(`SELECT (SELECT count(*) FROM ledger_entries), (SELECT count(*) FROM awards), (SELECT count(*) FROM audit_log)`).
			Scan(&dst[0], &dst[1], &dst[2]); err != nil {
			t.Fatal(err)
		}
	}
	count(&before)
	res, err := w.api.Awards.ManualBonus(w.ctx, w.dad, service.ManualBonusInput{PlanID: w.planA, Amount: 500, Note: "x", DryRun: true})
	if err != nil {
		t.Fatal(err)
	}
	count(&after)
	if before != after {
		t.Fatalf("row counts %v -> %v, a dry run must write nothing", before, after)
	}
	if res.BalanceAfter != 500 || res.Entry == nil || res.Entry.AmountAgorot != 500 || res.Award == nil {
		t.Fatalf("dry run result = %+v, want the same numbers as a real run", res)
	}
}

func TestManualBonus_RejectsInvalidAmounts(t *testing.T) {
	w := newAwardWorld(t)
	for _, amount := range []money.Agorot{0, -1, money.MaxAmount + 1} {
		var invalid service.ErrInvalidInput
		if _, err := w.api.Awards.ManualBonus(w.ctx, w.dad, service.ManualBonusInput{PlanID: w.planA, Amount: amount}); !errors.As(err, &invalid) {
			t.Errorf("amount %d: %v, want ErrInvalidInput", amount, err)
		}
	}
	long := make([]rune, 501)
	for i := range long {
		long[i] = 'x'
	}
	var invalid service.ErrInvalidInput
	if _, err := w.api.Awards.ManualBonus(w.ctx, w.dad, service.ManualBonusInput{PlanID: w.planA, Amount: 1, Note: string(long)}); !errors.As(err, &invalid) {
		t.Errorf("501-character note: %v, want ErrInvalidInput", err)
	}
}

func TestManualBonus_OnMaturedPlanRefused(t *testing.T) {
	w := newAwardWorld(t)
	if _, err := w.api.DB.Exec(`UPDATE plans SET opened_on = '2025-06-15', bonus_until = '2025-09-15', matures_on = '2026-06-15' WHERE id = $1`, w.planA); err != nil {
		t.Fatal(err)
	}
	if _, err := w.api.Awards.ManualBonus(w.ctx, w.dad, service.ManualBonusInput{PlanID: w.planA, Amount: 100}); !errors.Is(err, service.ErrPlanNotActive) {
		t.Fatalf("manual bonus on a matured plan: %v, want ErrPlanNotActive", err)
	}
}

func TestManualBonus_UnknownPlanIsNotFound(t *testing.T) {
	w := newAwardWorld(t)
	if _, err := w.api.Awards.ManualBonus(w.ctx, w.dad, service.ManualBonusInput{PlanID: 999999, Amount: 100}); !errors.Is(err, service.ErrNotFound) {
		t.Fatalf("unknown plan: %v, want ErrNotFound", err)
	}
}

func TestAwards_ListFiltersAndFlagsReversedBonus(t *testing.T) {
	w := newAwardWorld(t)
	paid := w.award(1000, &w.planA)
	waiting := w.award(100, nil) // no pocket money yet: waits with no plan
	w.payDue()
	wantStatus(t, w.get(waiting.ID), "waiting", "no_plan")
	if got := w.get(waiting.ID); got.SuggestedPlanID != nil {
		t.Fatalf("suggested plan = %d, want none while no plan has pocket money", *got.SuggestedPlanID)
	}
	w.pocketMoney(w.planB, 2500)
	if got := w.get(waiting.ID); got.SuggestedPlanID == nil || *got.SuggestedPlanID != w.planB {
		t.Fatalf("suggested plan = %v, want %d", got.SuggestedPlanID, w.planB)
	}

	if got := w.get(paid.ID); got.BonusReversed {
		t.Fatal("bonus flagged reversed before any reversal")
	}
	if _, err := w.api.Ledger.Reverse(w.ctx, w.dad, service.ReverseInput{EntryID: *w.get(paid.ID).LedgerEntryID}); err != nil {
		t.Fatal(err)
	}
	if got := w.get(paid.ID); !got.BonusReversed {
		t.Fatal("reversed bonus not flagged")
	}

	byStatus, err := w.api.Awards.List(w.ctx, service.AwardFilter{Status: "waiting"})
	if err != nil || len(byStatus) != 1 || byStatus[0].ID != waiting.ID {
		t.Fatalf("status filter = %+v (%v), want only the waiting award", byStatus, err)
	}
	other := w.api.SeedKid("lior", "kidpass123")
	byKid, err := w.api.Awards.List(w.ctx, service.AwardFilter{KidID: &other.UserID})
	if err != nil || len(byKid) != 0 {
		t.Fatalf("kid filter = %+v (%v), want nothing for a kid without awards", byKid, err)
	}
	var invalid service.ErrInvalidInput
	if _, err := w.api.Awards.List(w.ctx, service.AwardFilter{Status: "bogus"}); !errors.As(err, &invalid) {
		t.Fatalf("unknown status filter: %v, want ErrInvalidInput", err)
	}
}

func TestPayDue_MaturedNamedPlan_ClearsTargetAndSuggestsAnother(t *testing.T) {
	w := newAwardWorld(t)
	w.pocketMoney(w.planB, 2500)
	a := w.award(1000, &w.planA)
	if _, err := w.api.DB.Exec(`UPDATE plans SET opened_on = '2025-06-15', bonus_until = '2025-09-15', matures_on = '2026-06-15' WHERE id = $1`, w.planA); err != nil {
		t.Fatal(err)
	}
	w.payDue()
	got := w.get(a.ID)
	wantStatus(t, got, "waiting", "no_plan")
	if got.TargetPlanID != nil {
		t.Fatalf("target = %d, want it cleared so the award is not stuck on a matured plan", *got.TargetPlanID)
	}
	if got.SuggestedPlanID == nil || *got.SuggestedPlanID != w.planB {
		t.Fatalf("suggested plan = %v, want %d", got.SuggestedPlanID, w.planB)
	}
}

func TestPayDue_MissingTargetPlan_WaitsInsteadOfFailing(t *testing.T) {
	w := newAwardWorld(t)
	a := w.award(1000, &w.planA)
	// Simulate a plan that no longer exists (the schema normally forbids it).
	if _, err := w.api.DB.Exec(`ALTER TABLE awards DROP CONSTRAINT awards_target_plan_id_fkey`); err != nil {
		t.Fatal(err)
	}
	if _, err := w.api.DB.Exec(`UPDATE awards SET target_plan_id = 999999 WHERE id = $1`, a.ID); err != nil {
		t.Fatal(err)
	}
	if n, err := w.api.Awards.PayDue(w.ctx, nil); err != nil || n != 0 {
		t.Fatalf("PayDue = %d, %v; want 0 paid and no error", n, err)
	}
	wantStatus(t, w.get(a.ID), "waiting", "no_plan")
}
