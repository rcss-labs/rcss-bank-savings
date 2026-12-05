package service

import (
	"context"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/rewards"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
)

// evaluateChallenges awards the challenges whose outcome is now certain to be completed. closing is
// the month that has just closed, or nil when the evaluation is not tied to a month close. Failed
// and open challenges write nothing: the kid's view derives them. Awards are created, never paid.
func (e *RewardEngine) evaluateChallenges(ctx context.Context, q Querier, view kidView, closing *calendar.Date) error {
	if !view.Settings.Features.Challenges {
		return nil
	}
	challenges, err := store.ChallengesForKid(ctx, q, view.Kid.ID)
	if err != nil || len(challenges) == 0 {
		return err
	}
	existing, err := store.ListAwards(ctx, q, &view.Kid.ID, "")
	if err != nil {
		return err
	}
	awarded := map[int64]bool{}
	for _, award := range existing {
		if award.SourceKind == "challenge" && award.ChallengeID != nil {
			awarded[*award.ChallengeID] = true
		}
	}
	lastClosed, anyClosed, err := store.LastKidMonth(ctx, q, view.Kid.ID)
	if err != nil {
		return err
	}
	firstPlanMonth := calendar.MonthStart(view.Plans[0].OpenedOn)
	for _, plan := range view.Plans {
		if opened := calendar.MonthStart(plan.OpenedOn); opened.Before(firstPlanMonth) {
			firstPlanMonth = opened
		}
	}
	for _, challenge := range challenges {
		if awarded[challenge.ID] || challenge.StartsOn.After(view.Today) || challenge.Kind == rewards.ChallengeParentDecides {
			continue
		}
		if challenge.Kind == rewards.ChallengeRequestsEveryMonth && !view.Settings.Features.Requests {
			continue // skipped, never failed: it is evaluated again when requests are switched on
		}
		endMonth := calendar.MonthStart(challenge.EndsOn)
		if endMonth.Before(firstPlanMonth) {
			continue // it ended before the kid had any plan
		}
		// The month a challenge ends in gets its last look while that month closes; after that it is final.
		// Months close in order, so "closed before this run" is every month before the one closing now
		// (or, outside a close, up to the kid's latest closed month).
		if (closing != nil && endMonth.Before(*closing)) || (closing == nil && anyClosed && !endMonth.After(lastClosed)) {
			continue
		}
		status := challengeStatus(challenge, view.Plans, view.Requests, view.Today)
		if status.Outcome != rewards.OutcomeCompleted {
			continue
		}
		recapMonth := view.recapMonthFor(closing)
		_, _, err := e.awards.Create(ctx, q, NewAward{
			KidID: view.Kid.ID, SourceKind: "challenge", RuleID: challenge.ID, Title: challenge.Name,
			RecapMonth: recapMonth, EarnedOn: view.Today, Bonus: challenge.Bonus, TargetPlanID: challenge.BonusPlanID,
			PlacementFrom: challenge.StartsOn, PlacementTo: challenge.EndsOn,
		})
		if err != nil {
			return err
		}
	}
	return nil
}

// toRewardChallenge converts a stored challenge into the shape the pure challenge rules read.
func toRewardChallenge(c store.Challenge) rewards.Challenge {
	out := rewards.Challenge{Kind: c.Kind, StartsOn: c.StartsOn, EndsOn: c.EndsOn}
	if c.Amount != nil {
		out.Amount = *c.Amount
	}
	if c.Source != nil {
		out.Source = *c.Source
	}
	if c.ConditionPlanID != nil {
		out.PlanID = *c.ConditionPlanID
	}
	if c.DayOfMonth != nil {
		out.DayOfMonth = *c.DayOfMonth
	}
	return out
}

// challengeStatus decides a challenge today. The requests_every_month kind reads the kid's requests;
// every other kind reads the plans. The engine, the kid's view and the bonus report all use it.
func challengeStatus(c store.Challenge, plans []rewards.Plan, requests []rewards.Request, today calendar.Date) rewards.ChallengeStatus {
	if c.Kind == rewards.ChallengeRequestsEveryMonth {
		return rewards.EvaluateRequestChallenge(toRewardChallenge(c), requests, today)
	}
	return rewards.EvaluateChallenge(toRewardChallenge(c), plans, today)
}
