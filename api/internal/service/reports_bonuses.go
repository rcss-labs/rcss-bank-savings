package service

import (
	"context"
	"slices"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/rewards"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
)

// BonusFigures are the bonus amounts of one kid, or the sums over every kid.
// NextMonthPossible is the most the active rules could pay; NextMonthAutomaticMax is the part of it
// that can leave the bank without a parent's approval (it stays within the monthly limit).
type BonusFigures struct {
	PaidTotal             money.Agorot `json:"paid_total"`
	PaidThisMonth         money.Agorot `json:"paid_this_month"`
	Waiting               money.Agorot `json:"waiting"`
	NextMonthPossible     money.Agorot `json:"next_month_possible"`
	NextMonthAutomaticMax money.Agorot `json:"next_month_automatic_max"`
}

// KidBonuses is one kid's row of the liability's bonus section.
type KidBonuses struct {
	KidID        int64        `json:"kid_id"`
	KidName      string       `json:"kid_name"`
	MonthlyLimit money.Agorot `json:"monthly_limit"`
	BonusFigures
}

// LiabilityBonuses is the bonus section of the liability report.
type LiabilityBonuses struct {
	BonusFigures
	Kids []KidBonuses `json:"kids"`
}

// WaitingAward is an award on the overview that needs a parent's decision.
type WaitingAward struct {
	AwardID         int64        `json:"award_id"`
	Title           string       `json:"title"`
	BonusAgorot     money.Agorot `json:"bonus_agorot"`
	Reason          string       `json:"reason"`
	SuggestedPlanID *int64       `json:"suggested_plan_id"`
}

// liabilityBonuses adds up paid, waiting and possible bonuses per kid. Inactive kids appear only
// while they still have paid or waiting bonuses, and promise nothing for next month.
func (r *Reports) liabilityBonuses(ctx context.Context, users []store.User, today calendar.Date) (LiabilityBonuses, error) {
	out := LiabilityBonuses{Kids: []KidBonuses{}}
	q := r.store.DB()
	catalog, err := r.loadBonusCatalog(ctx)
	if err != nil {
		return LiabilityBonuses{}, err
	}
	for _, u := range users {
		if u.Role != RoleKid {
			continue
		}
		row := KidBonuses{KidID: u.ID, KidName: u.DisplayName}
		var err error
		if row.PaidTotal, err = store.BonusesPaidTotal(ctx, q, u.ID); err != nil {
			return LiabilityBonuses{}, err
		}
		if row.PaidThisMonth, err = store.BonusesPaidInMonth(ctx, q, u.ID, today); err != nil {
			return LiabilityBonuses{}, err
		}
		awards, err := store.ListAwards(ctx, q, &u.ID, "")
		if err != nil {
			return LiabilityBonuses{}, err
		}
		earned := earnedSources{challenges: map[int64]bool{}, achievements: map[int64]bool{}}
		for _, a := range awards {
			if a.Status == store.AwardWaiting {
				row.Waiting += a.Bonus
			}
			if a.ChallengeID != nil {
				earned.challenges[*a.ChallengeID] = true
			}
			if a.AchievementID != nil {
				earned.achievements[*a.AchievementID] = true
			}
		}
		effective, err := r.settings.Effective(ctx, q, u.ID)
		if err != nil {
			return LiabilityBonuses{}, err
		}
		row.MonthlyLimit = effective.MonthlyBonusLimit
		if u.Active {
			if row.NextMonthPossible, err = r.nextMonthPossible(ctx, u.ID, effective.Features, today, catalog, earned); err != nil {
				return LiabilityBonuses{}, err
			}
			row.NextMonthAutomaticMax = min(row.NextMonthPossible, row.MonthlyLimit)
		} else if row.PaidTotal == 0 && row.Waiting == 0 {
			continue
		}
		out.Kids = append(out.Kids, row)
		out.PaidTotal += row.PaidTotal
		out.PaidThisMonth += row.PaidThisMonth
		out.Waiting += row.Waiting
		out.NextMonthPossible += row.NextMonthPossible
		out.NextMonthAutomaticMax += row.NextMonthAutomaticMax
	}
	return out, nil
}

// bonusCatalog is what the active rules could pay, loaded once per report.
type bonusCatalog struct {
	streakRules  []store.StreakRule
	achievements []store.Achievement
}

