package rewards_test

import (
	"testing"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/rewards"
)

var threeFor3000 = rewards.StreakRule{Amount: 3000, Months: 3, Repeats: true}

func TestStepStreak(t *testing.T) {
	once := rewards.StreakRule{Amount: 3000, Months: 3, Repeats: false}
	tests := []struct {
		name      string
		rule      rewards.StreakRule
		before    rewards.StreakState
		total     money.Agorot
		minSaving money.Agorot
		after     rewards.StreakState
		completed bool
	}{
		{"first qualifying month", threeFor3000, rewards.StreakState{0, 0}, 3000, 2000, rewards.StreakState{1, 0}, false},
		{"a month at exactly the minimum", threeFor3000, rewards.StreakState{2, 0}, 2000, 2000, rewards.StreakState{0, 0}, false},
		{"one agora under the rule", threeFor3000, rewards.StreakState{2, 0}, 2999, 2000, rewards.StreakState{0, 0}, false},
		{"a broken streak", threeFor3000, rewards.StreakState{2, 0}, 0, 2000, rewards.StreakState{0, 0}, false},
		{"third month completes", threeFor3000, rewards.StreakState{2, 0}, 3500, 2000, rewards.StreakState{0, 1}, true},
		{"a repeating rule starts again", threeFor3000, rewards.StreakState{0, 1}, 3000, 2000, rewards.StreakState{1, 1}, false},
		{"non-repeating rule, already completed", once, rewards.StreakState{0, 1}, 9000, 2000, rewards.StreakState{0, 1}, false},
		{"minimum raised to the rule amount", threeFor3000, rewards.StreakState{1, 0}, 3000, 3000, rewards.StreakState{0, 0}, false},
		{"saving above both", threeFor3000, rewards.StreakState{1, 0}, 3001, 3000, rewards.StreakState{2, 0}, false},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			after, completed := rewards.StepStreak(tc.rule, tc.before, tc.total, tc.minSaving)
			if after != tc.after || completed != tc.completed {
				t.Fatalf("got (%+v, %v), want (%+v, %v)", after, completed, tc.after, tc.completed)
			}
		})
	}
}

func TestStepStreak_RepeatingRulePaysEveryThreeMonths(t *testing.T) {
	state := rewards.StreakState{}
	var completedMonths []int
	for month := 1; month <= 7; month++ {
		var completed bool
		state, completed = rewards.StepStreak(threeFor3000, state, 3000, 2000)
		if completed {
			completedMonths = append(completedMonths, month)
		}
	}
	if len(completedMonths) != 2 || completedMonths[0] != 3 || completedMonths[1] != 6 {
		t.Fatalf("completed on months %v, want [3 6]", completedMonths)
	}
	if state != (rewards.StreakState{Run: 1, Completions: 2}) {
		t.Fatalf("final state %+v, want {1 2}", state)
	}
}

func TestStepStreak_TiersRunIndependently(t *testing.T) {
	short := rewards.StreakRule{Amount: 3000, Months: 3, Repeats: true}
	long := rewards.StreakRule{Amount: 5000, Months: 6, Repeats: true}
	var shortState, longState rewards.StreakState
	var shortDone, longDone int
	for month := 0; month < 6; month++ {
		var done bool
		if shortState, done = rewards.StepStreak(short, shortState, 5000, 2000); done {
			shortDone++
		}
		if longState, done = rewards.StepStreak(long, longState, 5000, 2000); done {
			longDone++
		}
	}
	if shortDone != 2 || longDone != 1 {
		t.Fatalf("completions short=%d long=%d, want 2 and 1", shortDone, longDone)
	}
}
