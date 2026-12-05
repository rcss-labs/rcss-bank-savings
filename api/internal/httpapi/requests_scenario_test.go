package httpapi_test

import (
	"fmt"
	"net/http"
	"slices"
	"sort"
	"testing"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/testutil"
)

// requestsQuarter drives deposit requests, the reminder and the request rewards through the HTTP API.
type requestsQuarter struct {
	t          *testing.T
	api        *testutil.API
	dad        *testutil.Client
	kidA, kidB *testutil.Client
	kidAID     int64
	kidBID     int64
	planA      int64
	planB      int64
	jarB       int64 // a second plan for kid B, so a plain deposit can be compared with an approval
	ledger     []string
}

func (q *requestsQuarter) at(year int, month time.Month, day int) {
	q.t.Helper()
	setToday(q.t, q.api, year, month, day) // before signing in, so sessions stay valid
	q.dad = q.api.LoginAs("dad", parentPassword)
	q.kidA = q.api.LoginAs("ann", kidPassword)
	q.kidB = q.api.LoginAs("ben", kidPassword)
}

func (q *requestsQuarter) ask(c *testutil.Client, plan, amount int64, source string) *testutil.Response {
	return c.Do("POST", "/api/v1/deposit-requests", map[string]any{"plan_id": plan, "amount_agorot": amount, "source": source})
}

func (q *requestsQuarter) mustAsk(c *testutil.Client, plan, amount int64, source string) requestOut {
	q.t.Helper()
	res := q.ask(c, plan, amount, source)
	if res.Status != http.StatusCreated {
		q.t.Fatalf("ask %d %s: %d %s", amount, source, res.Status, res.Body)
	}
	var out requestOut
	res.JSON(&out)
	return out
}

func (q *requestsQuarter) approve(id int64) *testutil.Response {
	q.t.Helper()
	res := q.dad.Do("POST", fmt.Sprintf("/api/v1/deposit-requests/%d/approve", id), nil)
	if res.Status != http.StatusCreated {
		q.t.Fatalf("approve %d: %d %s", id, res.Status, res.Body)
	}
	return res
}

func (q *requestsQuarter) reminder(c *testutil.Client, kidID int64) reminderOut {
	q.t.Helper()
	var out reminderOut
	get(q.t, c, fmt.Sprintf("/api/v1/kids/%d/reminder", kidID), &out)
	return out
}

func (q *requestsQuarter) queryInt(query string, args ...any) int64 {
	q.t.Helper()
	var n int64
	if err := q.api.DB.QueryRow(query, args...).Scan(&n); err != nil {
		q.t.Fatalf("%s: %v", query, err)
	}
	return n
}

// overviewKid is what the parent overview says about one kid.
func (q *requestsQuarter) overviewKid(kidID int64) (pocketDeposited int64, hasntAsked bool) {
	q.t.Helper()
	var overview struct {
		Kids []struct {
			KidID                int64 `json:"kid_id"`
			PocketMoneyDeposited int64 `json:"pocket_money_deposited"`
			HasntAsked           bool  `json:"hasnt_asked"`
		} `json:"kids"`
	}
	get(q.t, q.dad, "/api/v1/overview", &overview)
	for _, kid := range overview.Kids {
		if kid.KidID == kidID {
			return kid.PocketMoneyDeposited, kid.HasntAsked
		}
	}
	q.t.Fatalf("kid %d missing from the overview", kidID)
	return 0, false
}

func (q *requestsQuarter) balance(planID int64) int64 {
	var summary summaryResponse
	get(q.t, q.dad, fmt.Sprintf("/api/v1/plans/%d/summary", planID), &summary)
	return summary.Balance
}

// entriesOf reads a plan's ledger through the API.
func (q *requestsQuarter) entriesOf(planID int64) []map[string]any {
	q.t.Helper()
	var out []map[string]any
	get(q.t, q.dad, fmt.Sprintf("/api/v1/plans/%d/entries", planID), &out)
	return out
}