// earnedSources are the challenges and achievements a kid already has an award for.
type earnedSources struct{ challenges, achievements map[int64]bool }

func (r *Reports) loadBonusCatalog(ctx context.Context) (bonusCatalog, error) {
	rules, err := store.ListStreakRules(ctx, r.store.DB())
	if err != nil {
		return bonusCatalog{}, err
	}
	achievements, err := store.ActiveAchievements(ctx, r.store.DB())
	if err != nil {
		return bonusCatalog{}, err
	}
	return bonusCatalog{streakRules: rules, achievements: achievements}, nil
}

// nextMonthPossible is the most the kid's active rules could pay: each streak rule one month from
// completing, each open challenge that starts by the end of next month, each unearned achievement.
// A feature switched off for the bank or the kid adds nothing. A parent_decides challenge that ended
// before this month began is left out: nobody is deciding it any more.
func (r *Reports) nextMonthPossible(ctx context.Context, kidID int64, features Features, today calendar.Date,
	catalog bonusCatalog, earned earnedSources) (money.Agorot, error) {
	var total money.Agorot
	if features.Streaks {
		for _, rule := range catalog.streakRules {
			if !rule.Active || !(rule.AppliesToAll || slices.Contains(rule.KidIDs, kidID)) {
				continue
			}
			run, completions, err := store.StreakProgress(ctx, r.store.DB(), rule.ID, kidID)
			if err != nil {
				return 0, err
			}
			if run == rule.Months-1 && (rule.Repeats || completions == 0) {
				total += rule.Bonus
			}
		}
	}
	if features.Challenges {
		bonus, err := r.openChallengeBonuses(ctx, kidID, features.Requests, today, earned.challenges)
		if err != nil {
			return 0, err
		}
		total += bonus
	}
	if features.Achievements {
		for _, a := range catalog.achievements {
			if !earned.achievements[a.ID] && (features.Requests || !isRequestAchievement(a.Kind)) {
				total += a.Bonus
			}
		}
	}
	return total, nil
}

// openChallengeBonuses sums the bonuses of the kid's active challenges that are not awarded, are not
// failed and start on or before the last day of next month.
func (r *Reports) openChallengeBonuses(ctx context.Context, kidID int64, requestsOn bool, today calendar.Date, awarded map[int64]bool) (money.Agorot, error) {
	challenges, err := store.ChallengesForKid(ctx, r.store.DB(), kidID)
	if err != nil {
		return 0, err
	}
	lastDayOfNextMonth := calendar.NextMonthStart(calendar.NextMonthStart(today)).AddDays(-1)
	var plans []rewards.Plan
	var requests []rewards.Request
	plansLoaded := false
	var total money.Agorot
	for _, c := range challenges {
		if awarded[c.ID] || c.StartsOn.After(lastDayOfNextMonth) {
			continue
		}
		if c.Kind == rewards.ChallengeRequestsEveryMonth && !requestsOn {
			continue
		}
		if c.Kind == rewards.ChallengeParentDecides && c.EndsOn.Before(calendar.MonthStart(today)) {
			continue
		}
		if !plansLoaded {
			if plans, err = r.awards.rewardPlans(ctx, r.store, kidID); err != nil {
				return 0, err
			}
			if requestsOn {
				facts, err := store.RequestFacts(ctx, r.store.DB(), kidID, r.loc.String())
				if err != nil {
					return 0, err
				}
				requests = toRewardRequests(facts)
			}
			plansLoaded = true
		}
		if challengeStatus(c, plans, requests, today).Outcome == rewards.OutcomeFailed {
			continue
		}
		total += c.Bonus
	}
	return total, nil
}

// awardsWaiting lists the kid's awards that wait for a parent, with the plan a no-plan award would go into.
func (r *Reports) awardsWaiting(ctx context.Context, kidID int64) ([]WaitingAward, error) {
	awards, err := r.awards.List(ctx, AwardFilter{KidID: &kidID, Status: store.AwardWaiting})
	if err != nil {
		return nil, err
	}
	out := make([]WaitingAward, 0, len(awards))
	for _, a := range awards {
		reason := ""
		if a.WaitingReason != nil {
			reason = *a.WaitingReason
		}
		out = append(out, WaitingAward{AwardID: a.ID, Title: a.Title, BonusAgorot: a.Bonus, Reason: reason, SuggestedPlanID: a.SuggestedPlanID})
	}
	return out, nil
}
