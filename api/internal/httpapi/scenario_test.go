package httpapi_test

import (
	"context"
	"fmt"
	"net/http"
	"reflect"
	"slices"
	"testing"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/interest"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/service"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/takeout"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/testutil"
)

const (
	scenarioKidTempPassword = "temp-kid-pass-1"
	scenarioKidPassword     = "kid-own-pass-1"
	monthlyDeposit          = 2000
)

type scenarioHome struct {
	TotalSaved int64 `json:"total_saved"`
	Plans      []struct {
		PlanID          int64  `json:"plan_id"`
		Balance         int64  `json:"balance"`
		Status          string `json:"status"`
		NetIfEndedToday int64  `json:"net_if_ended_today"`
	} `json:"plans"`
}

func (h scenarioHome) balanceOf(t *testing.T, planID int64) (balance int64, status string, netIfEnded int64) {
	t.Helper()
	for _, p := range h.Plans {
		if p.PlanID == planID {
			return p.Balance, p.Status, p.NetIfEndedToday
		}
	}
	t.Fatalf("plan %d is not on the home screen: %+v", planID, h)
	return
}

type scenarioLiability struct {
	Totals struct {
		OwedNow int64 `json:"owed_now"`
	} `json:"totals"`
}

type scenarioTakeOut struct {
	Entries         []service.Entry `json:"entries"`
	ProfitPart      int64           `json:"profit_part_agorot"`
	Penalty         int64           `json:"penalty_agorot"`
	Tax             int64           `json:"tax_agorot"`
	Cash            int64           `json:"cash_agorot"`
	BalanceAfter    int64           `json:"balance_after_agorot"`
	PlanStatusAfter string          `json:"plan_status_after"`
	RolloverDeposit *service.Entry  `json:"rollover_deposit"`
}

type ledgerRow struct {
	ID     int64
	Amount int64
	Kind   string
}

// scenario drives one year through the HTTP API with a clock the test moves.
type scenario struct {
	t      *testing.T
	api    *testutil.API
	job    *service.InterestJob
	loc    *time.Location
	dad    *testutil.Client
	kidA   *testutil.Client
	kidB   *testutil.Client
	kidAID int64
	kidBID int64
	ledger []ledgerRow // the ledger at the previous check; later checks must start with these same rows
}

func (s *scenario) setDay(year int, month time.Month, day int) {
	s.t.Helper()
	setToday(s.t, s.api, year, month, day) // before signing in, so sessions stay valid
}

// startOfDay moves the clock, runs the job as the daily timer would, and signs everyone in again
// (parent sessions expire after 24 hours idle, kid sessions after 30 days).
func (s *scenario) startOfDay(year int, month time.Month, day int) {
	s.t.Helper()
	s.setDay(year, month, day)
	summary, err := s.job.Run(context.Background())
	if err != nil || len(summary.Errors) != 0 {
		s.t.Fatalf("interest job: %v %v", err, summary.Errors)
	}
	s.dad = s.api.LoginAs("dad", parentPassword)
	s.kidA = s.api.LoginAs("ann", scenarioKidPassword)
	s.kidB = s.api.LoginAs("ben", scenarioKidPassword)
}

func (s *scenario) entries(c *testutil.Client, planID int64) []service.Entry {
	s.t.Helper()
	var out []service.Entry
	get(s.t, c, fmt.Sprintf("/api/v1/plans/%d/entries", planID), &out)
	return out
}

func sumOf(entries []service.Entry) int64 {
	var total int64
	for _, e := range entries {
		total += int64(e.AmountAgorot)
	}
	return total
}

// profitOf is interest and bonuses earned less the profit part of every payout and withdrawal.
func profitOf(entries []service.Entry) int64 {
	var profit int64
	for _, e := range entries {
		switch e.Kind {
		case service.KindInterest, service.KindBonus:
			profit += int64(e.AmountAgorot)
		case service.KindWithdrawal, service.KindPayout:
			if e.ProfitPartAgorot != nil {
				profit -= int64(*e.ProfitPartAgorot)
			}
		}
	}
	return profit
}

func firstInterest(entries []service.Entry) int64 {
	for _, e := range entries {
		if e.Kind == service.KindInterest {
			return int64(e.AmountAgorot)
		}
	}
	return -1
}

