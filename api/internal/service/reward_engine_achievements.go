package service

import (
	"context"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/rewards"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
)

// evaluateAchievements gives the kid every active achievement they have not earned yet and now meet
// the condition of. closing is the month that has just closed, or nil when the evaluation is not tied
// to a month close. It runs after streaks and challenges, so awards created in the same evaluation
// count. An achievement is earned once and never taken back: nothing here deletes an award, and the
// award table's unique key makes a second one impossible.
func (e *RewardEngine) evaluateAchievements(ctx context.Context, q Querier, view kidView, closing *calendar.Date) error {
	if !view.Settings.Features.Achievements {
		return nil
	}
	achievements, err := store.ActiveAchievementsForShare(ctx, q)
	if err != nil {
		return err
	}
	kidID := view.Kid.ID
	earned, err := store.EarnedAchievementIDs(ctx, q, kidID)
	if err != nil {
		return err
	}
	streakCompletions, err := store.StreakCompletionsByRule(ctx, q, kidID)
	if err != nil {
		return err
	}
	challengesCompleted, err := store.ChallengeAwardCount(ctx, q, kidID)
	if err != nil {
		return err
	}
	recapMonth := view.recapMonthFor(closing)
	for _, achievement := range achievements {
		if earned[achievement.ID] {
			continue
		}
		if isRequestAchievement(achievement.Kind) && !view.Settings.Features.Requests {
			continue // skipped, never failed: it is evaluated again when requests are switched on
		}
		counts := rewards.Counts{ChallengesCompleted: challengesCompleted, Requests: view.Requests}
		if achievement.StreakRuleID != nil {
			counts.StreakCompletions = streakCompletions[*achievement.StreakRuleID]
		}
		if !rewards.AchievementEarned(toRewardAchievement(achievement), view.Plans, counts, view.Today) {
			continue
		}
		_, _, err := e.awards.Create(ctx, q, NewAward{
			KidID: kidID, SourceKind: "achievement", RuleID: achievement.ID, Title: achievement.Name,
			RecapMonth: recapMonth, EarnedOn: view.Today, Bonus: achievement.Bonus,
			PlacementFrom: calendar.AddMonthsClamped(calendar.MonthStart(view.Today), -2), PlacementTo: view.Today,
		})
		if err != nil {
			return err
		}
	}
	return nil
}

// toRewardAchievement converts the stored definition into the shape the pure rules read.
func toRewardAchievement(a Achievement) rewards.Achievement {
	converted := rewards.Achievement{Kind: a.Kind}
	if a.Threshold != nil {
		converted.Threshold = *a.Threshold
	}
	if a.MultiplePercent != nil {
		converted.MultiplePercent = *a.MultiplePercent
	}
	if a.TargetCount != nil {
		converted.Count = *a.TargetCount
	}
	if a.DayOfMonth != nil {
		converted.DayOfMonth = *a.DayOfMonth
	}
	return converted
}

// isRequestAchievement is true for the kinds that read the kid's deposit requests.
func isRequestAchievement(kind string) bool {
	return kind == rewards.KindRequestsDeposited || kind == rewards.KindRequestsOnTime
}