// countEntries counts the plan's entries of a kind, with an amount when amount is not 0.
func (q *requestsQuarter) countEntries(kind string, amount int64, planIDs ...int64) int {
	n := 0
	for _, id := range planIDs {
		for _, e := range q.entriesOf(id) {
			if e["kind"] == kind && (amount == 0 || e["amount_agorot"] == float64(amount)) {
				n++
			}
		}
	}
	return n
}

// challengeOutcome is the outcome of the named finished challenge in the kid's rewards view, or "".
func (q *requestsQuarter) challengeOutcome(c *testutil.Client, kidID int64, name string) string {
	for _, f := range q.rewards(c, kidID).Challenges.Finished {
		if f.Name == name {
			return f.Outcome
		}
	}
	return ""
}

type kidRewardsView struct {
	Achievements []struct {
		Name   string `json:"name"`
		Kind   string `json:"kind"`
		Earned bool   `json:"earned"`
	} `json:"achievements"`
	Challenges struct {
		Open []struct {
			Name string `json:"name"`
		} `json:"open"`
		Finished []struct {
			Name    string `json:"name"`
			Outcome string `json:"outcome"`
		} `json:"finished"`
	} `json:"challenges"`
}

func (q *requestsQuarter) rewards(c *testutil.Client, kidID int64) kidRewardsView {
	q.t.Helper()
	var view kidRewardsView
	get(q.t, c, fmt.Sprintf("/api/v1/kids/%d/rewards", kidID), &view)
	return view
}

func (q *requestsQuarter) earned(c *testutil.Client, kidID int64, kind string) bool {
	for _, a := range q.rewards(c, kidID).Achievements {
		if a.Kind == kind && a.Earned {
			return true
		}
	}
	return false
}

// checkLedgerOnlyGrew fails if a ledger row seen at an earlier check changed or went away.
func (q *requestsQuarter) checkLedgerOnlyGrew(step string) {
	q.t.Helper()
	rows, err := q.api.DB.Query(`SELECT id::text || '|' || plan_id::text || '|' || kind || '|' || amount_agorot::text || '|' || effective_date::text
		FROM ledger_entries ORDER BY id`)
	if err != nil {
		q.t.Fatal(err)
	}
	defer rows.Close()
	var current []string
	for rows.Next() {
		var row string
		if err := rows.Scan(&row); err != nil {
			q.t.Fatal(err)
		}
		current = append(current, row)
	}
	if len(current) < len(q.ledger) || !slices.Equal(current[:len(q.ledger)], q.ledger) {
		q.t.Fatalf("%s: earlier ledger rows changed or vanished", step)
	}
	q.ledger = current
}

func sortedKeys(m map[string]any) []string {
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	return keys
}

