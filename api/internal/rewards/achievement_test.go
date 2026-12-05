package rewards_test

import (
	"strings"
	"testing"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/rewards"
)

func entryOf(t *testing.T, kind, date string, amount money.Agorot, live bool) rewards.Entry {
	return rewards.Entry{Kind: kind, Amount: amount, Date: day(t, date), Live: live}
}

func planOf(status string, entries ...rewards.Entry) rewards.Plan {
	return rewards.Plan{ID: 1, Status: status, Entries: entries}
}

func TestAchievementEarned(t *testing.T) {
	today := day(t, "2026-12-01")
	goal := money.Agorot(10000)

	interest := func(amount money.Agorot) rewards.Entry { return entryOf(t, "interest", "2026-03-01", amount, true) }
	bonus := func(amount money.Agorot) rewards.Entry { return entryOf(t, "bonus", "2026-03-02", amount, true) }
	dep := func(amount money.Agorot) rewards.Entry { return entryOf(t, "deposit", "2026-01-01", amount, true) }

	interestTotal := rewards.Achievement{Kind: rewards.KindInterestTotal, Threshold: 10000}
	multiple := rewards.Achievement{Kind: rewards.KindBalanceMultiple, MultiplePercent: 200}
	held := rewards.Achievement{Kind: rewards.KindPlansHeldToEnd, Count: 1}
	goals := rewards.Achievement{Kind: rewards.KindGoalsReached, Count: 1}

	withdrawn := planOf("closed", dep(10000), entryOf(t, "withdrawal", "2026-05-01", -10000, true))
	reversedWithdrawal := planOf("closed", dep(10000),
		entryOf(t, "withdrawal", "2026-05-01", -10000, false),
		entryOf(t, "reversal", "2026-05-02", 10000, true))

	goalPlan := func(entries ...rewards.Entry) rewards.Plan {
		p := planOf("active", entries...)
		p.IsGoal, p.GoalAmount = true, &goal
		return p
	}

	tests := []struct {
		name   string
		a      rewards.Achievement
		plans  []rewards.Plan
		counts rewards.Counts
		want   bool
	}{
		{"interest below threshold", interestTotal, []rewards.Plan{planOf("active", interest(9999))}, rewards.Counts{}, false},
		{"interest at threshold", interestTotal, []rewards.Plan{planOf("active", interest(10000))}, rewards.Counts{}, true},
		{"interest summed over plans", interestTotal, []rewards.Plan{planOf("active", interest(6000)), planOf("matured", interest(4000))}, rewards.Counts{}, true},
		{"bonus does not count as interest", interestTotal, []rewards.Plan{planOf("active", interest(6000), bonus(4000))}, rewards.Counts{}, false},
		{"reversed interest does not count", interestTotal, []rewards.Plan{planOf("active", entryOf(t, "interest", "2026-03-01", 10000, false))}, rewards.Counts{}, false},

		{"balance doubled exactly", multiple, []rewards.Plan{planOf("active", dep(10000), interest(10000))}, rewards.Counts{}, true},
		{"balance one agora short", multiple, []rewards.Plan{planOf("active", dep(10000), interest(9999))}, rewards.Counts{}, false},
		{"no deposits with a bonus", multiple, []rewards.Plan{planOf("active", bonus(5000))}, rewards.Counts{}, false},

		{"closed after early withdrawal", held, []rewards.Plan{withdrawn}, rewards.Counts{}, false},
		{"withdrawal reversed", held, []rewards.Plan{reversedWithdrawal}, rewards.Counts{}, true},
		{"active plan", held, []rewards.Plan{planOf("active", dep(10000))}, rewards.Counts{}, false},
		{"matured plan", held, []rewards.Plan{planOf("matured", dep(10000))}, rewards.Counts{}, true},

		{"goal reached", goals, []rewards.Plan{goalPlan(dep(10000))}, rewards.Counts{}, true},
		{"goal not reached", goals, []rewards.Plan{goalPlan(dep(9999))}, rewards.Counts{}, false},
		{"goal reached then dropped by a withdrawal", goals, []rewards.Plan{goalPlan(dep(10000), entryOf(t, "withdrawal", "2026-06-01", -5000, true))}, rewards.Counts{}, true},
		{"plan without a goal never counts", goals, []rewards.Plan{planOf("active", dep(10000))}, rewards.Counts{}, false},

		{"streak completions at target", rewards.Achievement{Kind: rewards.KindStreakCompleted, Count: 3}, nil, rewards.Counts{StreakCompletions: 3}, true},
		{"streak completions below target", rewards.Achievement{Kind: rewards.KindStreakCompleted, Count: 3}, nil, rewards.Counts{StreakCompletions: 2}, false},
		{"challenges at target", rewards.Achievement{Kind: rewards.KindChallengesCompleted, Count: 2}, nil, rewards.Counts{ChallengesCompleted: 2}, true},
		{"challenges below target", rewards.Achievement{Kind: rewards.KindChallengesCompleted, Count: 2}, nil, rewards.Counts{ChallengesCompleted: 1}, false},

		{"parent awarded is never earned by code", rewards.Achievement{Kind: rewards.KindParentAwarded}, []rewards.Plan{goalPlan(dep(10000))}, rewards.Counts{StreakCompletions: 9, ChallengesCompleted: 9}, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := rewards.AchievementEarned(tt.a, tt.plans, tt.counts, today); got != tt.want {
				t.Errorf("AchievementEarned = %v, want %v", got, tt.want)
			}
		})
	}
}