// lastInterest sums the newest n interest entries (no penalty has been charged before month 7).
func lastInterest(entries []service.Entry, n int) int64 {
	var total int64
	for i := len(entries) - 1; i >= 0 && n > 0; i-- {
		if entries[i].Kind == service.KindInterest {
			total += int64(entries[i].AmountAgorot)
			n--
		}
	}
	return total
}

// checkInterestFor asserts the interest credited for month equals interest.ForMonth over the plan's entries.
func (s *scenario) checkInterestFor(planID int64, month calendar.Date, terms interest.Terms) {
	s.t.Helper()
	entries := s.entries(s.dad, planID)
	next := calendar.NextMonthStart(month)
	var opening money.Agorot
	var movements []interest.Movement
	var credited []service.Entry
	for _, e := range entries {
		if e.Kind == service.KindInterest && e.InterestMonth != nil && *e.InterestMonth == month {
			credited = append(credited, e)
			continue
		}
		if e.EffectiveDate.Before(month) {
			opening += e.AmountAgorot
		} else if e.EffectiveDate.Before(next) {
			movements = append(movements, interest.Movement{Date: e.EffectiveDate, Amount: e.AmountAgorot})
		}
	}
	if len(credited) != 1 {
		s.t.Fatalf("plan %d month %s: %d interest entries, want 1", planID, month, len(credited))
	}
	if want := interest.ForMonth(month, opening, movements, terms); credited[0].AmountAgorot != want {
		s.t.Fatalf("plan %d month %s: interest %d, want %d", planID, month, credited[0].AmountAgorot, want)
	}
}

// checkInvariants runs the checks that must hold after every step.
func (s *scenario) checkInvariants(step string, planIDs ...int64) {
	s.t.Helper()
	// The balance every screen shows equals the sum of the plan's entries.
	var home scenarioHome
	get(s.t, s.kidA, "/api/v1/home", &home)
	for _, p := range home.Plans {
		if sum := sumOf(s.entries(s.kidA, p.PlanID)); p.Balance != sum {
			s.t.Fatalf("%s: plan %d home balance %d, entries sum %d", step, p.PlanID, p.Balance, sum)
		}
	}
	// A kid sees exactly their own rows of the database, and nobody else's.
	for _, kid := range []struct {
		client *testutil.Client
		id     int64
	}{{s.kidA, s.kidAID}, {s.kidB, s.kidBID}} {
		var plans []struct {
			ID int64 `json:"id"`
		}
		get(s.t, kid.client, "/api/v1/plans", &plans)
		var shown []int64
		for _, p := range plans {
			shown = append(shown, p.ID)
		}
		var owned []int64
		ownedRows, err := s.api.DB.Query(`SELECT id FROM plans WHERE kid_id = $1 ORDER BY id`, kid.id)
		if err != nil {
			s.t.Fatal(err)
		}
		for ownedRows.Next() {
			var id int64
			if err := ownedRows.Scan(&id); err != nil {
				s.t.Fatal(err)
			}
			owned = append(owned, id)
		}
		ownedRows.Close()
		slices.Sort(shown)
		if !reflect.DeepEqual(shown, owned) {
			s.t.Fatalf("%s: kid %d is shown plans %v, owns %v", step, kid.id, shown, owned)
		}
		for _, p := range plans {
			rows := s.dbEntryIDs(p.ID)
			var seen []int64
			for _, e := range s.entries(kid.client, p.ID) {
				seen = append(seen, e.ID)
			}
			if !reflect.DeepEqual(seen, rows) {
				s.t.Fatalf("%s: kid %d sees entries %v of plan %d, database has %v", step, kid.id, seen, p.ID, rows)
			}
		}
	}
	// What the bank owes equals every plan balance added up.
	var owed scenarioLiability
	get(s.t, s.dad, "/api/v1/liability", &owed)
	var balances int64
	for _, id := range planIDs {
		balances += sumOf(s.entries(s.dad, id))
	}
	var ledgerTotal int64
	if err := s.api.DB.QueryRow(`SELECT COALESCE(SUM(amount_agorot), 0) FROM ledger_entries`).Scan(&ledgerTotal); err != nil {
		s.t.Fatal(err)
	}
	if owed.Totals.OwedNow != balances || balances != ledgerTotal {
		s.t.Fatalf("%s: liability %d, plan balances %d, ledger total %d", step, owed.Totals.OwedNow, balances, ledgerTotal)
	}
	// The ledger is append-only: every row seen before is still there, unchanged, in the same place.
	var current []ledgerRow
	ledgerRows, err := s.api.DB.Query(`SELECT id, amount_agorot, kind FROM ledger_entries ORDER BY id`)
	if err != nil {
		s.t.Fatal(err)
	}
	defer ledgerRows.Close()
	for ledgerRows.Next() {
		var row ledgerRow
		if err := ledgerRows.Scan(&row.ID, &row.Amount, &row.Kind); err != nil {
			s.t.Fatal(err)
		}
		current = append(current, row)
	}
	if len(current) < len(s.ledger) || !slices.Equal(current[:len(s.ledger)], s.ledger) {
		s.t.Fatalf("%s: earlier ledger rows changed or vanished: had %v, now %v", step, s.ledger, current)
	}
	s.ledger = current
}

