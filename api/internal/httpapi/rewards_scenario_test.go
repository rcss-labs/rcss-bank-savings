package httpapi_test

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/testutil"
)

// rewardsYear drives one year of the reward engine through the HTTP API with a clock the test moves.
type rewardsYear struct {
	t          *testing.T
	api        *testutil.API
	dad        *testutil.Client
	kidA, kidB *testutil.Client
	kidAID     int64
	kidBID     int64
	planA      int64 // kid A's goal plan, the one that gets pocket money
	jarA       int64 // kid A's second plan, which takes the extra deposits
	planB      int64
	dbSnapshot string
	ledger     []string
	parentOps  map[string]int // successful parent writes by audit action
}

type awardJSON struct {
	ID            int64   `json:"id"`
	KidID         int64   `json:"kid_id"`
	SourceKind    string  `json:"source_kind"`
	Title         string  `json:"title"`
	EarnedOn      string  `json:"earned_on"`
	Bonus         int64   `json:"bonus_agorot"`
	Status        string  `json:"status"`
	BonusReversed bool    `json:"bonus_reversed"`
	WaitingReason *string `json:"waiting_reason"`
}

type recapListItem struct {
	Month string `json:"month"`
	Seen  bool   `json:"seen"`
}

type forecastJSON struct {
	AlreadyReached bool    `json:"already_reached"`
	ReachDate      *string `json:"reach_date"`
	AverageMonthly int64   `json:"average_monthly_deposit"`
}

func (y *rewardsYear) at(year int, month time.Month, day int) {
	y.t.Helper()
	setToday(y.t, y.api, year, month, day) // before signing in, so sessions stay valid
	y.dad = y.api.LoginAs("dad", parentPassword)
	y.kidA = y.api.LoginAs("ann", kidPassword)
	y.kidB = y.api.LoginAs("ben", kidPassword)
}

// write sends a parent request and fails unless it answers want. It counts the call under audit action.
func (y *rewardsYear) write(method, path string, body any, want int, auditAction string) *testutil.Response {
	y.t.Helper()
	res := y.dad.Do(method, path, body)
	if res.Status != want {
		y.t.Fatalf("%s %s: %d, want %d: %s", method, path, res.Status, want, res.Body)
	}
	if auditAction != "" {
		y.parentOps[auditAction]++
	}
	return res
}

func (y *rewardsYear) deposit(planID, amount int64, source string) {
	y.t.Helper()
	y.write("POST", fmt.Sprintf("/api/v1/plans/%d/deposits", planID),
		map[string]any{"amount_agorot": amount, "source": source}, http.StatusCreated, "deposit.create")
}

func (y *rewardsYear) awards(kidID int64, status string) []awardJSON {
	y.t.Helper()
	path := fmt.Sprintf("/api/v1/rewards/awards?kid_id=%d", kidID)
	if status != "" {
		path += "&status=" + status
	}
	var out []awardJSON
	get(y.t, y.dad, path, &out)
	return out
}

func (y *rewardsYear) bonusPaidIn(kidID int64, bonusTitle string) []awardJSON {
	var out []awardJSON
	for _, a := range y.awards(kidID, "paid") {
		if bonusTitle == "" || a.Title == bonusTitle {
			out = append(out, a)
		}
	}
	return out
}

func (y *rewardsYear) queryInt(query string, args ...any) int64 {
	y.t.Helper()
	var n int64
	if err := y.api.DB.QueryRow(query, args...).Scan(&n); err != nil {
		y.t.Fatalf("%s: %v", query, err)
	}
	return n
}

func (y *rewardsYear) queryString(query string) string {
	y.t.Helper()
	var s string
	if err := y.api.DB.QueryRow(query).Scan(&s); err != nil {
		y.t.Fatalf("%s: %v", query, err)
	}
	return s
}

func (y *rewardsYear) recaps(c *testutil.Client, kidID int64) []recapListItem {
	y.t.Helper()
	var out []recapListItem
	get(y.t, c, fmt.Sprintf("/api/v1/kids/%d/recaps", kidID), &out)
	return out
}

func unseenCount(recaps []recapListItem) int {
	n := 0
	for _, r := range recaps {
		if !r.Seen {
			n++
		}
	}
	return n
}

