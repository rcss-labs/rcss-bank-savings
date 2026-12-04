package rewards_test

import (
	"testing"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/rewards"
)

func withdrawal(t *testing.T, date string, amount money.Agorot, live bool) rewards.Entry {
	return rewards.Entry{Kind: "withdrawal", Amount: -amount, Date: day(t, date), Live: live}
}

// withdrawalReversal cancels a withdrawal: positive cash back.
func withdrawalReversal(t *testing.T, date string, amount money.Agorot) rewards.Entry {
	return rewards.Entry{Kind: "reversal", Amount: amount, Date: day(t, date), Live: true, ReversedKind: "withdrawal"}
}

func TestEvaluateChallenge(t *testing.T) {
	goal := money.Agorot(10000)
	period := func(kind string, amount money.Agorot, source string, planID int64) rewards.Challenge {
		return rewards.Challenge{Kind: kind, StartsOn: day(t, "2026-06-01"), EndsOn: day(t, "2026-06-30"), Amount: amount, Source: source, PlanID: planID}
	}
	active := func(id int64, entries ...rewards.Entry) rewards.Plan {
		return rewards.Plan{ID: id, Status: "active", Entries: entries}
	}
	revDeposit := deposit(t, "2026-06-05", "pocket_money", 3000)
	revDeposit.Live = false
	goalPlan := func(entries ...rewards.Entry) rewards.Plan {
		p := active(1, entries...)
		p.IsGoal, p.GoalAmount = true, &goal
		return p
	}
	wd := withdrawal(t, "2026-06-10", 500, true)
	wdReversed := withdrawal(t, "2026-06-10", 500, false)

	tests := []struct {
		name      string
		challenge rewards.Challenge
		plans     []rewards.Plan
		today     string
		want      rewards.Outcome
	}{
		{"deposit reached mid-period completes early", period("deposit_total", 3000, "", 0),
			[]rewards.Plan{active(1, deposit(t, "2026-06-05", "pocket_money", 3000))}, "2026-06-10", rewards.OutcomeCompleted},
		{"external does not count for pocket_money", period("deposit_total", 3000, "pocket_money", 0),
			[]rewards.Plan{active(1, deposit(t, "2026-06-05", "external", 3000))}, "2026-06-10", rewards.OutcomeOpen},
		{"deposit into another plan when plan is set", period("deposit_total", 3000, "", 2),
			[]rewards.Plan{active(1, deposit(t, "2026-06-05", "pocket_money", 3000)), active(2)}, "2026-06-10", rewards.OutcomeOpen},
		{"a deposit reversed the same month is open again", period("deposit_total", 3000, "", 0),
			[]rewards.Plan{active(1, revDeposit, reversal(t, "2026-06-09", "pocket_money", 3000))}, "2026-06-10", rewards.OutcomeOpen},
		{"deposit not reached, day after end", period("deposit_total", 3000, "", 0),
			[]rewards.Plan{active(1, deposit(t, "2026-06-05", "pocket_money", 2999))}, "2026-07-01", rewards.OutcomeFailed},
		{"deposit reached on the end date counts", period("deposit_total", 3000, "", 0),
			[]rewards.Plan{active(1, deposit(t, "2026-06-30", "pocket_money", 3000))}, "2026-06-30", rewards.OutcomeCompleted},
		{"deposit after the end date does not count", period("deposit_total", 3000, "", 0),
			[]rewards.Plan{active(1, deposit(t, "2026-07-01", "pocket_money", 3000))}, "2026-07-01", rewards.OutcomeFailed},
		{"goal reached by an interest entry", period("goal_reached", 0, "", 1),
			[]rewards.Plan{goalPlan(deposit(t, "2026-05-01", "pocket_money", 9900), rewards.Entry{Kind: "interest", Amount: 100, Date: day(t, "2026-06-15"), Live: true})}, "2026-06-15", rewards.OutcomeCompleted},
		{"goal reached after the end date fails", period("goal_reached", 0, "", 1),
			[]rewards.Plan{goalPlan(deposit(t, "2026-05-01", "pocket_money", 9900), rewards.Entry{Kind: "interest", Amount: 100, Date: day(t, "2026-07-02"), Live: true})}, "2026-07-02", rewards.OutcomeFailed},
		{"goal not yet reached mid-period", period("goal_reached", 0, "", 1),
			[]rewards.Plan{goalPlan(deposit(t, "2026-05-01", "pocket_money", 9900))}, "2026-06-15", rewards.OutcomeOpen},
		{"no withdrawals, on the end date", period("no_withdrawals", 0, "", 0),
			[]rewards.Plan{active(1)}, "2026-06-30", rewards.OutcomeOpen},
		{"no withdrawals, the day after", period("no_withdrawals", 0, "", 0),
			[]rewards.Plan{active(1)}, "2026-07-01", rewards.OutcomeCompleted},
		{"a withdrawal in the period fails at once", period("no_withdrawals", 0, "", 0),
			[]rewards.Plan{active(1, wd)}, "2026-06-11", rewards.OutcomeFailed},
		{"withdrawal reversed, still in the period", period("no_withdrawals", 0, "", 0),
			[]rewards.Plan{active(1, wdReversed, withdrawalReversal(t, "2026-06-12", 500))}, "2026-06-13", rewards.OutcomeOpen},
		{"withdrawal reversed, after the period", period("no_withdrawals", 0, "", 0),
			[]rewards.Plan{active(1, wdReversed, withdrawalReversal(t, "2026-06-12", 500))}, "2026-07-01", rewards.OutcomeCompleted},
		{"a withdrawal on another plan is ignored when plan is set", period("no_withdrawals", 0, "", 2),
			[]rewards.Plan{active(1, wd), active(2)}, "2026-07-01", rewards.OutcomeCompleted},
		{"a withdrawal outside the period is ignored", period("no_withdrawals", 0, "", 0),
			[]rewards.Plan{active(1, withdrawal(t, "2026-07-01", 500, true))}, "2026-07-01", rewards.OutcomeCompleted},
		{"a maturity payout is not a failure", period("no_withdrawals", 0, "", 0),
			[]rewards.Plan{active(1, rewards.Entry{Kind: "payout", Amount: -5000, Date: day(t, "2026-06-10"), Live: true})}, "2026-07-01", rewards.OutcomeCompleted},
		{"balance held on the end date, withdrawn the next day", period("balance_at_least", 5000, "", 1),
			[]rewards.Plan{active(1, deposit(t, "2026-05-01", "pocket_money", 5000), withdrawal(t, "2026-07-01", 5000, true))}, "2026-07-02", rewards.OutcomeCompleted},
		{"balance one agora short", period("balance_at_least", 5000, "", 1),
			[]rewards.Plan{active(1, deposit(t, "2026-05-01", "pocket_money", 4999))}, "2026-07-01", rewards.OutcomeFailed},
		{"balance is still open on the end date", period("balance_at_least", 5000, "", 1),
			[]rewards.Plan{active(1, deposit(t, "2026-05-01", "pocket_money", 5000))}, "2026-06-30", rewards.OutcomeOpen},
		{"balance summed across all plans", period("balance_at_least", 5000, "", 0),
			[]rewards.Plan{
				active(1, deposit(t, "2026-05-01", "pocket_money", 2000)),
				{ID: 2, Status: "matured", Entries: []rewards.Entry{deposit(t, "2026-05-01", "pocket_money", 3000)}},
				{ID: 3, Status: "closed", Entries: []rewards.Entry{deposit(t, "2026-05-01", "pocket_money", 9000)}},
			}, "2026-07-01", rewards.OutcomeCompleted},
		{"all-plans balance counts a plan closed after the end date", period("balance_at_least", 5000, "", 0),
			[]rewards.Plan{{ID: 1, Status: "closed", Entries: []rewards.Entry{deposit(t, "2026-05-01", "pocket_money", 5000), {Kind: "payout", Amount: -5000, Date: day(t, "2026-07-05"), Live: true}}}}, "2026-07-10", rewards.OutcomeCompleted},
		{"goal reached mid-period then withdrawn", period("goal_reached", 0, "", 1),
			[]rewards.Plan{goalPlan(deposit(t, "2026-06-10", "pocket_money", 10000), withdrawal(t, "2026-06-20", 5000, true))}, "2026-06-25", rewards.OutcomeCompleted},
		{"goal reached on the start date", period("goal_reached", 0, "", 1),
			[]rewards.Plan{goalPlan(deposit(t, "2026-05-01", "pocket_money", 10000))}, "2026-06-01", rewards.OutcomeCompleted},
		{"goal challenge without a plan fails after the end", period("goal_reached", 0, "", 0),
			[]rewards.Plan{goalPlan()}, "2026-07-01", rewards.OutcomeFailed},
		{"parent decides stays open long after the end", period("parent_decides", 0, "", 0),
			[]rewards.Plan{active(1)}, "2027-06-30", rewards.OutcomeOpen},
		{"deposit challenge before its start", period("deposit_total", 3000, "", 0),
			[]rewards.Plan{active(1, deposit(t, "2026-05-20", "pocket_money", 9000))}, "2026-05-31", rewards.OutcomeOpen},
		{"no_withdrawals before its start", period("no_withdrawals", 0, "", 0),
			[]rewards.Plan{active(1)}, "2026-05-31", rewards.OutcomeOpen},
		{"goal challenge before its start", period("goal_reached", 0, "", 1),
			[]rewards.Plan{goalPlan(deposit(t, "2026-05-01", "pocket_money", 10000))}, "2026-05-31", rewards.OutcomeOpen},
		{"balance challenge before its start", period("balance_at_least", 100, "", 1),
			[]rewards.Plan{active(1, deposit(t, "2026-05-01", "pocket_money", 5000))}, "2026-05-31", rewards.OutcomeOpen},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got := rewards.EvaluateChallenge(tc.challenge, tc.plans, day(t, tc.today))
			if got.Outcome != tc.want {
				t.Fatalf("outcome %q, want %q (status %+v)", got.Outcome, tc.want, got)
			}
		})
	}
}