func TestAchievementProgress(t *testing.T) {
	today := day(t, "2026-12-01")
	plans := []rewards.Plan{planOf("active",
		entryOf(t, "deposit", "2026-01-01", 10000, true),
		entryOf(t, "interest", "2026-03-01", 5000, true))}

	cur, target := rewards.AchievementProgress(rewards.Achievement{Kind: rewards.KindInterestTotal, Threshold: 10000}, plans, rewards.Counts{}, today)
	if cur != 5000 || target != 10000 {
		t.Errorf("interest progress = %d/%d", cur, target)
	}
	cur, target = rewards.AchievementProgress(rewards.Achievement{Kind: rewards.KindBalanceMultiple, MultiplePercent: 200}, plans, rewards.Counts{}, today)
	if cur != 150 || target != 200 {
		t.Errorf("multiple progress = %d/%d", cur, target)
	}
	cur, target = rewards.AchievementProgress(rewards.Achievement{Kind: rewards.KindStreakCompleted, Count: 3}, plans, rewards.Counts{StreakCompletions: 2}, today)
	if cur != 2 || target != 3 {
		t.Errorf("streak progress = %d/%d", cur, target)
	}
}

func TestIcons_UniqueLowercaseAndValid(t *testing.T) {
	icons := rewards.Icons()
	if len(icons) != 16 {
		t.Fatalf("want 16 icons, got %d", len(icons))
	}
	seen := map[string]bool{}
	for _, id := range icons {
		if seen[id] {
			t.Errorf("duplicate icon %q", id)
		}
		seen[id] = true
		if id != strings.ToLower(id) {
			t.Errorf("icon %q is not lowercase", id)
		}
		if !rewards.ValidIcon(id) {
			t.Errorf("icon %q should be valid", id)
		}
	}
	if rewards.ValidIcon("Sprout") || rewards.ValidIcon("") || rewards.ValidIcon("unicorn") {
		t.Error("unknown ids must be invalid")
	}
	icons[0] = "mutated"
	if rewards.Icons()[0] == "mutated" {
		t.Error("Icons must return a copy")
	}
}

func TestAchievementProgress_RequestKinds(t *testing.T) {
	today := day(t, "2026-12-01")
	deposited := func(created string) rewards.Request {
		return rewards.Request{CreatedOn: day(t, created), Deposited: true, DepositedOn: day(t, created)}
	}

	one := rewards.Counts{Requests: []rewards.Request{deposited("2026-07-05")}}
	a := rewards.Achievement{Kind: rewards.KindRequestsDeposited, Count: 1}
	if current, target := rewards.AchievementProgress(a, nil, one, today); current != 1 || target != 1 {
		t.Fatalf("requests_deposited: got %d of %d", current, target)
	}
	if !rewards.AchievementEarned(a, nil, one, today) {
		t.Fatal("requests_deposited should be earned at 1")
	}

	onTime := rewards.Achievement{Kind: rewards.KindRequestsOnTime, Count: 3, DayOfMonth: 20}
	two := rewards.Counts{Requests: []rewards.Request{deposited("2026-07-05"), deposited("2026-08-05"), deposited("2026-09-25")}}
	if current, target := rewards.AchievementProgress(onTime, nil, two, today); current != 2 || target != 3 {
		t.Fatalf("requests_on_time: got %d of %d", current, target)
	}
	if rewards.AchievementEarned(onTime, nil, two, today) {
		t.Fatal("2 of 3 must not be earned")
	}
	three := rewards.Counts{Requests: append(two.Requests, deposited("2026-10-01"))}
	if !rewards.AchievementEarned(onTime, nil, three, today) {
		t.Fatal("3 of 3 should be earned")
	}
}