func TestScenario_QuarterWithRequests(t *testing.T) {
	api := testutil.NewAPI(t)
	q := &requestsQuarter{t: t, api: api}
	setToday(t, api, 2026, time.July, 1)
	q.dad = api.SeedParent("dad", parentPassword)
	q.kidAID = api.SeedKid("ann", kidPassword).UserID
	q.kidBID = api.SeedKid("ben", kidPassword).UserID
	q.at(2026, time.July, 1)

	// Setup: both kids have minimum saving 2000, a monthly cap of 10000 on their plans and a bonus limit of 5000.
	if _, err := api.DB.Exec(`UPDATE users SET pocket_money_agorot = 5000, min_saving_agorot = 2000 WHERE role = 'kid'`); err != nil {
		t.Fatal(err)
	}
	for _, kid := range []int64{q.kidAID, q.kidBID} {
		res := q.dad.Do("PUT", fmt.Sprintf("/api/v1/rewards/settings/kids/%d", kid), map[string]any{
			"monthly_bonus_limit_agorot": 5000, "streaks": true, "challenges": true, "achievements": true,
			"forecast": true, "simulator": true, "earnings": true, "recap": true, "requests": true})
		if res.Status != http.StatusOK {
			t.Fatalf("kid settings: %d %s", res.Status, res.Body)
		}
	}
	planType := matrixPlanType("Pocket")
	planType["monthly_cap_agorot"], planType["term_months"] = 10000, 24
	typeID := createPlanType(t, q.dad, planType)["id"]
	open := func(kid int64, name string) int64 {
		return planID(openPlan(t, q.dad, map[string]any{"kid_id": kid, "plan_type_id": typeID, "name": name}))
	}
	q.planA, q.planB, q.jarB = open(q.kidAID, "A"), open(q.kidBID, "B"), open(q.kidBID, "B jar")

	// 1. The challenge, and the two starters from the migration.
	res := q.dad.Do("POST", "/api/v1/rewards/challenges", map[string]any{
		"name": "Ask every month", "description": "Ask by the 20th", "applies_to_all": true,
		"starts_on": "2026-07-01", "ends_on": "2026-08-31", "kind": "requests_every_month", "day_of_month": 20, "bonus_agorot": 1000})
	if res.Status != http.StatusCreated {
		t.Fatalf("create challenge: %d %s", res.Status, res.Body)
	}
	kinds := map[string]bool{}
	for _, a := range q.rewards(q.kidA, q.kidAID).Achievements {
		kinds[a.Kind] = true
	}
	if !kinds["requests_deposited"] || !kinds["requests_on_time"] {
		t.Fatalf("starter achievements missing: %v", kinds)
	}
	q.checkLedgerOnlyGrew("setup")

	// July closes nothing yet; the job at the month start of July has nothing to do.
	api.RunJob()

	// 2. 16 July: the reminder asks; asking makes it wait and moves no money.
	q.at(2026, time.July, 16)
	if got := q.reminder(q.kidA, q.kidAID); !got.Show || got.State != "ask" || got.Amount != 2000 || got.PlanID == nil || *got.PlanID != q.planA || got.Source != "pocket_money" {
		t.Fatalf("kid A's reminder = %+v, want ask 2000 on plan A", got)
	}
	balanceBefore := q.balance(q.planA)
	julyA := q.mustAsk(q.kidA, q.planA, 2000, "pocket_money")
	if got := q.reminder(q.kidA, q.kidAID); got.State != "waiting" || got.Amount != 2000 {
		t.Fatalf("reminder after asking = %+v, want waiting 2000", got)
	}
	if q.balance(q.planA) != balanceBefore {
		t.Fatal("a request changed the balance")
	}
	if pocket, hasntAsked := q.overviewKid(q.kidAID); pocket != 0 || hasntAsked {
		t.Fatalf("overview for kid A after asking: pocket money %d, hasnt_asked %v, want 0 and false", pocket, hasntAsked)
	}
	if _, hasntAsked := q.overviewKid(q.kidBID); !hasntAsked {
		t.Fatal("kid B has not asked but the overview does not say so")
	}

	// 3. The parent approves: a deposit dated today, the reminder is gone, "First request" is earned on return.
	plain := q.dad.Do("POST", fmt.Sprintf("/api/v1/plans/%d/deposits", q.jarB), map[string]any{"amount_agorot": 100, "source": "external"})
	if plain.Status != http.StatusCreated {
		t.Fatalf("plain deposit: %d %s", plain.Status, plain.Body)
	}
	if q.earned(q.kidA, q.kidAID, "requests_deposited") {
		t.Fatal("First request earned before any approval")
	}
	approved := q.approve(julyA.ID)
	var approvedBody, plainBody map[string]any
	approved.JSON(&approvedBody)
	plain.JSON(&plainBody)
	if !slices.Equal(sortedKeys(approvedBody), sortedKeys(plainBody)) {
		t.Fatalf("approve answered %v, a plain deposit answers %v", sortedKeys(approvedBody), sortedKeys(plainBody))
	}
	entry := approvedBody["entry"].(map[string]any)
	if entry["kind"] != "deposit" || entry["amount_agorot"] != float64(2000) || entry["source"] != "pocket_money" || entry["effective_date"] != "2026-07-16" {
		t.Fatalf("approved entry = %v, want a 2000 pocket money deposit dated 2026-07-16", entry)
	}
	if n := q.countEntries("deposit", 0, q.planA); n != 1 {
		t.Fatalf("plan A has %d deposits, want 1", n)
	}
	if got := q.reminder(q.kidA, q.kidAID); got.Show {
		t.Fatalf("reminder after the deposit = %+v, want hidden", got)
	}
	if !q.earned(q.kidA, q.kidAID, "requests_deposited") {
		t.Fatal("First request is not earned when approve returns")
	}
	if pocket, _ := q.overviewKid(q.kidAID); pocket != 2000 {
		t.Fatalf("overview pocket money for kid A = %d, want 2000", pocket)
	}
	q.checkLedgerOnlyGrew("after approve")

	// 4. Over the cap is refused; an external request is declined with a reason the kid can read.
	if res := q.ask(q.kidA, q.planA, 9000, "pocket_money"); res.Status != http.StatusConflict || res.ErrorCode() != "request_exceeds_cap" {
		t.Fatalf("ask 9000: %d %s, want 409 request_exceeds_cap", res.Status, res.Body)
	}
	external := q.mustAsk(q.kidA, q.planA, 3000, "external")
	if res := q.dad.Do("POST", fmt.Sprintf("/api/v1/deposit-requests/%d/decline", external.ID),
		map[string]any{"reason": "ask for pocket money"}); res.Status != http.StatusOK {
		t.Fatalf("decline: %d %s", res.Status, res.Body)
	}
	listA := func(c *testutil.Client) []requestOut {
		var out []requestOut
		get(t, c, fmt.Sprintf("/api/v1/kids/%d/deposit-requests", q.kidAID), &out)
		return out
	}
	declined := false
	for _, r := range listA(q.kidA) {
		if r.ID == external.ID && r.Status == "declined" && r.DeclineReason == "ask for pocket money" {
			declined = true
		}
	}
	if !declined {
		t.Fatalf("kid A's list does not show the decline reason: %+v", listA(q.kidA))
	}

	// Kid B asks late on the 18th, still by the 20th, and is approved the same day.
	q.at(2026, time.July, 18)
	julyB := q.mustAsk(q.kidB, q.planB, 2000, "pocket_money")
	q.approve(julyB.ID)
	q.checkLedgerOnlyGrew("july")

	// The job on 1 August closes July: kid A's recap counts two requests made and one deposited.
	q.at(2026, time.August, 1)
	api.RunJob()
	var recaps []recapOut
	get(t, q.kidA, fmt.Sprintf("/api/v1/kids/%d/recaps", q.kidAID), &recaps)
	if len(recaps) != 1 || recaps[0].Month != "2026-07-01" || recaps[0].Data.RequestsMade != 2 || recaps[0].Data.RequestsDeposited != 1 {
		t.Fatalf("kid A's July recap = %+v, want requests_made 2 and requests_deposited 1", recaps)
	}

	// 6. Kid B asks and is approved on 10 August.
	q.at(2026, time.August, 10)
	augustB := q.mustAsk(q.kidB, q.planB, 2000, "pocket_money")
	var augustEntryBody struct {
		Entry map[string]any `json:"entry"`
	}
	q.approve(augustB.ID).JSON(&augustEntryBody)
	q.checkLedgerOnlyGrew("august")

	// 5. Kid A asks on the last day of August; the parent approves on 1 September, which is too late for August.
	q.at(2026, time.August, 31)
	lateA := q.mustAsk(q.kidA, q.planA, 2000, "pocket_money")
	q.at(2026, time.September, 1)
	api.RunJob()
	if got := q.challengeOutcome(q.kidA, q.kidAID, "Ask every month"); got == "completed" {
		t.Fatal("kid A completed the challenge before the late request was approved")
	}
	var lateBody struct {
		Entry map[string]any `json:"entry"`
	}
	q.approve(lateA.ID).JSON(&lateBody)
	if date := lateBody.Entry["effective_date"]; date != "2026-09-01" {
		t.Fatalf("the late deposit is dated %v, want 2026-09-01", date)
	}
	api.RunJob()
	if got := q.challengeOutcome(q.kidA, q.kidAID, "Ask every month"); got != "failed" {
		t.Fatalf("kid A's challenge outcome = %q, want failed: %+v", got, q.rewards(q.kidA, q.kidAID).Challenges)
	}
	if n := q.countEntries("bonus", 0, q.planA); n != 0 {
		t.Fatalf("kid A was paid %d bonuses, want none", n)
	}

	// 6. Kid B asked in both months, so the challenge is won and the bonus is paid.
	if got := q.challengeOutcome(q.kidB, q.kidBID, "Ask every month"); got != "completed" {
		t.Fatalf("kid B's challenge outcome = %q, want completed", got)
	}
	bonusRows := func() int { return q.countEntries("bonus", 1000, q.planB, q.jarB) }
	if bonusRows() != 1 {
		t.Fatalf("kid B has %d bonus entries of 1000, want 1", bonusRows())
	}

	// 7. A parent reverses kid B's August deposit: the request stays deposited and flagged, the award stays.
	augustEntry := int64(augustEntryBody.Entry["id"].(float64))
	if res := q.dad.Do("POST", fmt.Sprintf("/api/v1/entries/%d/reversal", augustEntry), map[string]string{"note": "Counted twice"}); res.Status != http.StatusCreated {
		t.Fatalf("reverse: %d %s", res.Status, res.Body)
	}
	var bList []requestOut
	get(t, q.dad, fmt.Sprintf("/api/v1/kids/%d/deposit-requests", q.kidBID), &bList)
	flagged := false
	for _, r := range bList {
		if r.ID == augustB.ID && r.Status == "deposited" && r.DepositReversed {
			flagged = true
		}
	}
	if !flagged {
		t.Fatalf("kid B's reversed request is not deposited with deposit_reversed: %+v", bList)
	}
	if got := q.challengeOutcome(q.kidB, q.kidBID, "Ask every month"); got != "completed" || bonusRows() != 1 {
		t.Fatalf("after the reversal kid B's challenge is %q with %d bonus entries, want completed and 1", got, bonusRows())
	}
	api.RunJob()
	q.checkLedgerOnlyGrew("september")

	// 8. Privacy, audit and the ledger.
	for _, r := range listA(q.kidA) {
		if r.KidID != q.kidAID {
			t.Fatalf("kid A sees a request of kid %d", r.KidID)
		}
	}
	if res := q.kidA.Do("GET", fmt.Sprintf("/api/v1/kids/%d/deposit-requests", q.kidBID), nil); res.Status != http.StatusNotFound {
		t.Fatalf("kid A reads kid B's requests: %d, want 404", res.Status)
	}
	if res := q.kidA.Do("GET", fmt.Sprintf("/api/v1/kids/%d/reminder", q.kidBID), nil); res.Status != http.StatusNotFound {
		t.Fatalf("kid A reads kid B's reminder: %d, want 404", res.Status)
	}
	for action, want := range map[string]int64{"deposit_request.approve": 4, "deposit_request.decline": 1} {
		if got := q.queryInt(`SELECT count(*) FROM audit_log WHERE action = $1 AND actor_id IS NOT NULL`, action); got != want {
			t.Errorf("audit rows for %s = %d, want %d", action, got, want)
		}
	}
}