func (s *scenario) dbEntryIDs(planID int64) []int64 {
	s.t.Helper()
	rows, err := s.api.DB.Query(`SELECT id FROM ledger_entries WHERE plan_id = $1 AND NOT (kind = 'interest' AND amount_agorot = 0) ORDER BY id`, planID)
	if err != nil {
		s.t.Fatal(err)
	}
	defer rows.Close()
	var ids []int64
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			s.t.Fatal(err)
		}
		ids = append(ids, id)
	}
	return ids
}

func (s *scenario) post(c *testutil.Client, path string, body any, wantStatus int) *testutil.Response {
	s.t.Helper()
	res := c.Do("POST", path, body)
	if res.Status != wantStatus {
		s.t.Fatalf("POST %s: status %d, want %d: %s", path, res.Status, wantStatus, res.Body)
	}
	return res
}

func (s *scenario) deposit(planID int64, amount int64, source string) {
	s.t.Helper()
	s.post(s.dad, fmt.Sprintf("/api/v1/plans/%d/deposits", planID),
		map[string]any{"amount_agorot": amount, "source": source}, http.StatusCreated)
}

func (s *scenario) createKid(username string) int64 {
	s.t.Helper()
	var created struct {
		ID int64 `json:"id"`
	}
	s.post(s.dad, "/api/v1/users", map[string]string{
		"role": "kid", "username": username, "display_name": username, "password": scenarioKidTempPassword,
	}, http.StatusCreated).JSON(&created)
	kid := s.api.LoginAs(username, scenarioKidTempPassword)
	s.post(kid, "/api/v1/me/password", map[string]string{
		"current_password": scenarioKidTempPassword, "new_password": scenarioKidPassword}, http.StatusNoContent)
	return created.ID
}