func TestEvaluateChallenge_CurrentAndTarget(t *testing.T) {
	c := rewards.Challenge{Kind: "deposit_total", StartsOn: day(t, "2026-06-01"), EndsOn: day(t, "2026-06-30"), Amount: 3000}
	plans := []rewards.Plan{{ID: 1, Status: "active", Entries: []rewards.Entry{deposit(t, "2026-06-05", "pocket_money", 1200)}}}
	got := rewards.EvaluateChallenge(c, plans, day(t, "2026-06-10"))
	if got.Current != 1200 || got.Target != 3000 {
		t.Fatalf("got %d / %d, want 1200 / 3000", got.Current, got.Target)
	}
}

func TestEvaluateChallenge_DaysLeft(t *testing.T) {
	c := rewards.Challenge{Kind: "parent_decides", StartsOn: day(t, "2026-06-01"), EndsOn: day(t, "2026-06-30")}
	for _, tc := range []struct {
		today string
		want  int
	}{{"2026-06-01", 30}, {"2026-06-30", 1}, {"2026-07-01", 0}} {
		if got := rewards.EvaluateChallenge(c, nil, day(t, tc.today)).DaysLeft; got != tc.want {
			t.Fatalf("today %s: DaysLeft %d, want %d", tc.today, got, tc.want)
		}
	}
}

