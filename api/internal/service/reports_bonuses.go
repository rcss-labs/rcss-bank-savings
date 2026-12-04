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
	for _, u := range users {
		if u.Role != RoleKid {
			continue
		}
		row := KidBonuses{KidID: u.ID, KidName: u.DisplayName}
		if err := q.QueryRowContext(ctx,
			`SELECT coalesce(sum(e.amount_agorot), 0),
				coalesce(sum(e.amount_agorot) FILTER (WHERE e.effective_date >= $2 AND e.effective_date < $3), 0)
			 FROM ledger_entries e JOIN plans p ON p.id = e.plan_id
			 WHERE p.kid_id = $1 AND e.kind = 'bonus'
			   AND NOT EXISTS (SELECT 1 FROM ledger_entries r WHERE r.reverses_entry_id = e.id)`,
			u.ID, calendar.MonthStart(today), calendar.NextMonthStart(today)).Scan(&row.PaidTotal, &row.PaidThisMonth); err != nil {
			return LiabilityBonuses{}, err
		}
		if err := q.QueryRowContext(ctx, `SELECT coalesce(sum(bonus_agorot), 0) FROM awards WHERE kid_id = $1 AND status = 'waiting'`,
			u.ID).Scan(&row.Waiting); err != nil {
			return LiabilityBonuses{}, err
		}
		effective, err := r.settings.Effective(ctx, q, u.ID)
		if err != nil {
			return LiabilityBonuses{}, err
		}
		row.MonthlyLimit = effective.MonthlyBonusLimit
		if u.Active {
			if row.NextMonthPossible, err = r.nextMonthPossible(ctx, u.ID, effective.Features, today); err != nil {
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

// nextMonthPossible is the most the kid's active rules could pay: each streak rule one month from
// completing, each open challenge that starts by the end of next month, each unearned achievement.
// A feature switched off for the bank or the kid adds nothing.
func (r *Reports) nextMonthPossible(ctx context.Context, kidID int64, features Features, today calendar.Date) (money.Agorot, error) {
	var total money.Agorot
	q := r.store.DB()
	if features.Streaks {
		rules, err := store.ListStreakRules(ctx, q)
		if err != nil {
			return 0, err
		}
		for _, rule := range rules {
			if !rule.Active || !(rule.AppliesToAll || slices.Contains(rule.KidIDs, kidID)) {
				continue
			}
			run, completions, err := store.StreakProgress(ctx, q, rule.ID, kidID)
			if err != nil {
				return 0, err
			}
			if run == rule.Months-1 && (rule.Repeats || completions == 0) {
				total += rule.Bonus
			}
		}
	}
	if features.Challenges {
		bonus, err := r.openChallengeBonuses(ctx, kidID, today)
		if err != nil {
			return 0, err
		}
		total += bonus
	}
	if features.Achievements {
		achievements, err := store.ActiveAchievements(ctx, q)
		if err != nil {
			return 0, err
		}
		earned, err := r.awardedSources(ctx, kidID, "achievement_id")
		if err != nil {
			return 0, err
		}
		for _, a := range achievements {
			if !earned[a.ID] {
				total += a.Bonus
			}
		}
	}
	return total, nil
}

// openChallengeBonuses sums the bonuses of the kid's active challenges that are not awarded, are not
// failed and start on or before the last day of next month.
func (r *Reports) openChallengeBonuses(ctx context.Context, kidID int64, today calendar.Date) (money.Agorot, error) {
	challenges, err := store.ChallengesForKid(ctx, r.store.DB(), kidID)
	if err != nil {
		return 0, err
	}
	awarded, err := r.awardedSources(ctx, kidID, "challenge_id")
	if err != nil {
		return 0, err
	}
	lastDayOfNextMonth := calendar.NextMonthStart(calendar.NextMonthStart(today)).AddDays(-1)
	var plans []rewards.Plan
	plansLoaded := false
	var total money.Agorot
	for _, c := range challenges {
		if awarded[c.ID] || c.StartsOn.After(lastDayOfNextMonth) {
			continue
		}
		if !plansLoaded {
			if plans, err = r.awards.rewardPlans(ctx, r.store, kidID); err != nil {
				return 0, err
			}
			plansLoaded = true
		}
		rc := rewards.Challenge{Kind: c.Kind, StartsOn: c.StartsOn, EndsOn: c.EndsOn}
		if c.Amount != nil {
			rc.Amount = *c.Amount
		}
		if c.Source != nil {
			rc.Source = *c.Source
		}
		if c.ConditionPlanID != nil {
			rc.PlanID = *c.ConditionPlanID
		}
		if rewards.EvaluateChallenge(rc, plans, today).Outcome == rewards.OutcomeFailed {
			continue
		}
		total += c.Bonus
	}
	return total, nil
}

// awardedSources returns the ids (of the given awards column) the kid already has an award for.
func (r *Reports) awardedSources(ctx context.Context, kidID int64, column string) (map[int64]bool, error) {
	rows, err := r.store.DB().QueryContext(ctx, `SELECT `+column+` FROM awards WHERE kid_id = $1 AND `+column+` IS NOT NULL`, kidID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[int64]bool{}
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		out[id] = true
	}
	return out, rows.Err()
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