func (y *rewardsYear) rewardNames(c *testutil.Client, kidID int64) (achievements []string, challengesFinished []string) {
	y.t.Helper()
	var view struct {
		Achievements []struct {
			Name   string `json:"name"`
			Earned bool   `json:"earned"`
		} `json:"achievements"`
		Challenges struct {
			Finished []struct {
				Name    string `json:"name"`
				Outcome string `json:"outcome"`
				EndedOn string `json:"ended_on"`
			} `json:"finished"`
		} `json:"challenges"`
	}
	get(y.t, c, fmt.Sprintf("/api/v1/kids/%d/rewards", kidID), &view)
	for _, a := range view.Achievements {
		achievements = append(achievements, a.Name)
	}
	for _, f := range view.Challenges.Finished {
		challengesFinished = append(challengesFinished, f.Name+"|"+f.Outcome+"|"+f.EndedOn)
	}
	return achievements, challengesFinished
}

// checkLedgerOnlyGrew fails if any ledger row seen at an earlier check changed or went away.
func (y *rewardsYear) checkLedgerOnlyGrew(step string) {
	y.t.Helper()
	rows, err := y.api.DB.Query(`SELECT id::text || '|' || plan_id::text || '|' || kind || '|' || amount_agorot::text || '|' || effective_date::text
		FROM ledger_entries ORDER BY id`)
	if err != nil {
		y.t.Fatal(err)
	}
	defer rows.Close()
	var current []string
	for rows.Next() {
		var row string
		if err := rows.Scan(&row); err != nil {
			y.t.Fatal(err)
		}
		current = append(current, row)
	}
	if len(current) < len(y.ledger) || !slices.Equal(current[:len(y.ledger)], y.ledger) {
		y.t.Fatalf("%s: earlier ledger rows changed or vanished", step)
	}
	y.ledger = current
}

// checkAutomaticPaymentsWithinLimits fails if the payer alone ever paid a kid more than their monthly
// limit in one calendar month. Payments a parent decided or created by hand are not automatic.
func (y *rewardsYear) checkAutomaticPaymentsWithinLimits(step string, limits map[int64]int64) {
	y.t.Helper()
	rows, err := y.api.DB.Query(`SELECT a.kid_id, date_trunc('month', e.effective_date)::date::text, SUM(a.bonus_agorot)
		FROM awards a JOIN ledger_entries e ON e.id = a.ledger_entry_id
		WHERE a.status = 'paid' AND a.decided_by IS NULL AND a.created_by IS NULL
		GROUP BY 1, 2`)
	if err != nil {
		y.t.Fatal(err)
	}
	defer rows.Close()
	for rows.Next() {
		var kid, total int64
		var month string
		if err := rows.Scan(&kid, &month, &total); err != nil {
			y.t.Fatal(err)
		}
		if total > limits[kid] {
			y.t.Fatalf("%s: kid %d was paid %d automatically in %s, limit %d", step, kid, total, month, limits[kid])
		}
	}
}

// databaseFingerprint summarises every table the job could touch, for "running again changes nothing".
func (y *rewardsYear) databaseFingerprint() string {
	return y.queryString(`SELECT
		(SELECT md5(COALESCE(string_agg(l::text, ',' ORDER BY l.id), '')) FROM ledger_entries l) || '/' ||
		(SELECT md5(COALESCE(string_agg(a::text, ',' ORDER BY a.id), '')) FROM awards a) || '/' ||
		(SELECT md5(COALESCE(string_agg(r::text, ',' ORDER BY r.kid_id, r.month), '')) FROM monthly_recaps r) || '/' ||
		(SELECT md5(COALESCE(string_agg(m::text, ',' ORDER BY m.kid_id, m.month), '')) FROM kid_months m) || '/' ||
		(SELECT md5(COALESCE(string_agg(sp::text, ',' ORDER BY sp.rule_id, sp.kid_id), '')) FROM streak_progress sp) || '/' ||
		(SELECT md5(COALESCE(string_agg(p::text, ',' ORDER BY p.id), '')) FROM plans p) || '/' ||
		(SELECT count(*)::text FROM audit_log)`)
}