func TestBalanceOn(t *testing.T) {
	p := rewards.Plan{ID: 1, Entries: []rewards.Entry{
		deposit(t, "2026-06-01", "pocket_money", 1000),
		withdrawal(t, "2026-06-10", 400, true),
		deposit(t, "2026-06-11", "pocket_money", 50),
	}}
	if got := rewards.BalanceOn(p, day(t, "2026-06-10")); got != 600 {
		t.Fatalf("got %d, want 600", got)
	}
}

func TestEvaluateChallenge_GoalAndBalanceCurrentTarget(t *testing.T) {
	goal := money.Agorot(10000)
	p := rewards.Plan{ID: 1, Status: "active", IsGoal: true, GoalAmount: &goal, Entries: []rewards.Entry{deposit(t, "2026-05-01", "pocket_money", 4000)}}
	start, end := day(t, "2026-06-01"), day(t, "2026-06-30")
	g := rewards.EvaluateChallenge(rewards.Challenge{Kind: "goal_reached", StartsOn: start, EndsOn: end, PlanID: 1}, []rewards.Plan{p}, day(t, "2026-06-10"))
	if g.Current != 4000 || g.Target != 10000 {
		t.Fatalf("goal: got %d / %d, want 4000 / 10000", g.Current, g.Target)
	}
	b := rewards.EvaluateChallenge(rewards.Challenge{Kind: "balance_at_least", StartsOn: start, EndsOn: end, Amount: 5000, PlanID: 1}, []rewards.Plan{p}, day(t, "2026-06-10"))
	if b.Current != 4000 || b.Target != 5000 {
		t.Fatalf("balance: got %d / %d, want 4000 / 5000", b.Current, b.Target)
	}
}
