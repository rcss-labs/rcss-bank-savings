package rewards

import "github.com/rcss-labs/rcss-bank-savings/api/internal/money"

// StreakRule is "save Amount a month for Months months", optionally repeating.
type StreakRule struct {
	Amount  money.Agorot
	Months  int
	Repeats bool
}

// StreakState is a kid's progress on one rule.
type StreakState struct {
	Run, Completions int
}

// StepStreak applies one closed month. A month qualifies when it reaches the
// rule amount and exceeds the kid's minimum (saving exactly the minimum is the
// requirement, not an achievement).
func StepStreak(rule StreakRule, state StreakState, monthTotal, minSaving money.Agorot) (StreakState, bool) {
	if !rule.Repeats && state.Completions > 0 {
		return state, false
	}
	if monthTotal < rule.Amount || monthTotal <= minSaving {
		return StreakState{Run: 0, Completions: state.Completions}, false
	}
	run := state.Run + 1
	if run >= rule.Months {
		return StreakState{Run: 0, Completions: state.Completions + 1}, true
	}
	return StreakState{Run: run, Completions: state.Completions}, false
}