func TestScenario_YearInTheLife(t *testing.T) {
	api := testutil.NewAPI(t)
	loc, err := time.LoadLocation("Asia/Jerusalem")
	if err != nil {
		t.Fatal(err)
	}
	s := &scenario{t: t, api: api, loc: loc, job: service.NewInterestJob(api.Store, api.Clock, loc)}
	s.setDay(2026, time.July, 1)
	s.dad = api.SeedParent("dad", parentPassword)

	// 1. A parent creates two kids and two plan types.
	s.kidAID, s.kidBID = s.createKid("ann"), s.createKid("ben")
	pocketType := createPlanType(t, s.dad, map[string]any{
		"name": "Pocket", "description": "pocket money",
		"accepts_pocket_money": true, "accepts_external": false, "accepts_rollover": false,
		"bonus_rate_bp": 7959, "bonus_months": 12, "base_rate_bp": 400, "term_months": 12,
		"monthly_cap_agorot": 10000, "total_cap_agorot": nil,
		"withdrawal_rule": "penalty", "penalty_months": 3, "tax_rate_bp": 2500, "is_goal": true,
	})
	giftType := createPlanType(t, s.dad, map[string]any{
		"name": "Gift", "description": "money from relatives",
		"accepts_pocket_money": false, "accepts_external": true, "accepts_rollover": false,
		"bonus_rate_bp": 0, "bonus_months": 0, "base_rate_bp": 400, "term_months": 24,
		"monthly_cap_agorot": nil, "total_cap_agorot": nil,
		"withdrawal_rule": "locked", "penalty_months": 0, "tax_rate_bp": 0, "is_goal": false,
	})
	// The rollover target: Pocket and Gift do not accept rollover deposits, so step 6 needs a third type.
	nextType := createPlanType(t, s.dad, map[string]any{
		"name": "Next", "description": "where matured money goes",
		"accepts_pocket_money": false, "accepts_external": false, "accepts_rollover": true,
		"bonus_rate_bp": 0, "bonus_months": 0, "base_rate_bp": 400, "term_months": 12,
		"monthly_cap_agorot": nil, "total_cap_agorot": nil,
		"withdrawal_rule": "free", "penalty_months": 0, "tax_rate_bp": 2500, "is_goal": false,
	})

	// 2. Opens a Pocket goal plan for kid A and a Gift plan for kid B.
	planA := openPlan(t, s.dad, map[string]any{"kid_id": s.kidAID, "plan_type_id": pocketType["id"], "name": "Bike fund",
		"goal_name": "Bike", "goal_amount_agorot": 90000})
	planB := openPlan(t, s.dad, map[string]any{"kid_id": s.kidBID, "plan_type_id": giftType["id"], "name": "Gifts"})
	planAID, planBID := int64(planA["id"].(float64)), int64(planB["id"].(float64))
	if res := s.dad.Do("PATCH", fmt.Sprintf("/api/v1/plans/%d", planAID), map[string]string{"name": "Bike savings"}); res.Status != http.StatusOK {
		t.Fatalf("rename plan: %d %s", res.Status, res.Body)
	}

	maturity, err := calendar.Parse("2027-07-01")
	if err != nil {
		t.Fatal(err)
	}
	termsA := interest.Terms{BonusRateBP: 7959, BaseRateBP: 400, BonusUntil: maturity, MaturesOn: maturity}
	termsB := interest.Terms{BonusRateBP: 0, BaseRateBP: 400, BonusUntil: calendar.Date{Year: 2026, Month: time.July, Day: 1},
		MaturesOn: calendar.Date{Year: 2028, Month: time.July, Day: 1}}
	planIDs := []int64{planAID, planBID}

	// 3 and 4. Twelve months of deposits on the 1st; the job runs first, as it would at 00:10.
	var withdrawal scenarioTakeOut
	for i := range 12 {
		monthStart := time.Date(2026, time.July+time.Month(i), 1, 0, 0, 0, 0, loc)
		s.startOfDay(monthStart.Year(), monthStart.Month(), 1)
		if i > 0 {
			prior := monthStart.AddDate(0, -1, 0)
			previous := calendar.Date{Year: prior.Year(), Month: prior.Month(), Day: 1}
			s.checkInterestFor(planAID, previous, termsA)
			s.checkInterestFor(planBID, previous, termsB)
		}
		if i == 1 {
			// Anchors worked out by hand, independent of interest.ForMonth. Plan A held 2000 all of July at 79.59%
			// a year, which is 5% a month: 2000 x 5% = 100. Plan B held 1000 all of July at 4% a year: monthly rate
			// 1.04^(1/12) - 1 = 0.327374%, so 1000 x 0.327374% = 3.27, rounded half-up to 3.
			if got := firstInterest(s.entries(s.dad, planAID)); got != 100 {
				t.Fatalf("plan A's first interest %d, want 100", got)
			}
			if got := firstInterest(s.entries(s.dad, planBID)); got != 3 {
				t.Fatalf("plan B's first interest %d, want 3", got)
			}
		}
		s.deposit(planAID, monthlyDeposit, "pocket_money")
		if i == 0 {
			s.deposit(planBID, 1000, "external")
		}

		// 5. In month 7 withdraw 5000 early and check the split.
		if i == 6 {
			before := s.entries(s.dad, planAID)
			// Anchor worked out by hand: the plan holds 16284 of which 2284 is profit, and its last three interest
			// entries total 1664. Taking out 5000 is 5000/16284 of the plan: profit part 2284 x 5000/16284 = 701.3 -> 701;
			// penalty 1664 x 5000/16284 = 510.9 -> 511; tax 25% x (701 - 511) = 47.5 -> 48 (half up);
			// cash 5000 - 511 - 48 = 4441.
			if sumOf(before) != 16284 || profitOf(before) != 2284 || lastInterest(before, 3) != 1664 {
				t.Fatalf("plan A before the withdrawal: balance %d profit %d recent interest %d", sumOf(before), profitOf(before), lastInterest(before, 3))
			}
			want, err := takeout.Split(takeout.Input{
				Amount: 5000, Balance: money.Agorot(sumOf(before)), Profit: money.Agorot(profitOf(before)),
				RecentInterestNet: money.Agorot(lastInterest(before, 3)), ApplyPenalty: true, TaxRateBP: 2500, ChargeTax: true,
			})
			if err != nil {
				t.Fatal(err)
			}
			s.post(s.dad, fmt.Sprintf("/api/v1/plans/%d/withdrawals", planAID), map[string]any{"amount_agorot": 5000},
				http.StatusCreated).JSON(&withdrawal)
			if withdrawal.Penalty != int64(want.Penalty) || withdrawal.Tax != int64(want.Tax) || withdrawal.Cash != int64(want.Cash) {
				t.Fatalf("withdrawal split %+v, want %+v", withdrawal, want)
			}
			if withdrawal.ProfitPart != 701 || withdrawal.Penalty != 511 || withdrawal.Tax != 48 || withdrawal.Cash != 4441 {
				t.Fatalf("withdrawal %+v, want profit part 701, penalty 511, tax 48, cash 4441", withdrawal)
			}
			if len(withdrawal.Entries) != 3 || sumOf(withdrawal.Entries) != -5000 {
				t.Fatalf("withdrawal entries %+v should be three rows summing to -5000", withdrawal.Entries)
			}
		}
		s.checkInvariants(fmt.Sprintf("month %d", i+1), planIDs...)

		// A kid can see their own plan but not the other kid's.
		if res := s.kidA.Do("GET", fmt.Sprintf("/api/v1/plans/%d/entries", planBID), nil); res.Status != http.StatusNotFound {
			t.Fatalf("kid A reading kid B's entries: %d %s", res.Status, res.Body)
		}
	}

	// 6. At month 12 the plan is matured.
	s.startOfDay(2027, time.July, 1)
	s.checkInterestFor(planAID, calendar.Date{Year: 2027, Month: time.June, Day: 1}, termsA)
	s.checkInterestFor(planBID, calendar.Date{Year: 2027, Month: time.June, Day: 1}, termsB)
	var home scenarioHome
	get(t, s.kidA, "/api/v1/home", &home)
	balance, status, _ := home.balanceOf(t, planAID)
	if status != "matured" {
		t.Fatalf("plan A status %q at maturity, want matured", status)
	}
	s.checkInvariants("maturity", planIDs...)

	// Roll half into a new plan with tax waived, pay the rest out in cash.
	planNext := openPlan(t, s.dad, map[string]any{"kid_id": s.kidAID, "plan_type_id": nextType["id"], "name": "Next year"})
	nextID := int64(planNext["id"].(float64))
	planIDs = append(planIDs, nextID)
	before := s.entries(s.dad, planAID)
	half := balance / 2
	wantRoll, err := takeout.Split(takeout.Input{
		Amount: money.Agorot(half), Balance: money.Agorot(balance), Profit: money.Agorot(profitOf(before)), TaxRateBP: 2500, ChargeTax: false,
	})
	if err != nil {
		t.Fatal(err)
	}
	var rolled scenarioTakeOut
	s.post(s.dad, fmt.Sprintf("/api/v1/plans/%d/rollovers", planAID), map[string]any{
		"target_plan_id": nextID, "amount_agorot": half, "charge_tax": false}, http.StatusCreated).JSON(&rolled)
	if rolled.Tax != 0 || rolled.Cash != half || rolled.RolloverDeposit == nil || int64(rolled.RolloverDeposit.AmountAgorot) != half ||
		rolled.ProfitPart != int64(wantRoll.ProfitPart) {
		t.Fatalf("rollover %+v, want the full %d to arrive untaxed (profit part %d)", rolled, half, wantRoll.ProfitPart)
	}
	s.checkInvariants("after rollover", planIDs...)

	remaining := balance - half
	after := s.entries(s.dad, planAID)
	wantPayout, err := takeout.Split(takeout.Input{
		Amount: money.Agorot(remaining), Balance: money.Agorot(sumOf(after)), Profit: money.Agorot(profitOf(after)),
		TaxRateBP: 2500, ChargeTax: true,
	})
	if err != nil {
		t.Fatal(err)
	}
	var paid scenarioTakeOut
	s.post(s.dad, fmt.Sprintf("/api/v1/plans/%d/payouts", planAID), map[string]any{"amount_agorot": remaining}, http.StatusCreated).JSON(&paid)
	if paid.Tax != int64(wantPayout.Tax) || paid.Cash != int64(wantPayout.Cash) || paid.Cash+paid.Tax+paid.Penalty != remaining {
		t.Fatalf("payout %+v, want %+v", paid, wantPayout)
	}
	if paid.PlanStatusAfter != "closed" || paid.BalanceAfter != 0 {
		t.Fatalf("payout should close the plan at zero: %+v", paid)
	}
	var closedStatus string
	if err := api.DB.QueryRow(`SELECT status FROM plans WHERE id = $1`, planAID).Scan(&closedStatus); err != nil || closedStatus != "closed" {
		t.Fatalf("source plan status %q (%v), want closed", closedStatus, err)
	}
	if sum := sumOf(s.entries(s.dad, planAID)); sum != 0 {
		t.Fatalf("closed plan balance %d, want 0", sum)
	}

	// The new plan holds the rolled amount, all of it deposit: no profit, so ending it today costs no tax.
	nextEntries := s.entries(s.kidA, nextID)
	if len(nextEntries) != 1 || nextEntries[0].Kind != service.KindDeposit || profitOf(nextEntries) != 0 {
		t.Fatalf("new plan entries %+v, want one rollover deposit and no profit", nextEntries)
	}
	get(t, s.kidA, "/api/v1/home", &home)
	nextBalance, _, net := home.balanceOf(t, nextID)
	if nextBalance != half || net != half {
		t.Fatalf("new plan balance %d, net if ended today %d, want %d for both (profit 0)", nextBalance, net, half)
	}
	s.checkInvariants("after payout", planIDs...)

	// Another month: the job keeps crediting the plans that are still open.
	s.startOfDay(2027, time.August, 1)
	s.checkInterestFor(nextID, calendar.Date{Year: 2027, Month: time.July, Day: 1},
		interest.Terms{BaseRateBP: 400, BonusUntil: calendar.Date{Year: 2027, Month: time.July, Day: 1},
			MaturesOn: calendar.Date{Year: 2028, Month: time.July, Day: 1}})
	s.checkInvariants("the month after", planIDs...)

	// 8. The audit log has one row per parent action performed.
	wantAudit := map[string]int{
		"user.create":          2,
		"user.password_change": 2,
		"plan_type.create":     3,
		"plan.open":            3,
		"plan.update":          1,
		"deposit.create":       13, // 12 monthly deposits on plan A and one gift on plan B
		"ledger.withdraw":      1,
		"ledger.rollover":      1,
		"ledger.payout":        1,
	}
	gotAudit := map[string]int{}
	rows, err := api.DB.Query(`SELECT action, count(*) FROM audit_log GROUP BY action`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	for rows.Next() {
		var action string
		var count int
		if err := rows.Scan(&action, &count); err != nil {
			t.Fatal(err)
		}
		gotAudit[action] = count
	}
	if !reflect.DeepEqual(gotAudit, wantAudit) {
		t.Fatalf("audit log counts %v, want %v", gotAudit, wantAudit)
	}
	// Every parent action names the parent; a kid's own password change names that kid.
	var wrongActor int
	if err := api.DB.QueryRow(`SELECT count(*) FROM audit_log
		WHERE (action <> 'user.password_change' AND actor_id IS DISTINCT FROM $1)
		   OR (action = 'user.password_change' AND actor_id NOT IN ($2, $3))`,
		s.dad.UserID, s.kidAID, s.kidBID).Scan(&wrongActor); err != nil || wrongActor != 0 {
		t.Fatalf("%d audit rows name the wrong actor (%v)", wrongActor, err)
	}
}