func TestScenario_YearWithRewards(t *testing.T) {
	api := testutil.NewAPI(t)
	y := &rewardsYear{t: t, api: api, parentOps: map[string]int{}}
	setToday(t, api, 2027, time.January, 2)
	y.dad = api.SeedParent("dad", parentPassword)
	y.kidAID = api.SeedKid("ann", kidPassword).UserID
	y.kidBID = api.SeedKid("ben", kidPassword).UserID
	y.at(2027, time.January, 2)

	// 1. Rules. The starter streak rules would pay beside the scenario's own, so the parent removes them.
	var starter []struct {
		ID int64 `json:"id"`
	}
	get(t, y.dad, "/api/v1/rewards/streak-rules", &starter)
	for _, rule := range starter {
		y.write("DELETE", fmt.Sprintf("/api/v1/rewards/streak-rules/%d", rule.ID), nil, http.StatusNoContent, "streak_rule.delete")
	}
	y.write("PUT", fmt.Sprintf("/api/v1/rewards/settings/kids/%d", y.kidAID), map[string]any{
		"monthly_bonus_limit_agorot": 5000, "streaks": true, "challenges": true, "achievements": true,
		"forecast": true, "simulator": true, "earnings": true, "recap": true}, http.StatusOK, "reward_settings.update_kid")
	var settings struct {
		Kids []struct {
			KidID int64 `json:"kid_id"`
			Limit int64 `json:"monthly_bonus_limit_agorot"`
		} `json:"kids"`
	}
	get(t, y.dad, "/api/v1/rewards/settings", &settings)
	limits := map[int64]int64{}
	for _, kid := range settings.Kids {
		limits[kid.KidID] = kid.Limit
	}
	if limits[y.kidAID] != 5000 || limits[y.kidBID] != 0 {
		t.Fatalf("monthly limits = %v, want kid A 5000 and kid B the default 0", limits)
	}
	y.write("POST", "/api/v1/rewards/streak-rules", map[string]any{
		"name": "Steady saver", "applies_to_all": true, "amount_agorot": 3000, "months": 3, "bonus_agorot": 1000, "repeats": true,
	}, http.StatusCreated, "streak_rule.create")
	y.write("POST", "/api/v1/rewards/challenges", map[string]any{
		"name": "Twenty thousand", "description": "Save 200 in four months", "applies_to_all": false, "kid_ids": []int64{y.kidAID},
		"starts_on": "2027-01-01", "ends_on": "2027-04-30", "kind": "deposit_total", "amount_agorot": 20000, "bonus_agorot": 2000,
	}, http.StatusCreated, "challenge.create")
	var decides struct {
		ID int64 `json:"id"`
	}
	y.write("POST", "/api/v1/rewards/challenges", map[string]any{
		"name": "Help at home", "description": "A parent decides", "applies_to_all": true,
		"starts_on": "2027-06-01", "ends_on": "2027-07-31", "kind": "parent_decides", "bonus_agorot": 500,
	}, http.StatusCreated, "challenge.create").JSON(&decides)
	var hidden struct {
		ID int64 `json:"id"`
	}
	y.write("POST", "/api/v1/rewards/achievements", map[string]any{
		"name": "Quiet hero", "description": "Seen only by whoever earns it", "icon": "star", "kind": "parent_awarded",
		"hidden": true, "bonus_agorot": 500,
	}, http.StatusCreated, "achievement.create").JSON(&hidden)

	// 2. Plans. Kid A's pocket money goes to a goal plan; the extra deposits for the challenge go to a second plan,
	// so the goal plan's own deposit history stays plain pocket money.
	free := matrixPlanType("Free")
	free["accepts_external"], free["term_months"] = true, 24 // still active when the year ends
	typeID := createPlanType(t, y.dad, free)["id"]
	goalType := matrixPlanType("Goal")
	goalType["is_goal"], goalType["term_months"] = true, 24
	goalTypeID := createPlanType(t, y.dad, goalType)["id"]
	open := func(kid int64, planType any, name string, extra map[string]any) int64 {
		body := map[string]any{"kid_id": kid, "plan_type_id": planType, "name": name}
		for k, v := range extra {
			body[k] = v
		}
		return int64(openPlan(t, y.dad, body)["id"].(float64))
	}
	y.planA = open(y.kidAID, goalTypeID, "Bike", map[string]any{"goal_name": "Bike", "goal_amount_agorot": 60000})
	y.jarA = open(y.kidAID, typeID, "Jar", nil)
	y.planB = open(y.kidBID, typeID, "Savings", nil)
	y.parentOps["plan.open"] = 3
	y.parentOps["plan_type.create"] = 2

	var (
		previousReach   string
		previousAverage int64
		closedMonths    []string
		kidBFirstWaited int64
		hiddenGranted   bool
	)
	y.ledger = nil
	y.checkLedgerOnlyGrew("setup")

	// 3. Twelve months. Each month: deposits mid-month, then the job on the 2nd of the next month closes it.
	for index := 0; index < 12; index++ {
		month := time.Month(index + 1)
		label := fmt.Sprintf("2027-%02d", index+1)
		y.at(2027, month, 10)

		kidADeposit := int64(3000)
		if month == time.May {
			kidADeposit = 2000 // 4. one month short: the streak resets, nothing is taken away
		}
		y.deposit(y.planA, kidADeposit, "pocket_money")
		y.deposit(y.planB, 3000, "pocket_money")

		if month == time.March {
			// 5. The challenge completes on the deposit that reaches 20000, on that day.
			y.at(2027, month, 20)
			y.deposit(y.jarA, 10000, "external")
			if _, finished := y.rewardNames(y.kidA, y.kidAID); len(finished) != 0 {
				t.Fatalf("challenge finished at 19000 saved: %v", finished)
			}
			y.at(2027, month, 25)
			y.deposit(y.jarA, 1000, "external")
			paid := y.bonusPaidIn(y.kidAID, "Twenty thousand")
			if len(paid) != 1 || paid[0].Bonus != 2000 || paid[0].EarnedOn != "2027-03-25" || paid[0].SourceKind != "challenge" {
				t.Fatalf("challenge award after the 20000th agora = %+v, want one paid 2000 earned on 2027-03-25", paid)
			}
			if _, finished := y.rewardNames(y.kidA, y.kidAID); len(finished) != 1 || !strings.HasPrefix(finished[0], "Twenty thousand|completed|") {
				t.Fatalf("kid A's finished challenges = %v, want the completed one", finished)
			}
		}
		if month == time.June {
			// 6. The parent grants the hidden achievement; only kid A ever sees it.
			y.at(2027, month, 20)
			achievements, _ := y.rewardNames(y.kidA, y.kidAID)
			if slices.Contains(achievements, "Quiet hero") {
				t.Fatal("hidden achievement shown to kid A before it is granted")
			}
			y.write("POST", fmt.Sprintf("/api/v1/rewards/achievements/%d/grants", hidden.ID), map[string]any{"kid_id": y.kidAID},
				http.StatusCreated, "achievement.grant")
			hiddenGranted = true
			// A manual bonus for kid B: parents may pay it past the limit.
			y.write("POST", fmt.Sprintf("/api/v1/plans/%d/bonuses", y.planB), map[string]any{"amount_agorot": 300, "note": "Tidy room"},
				http.StatusCreated, "bonus.manual")
			// The parent takes it back: the money is reversed, the award stays on record.
			manualEntry := y.queryInt(`SELECT id FROM ledger_entries WHERE plan_id = $1 AND kind = 'bonus' AND amount_agorot = 300`, y.planB)
			y.write("POST", fmt.Sprintf("/api/v1/entries/%d/reversal", manualEntry), map[string]string{"note": "Wrong kid"},
				http.StatusCreated, "ledger.reverse")
			reversedAward := false
			for _, a := range y.awards(y.kidBID, "paid") {
				if a.SourceKind == "manual" && a.Bonus == 300 && a.BonusReversed {
					reversedAward = true
				}
			}
			if !reversedAward {
				t.Fatalf("kid B's reversed manual bonus is not a paid award flagged bonus_reversed: %+v", y.awards(y.kidBID, ""))
			}
		}
		if hiddenGranted {
			if achievements, _ := y.rewardNames(y.kidA, y.kidAID); !slices.Contains(achievements, "Quiet hero") {
				t.Fatalf("%s: granted achievement missing from kid A's view: %v", label, achievements)
			}
		}
		if achievements, _ := y.rewardNames(y.kidB, y.kidBID); slices.Contains(achievements, "Quiet hero") {
			t.Fatalf("%s: hidden achievement shown to kid B", label)
		}
		if month == time.July {
			y.at(2027, month, 12)
			y.write("POST", fmt.Sprintf("/api/v1/rewards/challenges/%d/completions", decides.ID), map[string]any{"kid_id": y.kidAID},
				http.StatusCreated, "challenge.complete")
		}

		// The job on the 2nd of the next month closes this one.
		y.at(2027+(index+1)/12, time.Month((index+1)%12+1), 2)
		api.RunJob()
		closedMonths = append(closedMonths, label+"-01")
		y.at(2027+(index+1)/12, time.Month((index+1)%12+1), 2)

		// 7. Per-month checks.
		for _, kid := range []struct {
			client *testutil.Client
			id     int64
		}{{y.kidA, y.kidAID}, {y.kidB, y.kidBID}} {
			recaps := y.recaps(kid.client, kid.id)
			var months []string
			for _, r := range recaps {
				months = append(months, r.Month)
			}
			slices.Sort(months)
			if !slices.Equal(months, closedMonths) {
				t.Fatalf("%s: kid %d recaps %v, want exactly one per closed month %v", label, kid.id, months, closedMonths)
			}
			if kid.id == y.kidAID {
				if got := unseenCount(recaps); got != 1 {
					t.Fatalf("%s: kid A has %d unseen recaps, want 1 (zero before the month closed)", label, got)
				}
				res := kid.client.Do("POST", fmt.Sprintf("/api/v1/kids/%d/recaps/%s/seen", kid.id, label), nil)
				if res.Status != http.StatusNoContent {
					t.Fatalf("%s: mark seen: %d %s", label, res.Status, res.Body)
				}
				if got := unseenCount(y.recaps(kid.client, kid.id)); got != 0 {
					t.Fatalf("%s: kid A has %d unseen recaps after marking, want 0", label, got)
				}
			} else if got := unseenCount(recaps); got != len(closedMonths) {
				t.Fatalf("%s: kid B has %d unseen recaps, want %d (never marked)", label, got, len(closedMonths))
			}
		}

		var forecast forecastJSON
		get(t, y.kidA, fmt.Sprintf("/api/v1/plans/%d/forecast", y.planA), &forecast)
		if forecast.ReachDate == nil || forecast.AlreadyReached {
			t.Fatalf("%s: forecast has no reach date to compare (reach date %v, already reached %v)", label, forecast.ReachDate, forecast.AlreadyReached)
		}
		{
			// The forecast is an estimate from the recent monthly average, so a thinner month (May's 2000) lowers
			// the average and may push the date out. With the average steady or rising, it never moves later.
			if previousReach != "" && forecast.AverageMonthly >= previousAverage && *forecast.ReachDate > previousReach {
				t.Fatalf("%s: forecast reach date moved later: %s -> %s while the average deposit went %d -> %d",
					label, previousReach, *forecast.ReachDate, previousAverage, forecast.AverageMonthly)
			}
			previousReach, previousAverage = *forecast.ReachDate, forecast.AverageMonthly
		}

		var liability struct {
			Bonuses struct {
				PaidTotal int64 `json:"paid_total"`
			} `json:"bonuses"`
		}
		get(t, y.dad, "/api/v1/liability", &liability)
		liveBonuses := y.queryInt(`SELECT COALESCE(SUM(amount_agorot), 0) FROM ledger_entries e
			WHERE kind = 'bonus' AND NOT EXISTS (SELECT 1 FROM ledger_entries r WHERE r.reverses_entry_id = e.id)`)
		if liability.Bonuses.PaidTotal != liveBonuses {
			t.Fatalf("%s: liability bonuses.paid_total %d, live bonus entries sum %d", label, liability.Bonuses.PaidTotal, liveBonuses)
		}
		y.checkAutomaticPaymentsWithinLimits(label, limits)
		if month == time.April || month == time.May {
			want := map[time.Month]int64{time.April: 1, time.May: 0}[month]
			run := y.queryInt(`SELECT sp.run_count FROM streak_progress sp JOIN streak_rules r ON r.id = sp.rule_id
				WHERE r.name = 'Steady saver' AND sp.kid_id = $1`, y.kidAID)
			if run != want {
				t.Fatalf("%s: kid A's streak run is %d, want %d", label, run, want)
			}
		}
		y.checkLedgerOnlyGrew(label)

		// 3. After month 3 kid A has a paid 1000 bonus; kid B's identical award waits, shows on the overview, and is approved.
		if month == time.March {
			paidA := y.bonusPaidIn(y.kidAID, "Steady saver")
			if len(paidA) != 1 || paidA[0].Bonus != 1000 || paidA[0].SourceKind != "streak" {
				t.Fatalf("after month 3 kid A's streak awards = %+v, want one paid 1000", paidA)
			}
			waitingB := y.awards(y.kidBID, "waiting")
			if len(waitingB) != 1 || waitingB[0].Bonus != 1000 || waitingB[0].SourceKind != "streak" ||
				waitingB[0].WaitingReason == nil || *waitingB[0].WaitingReason != "monthly_limit" {
				t.Fatalf("after month 3 kid B's waiting awards = %+v, want one 1000 waiting for monthly_limit", waitingB)
			}
			var overview struct {
				Kids []struct {
					KidID         int64 `json:"kid_id"`
					AwardsWaiting []struct {
						AwardID int64  `json:"award_id"`
						Reason  string `json:"reason"`
					} `json:"awards_waiting"`
				} `json:"kids"`
			}
			get(t, y.dad, "/api/v1/overview", &overview)
			shown := false
			for _, kid := range overview.Kids {
				if kid.KidID == y.kidBID && len(kid.AwardsWaiting) == 1 && kid.AwardsWaiting[0].AwardID == waitingB[0].ID &&
					kid.AwardsWaiting[0].Reason == "monthly_limit" {
					shown = true
				}
			}
			if !shown {
				t.Fatalf("kid B's waiting award is not on the overview: %+v", overview.Kids)
			}
			kidBFirstWaited = waitingB[0].ID
			before := y.queryInt(`SELECT COALESCE(SUM(amount_agorot), 0) FROM ledger_entries WHERE plan_id = $1`, y.planB)
			y.write("POST", fmt.Sprintf("/api/v1/rewards/awards/%d/approve", kidBFirstWaited), map[string]any{}, http.StatusOK, "award.approve")
			after := y.queryInt(`SELECT COALESCE(SUM(amount_agorot), 0) FROM ledger_entries WHERE plan_id = $1`, y.planB)
			if after-before != 1000 {
				t.Fatalf("approving kid B's award changed the plan by %d, want 1000", after-before)
			}
			if paid := y.bonusPaidIn(y.kidBID, "Steady saver"); len(paid) != 1 || paid[0].ID != kidBFirstWaited {
				t.Fatalf("after approval kid B's paid awards = %+v", paid)
			}
		}
		// 4. The 2000 month: no streak award pays for it, and nothing already paid is taken back.
		if month == time.May {
			if paid := y.bonusPaidIn(y.kidAID, "Steady saver"); len(paid) != 1 {
				t.Fatalf("after the short month kid A's streak awards = %+v, want still just the first", paid)
			}
		}
	}

	// 8. The end of the year.
	paidA := y.bonusPaidIn(y.kidAID, "Steady saver")
	if len(paidA) != 3 {
		t.Fatalf("kid A earned %d streak bonuses over the year, want 3 (Jan-Mar, Jun-Aug, Sep-Nov)", len(paidA))
	}
	before := y.databaseFingerprint()
	api.RunJob()
	api.RunJob()
	if after := y.databaseFingerprint(); after != before {
		t.Fatalf("running the job twice more changed the database:\nbefore %s\nafter  %s", before, after)
	}
	y.checkLedgerOnlyGrew("end")

	// Every parent action has its audit row, and every payment has one that names its ledger entry.
	for action, want := range y.parentOps {
		var got int64
		got = y.queryInt(`SELECT count(*) FROM audit_log WHERE action = $1 AND actor_id IS NOT NULL`, action)
		if got != int64(want) {
			t.Errorf("audit rows for %s = %d, want %d", action, got, want)
		}
	}
	unaudited := y.queryInt(`SELECT count(*) FROM ledger_entries e WHERE e.kind = 'bonus' AND NOT EXISTS (
		SELECT 1 FROM audit_log a WHERE a.action IN ('bonus.pay', 'award.approve', 'bonus.manual')
		  AND (a.detail->>'entry_id')::bigint = e.id)`)
	if unaudited != 0 {
		t.Errorf("%d bonus entries have no audit row", unaudited)
	}
	if automatic := y.queryInt(`SELECT count(*) FROM audit_log WHERE action = 'bonus.pay' AND actor_id IS NULL`); automatic == 0 {
		t.Error("no automatic payment was audited")
	}
}
