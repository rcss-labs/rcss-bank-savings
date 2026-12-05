package service

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/audit"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/clock"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/rewards"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
)

// Achievement is one achievement definition; see store.Achievement for the fields.
type Achievement = store.Achievement

// ErrAchievementLocked means a kid has already earned the achievement, so its condition can no longer change.
var ErrAchievementLocked = errors.New("this achievement has already been earned, so its condition cannot change")

// ErrAchievementNotParentAwarded means only a parent_awarded achievement can be given by a parent.
var ErrAchievementNotParentAwarded = errors.New("only an achievement of the parent_awarded kind can be granted by a parent")

// ErrAchievementInactive means the achievement is switched off, so it cannot be granted.
var ErrAchievementInactive = errors.New("this achievement is switched off")

// ErrKidInactive means the kid is deactivated and gets no new rewards.
var ErrKidInactive = errors.New("this kid is not active")

// ErrAchievementAlreadyAwarded means the kid has already earned the achievement.
var ErrAchievementAlreadyAwarded = errors.New("this kid already has this achievement")

const (
	minMultiplePercent = 101
	maxMultiplePercent = 10000
	maxTargetCount     = 1000
	minDayOfMonth      = 1
	maxDayOfMonth      = 28
)

// Achievements manages the achievement catalogue.
type Achievements struct {
	store *store.Store
	clock clock.Clock
	loc   *time.Location
}

func NewAchievements(s *store.Store, clk clock.Clock, loc *time.Location) *Achievements {
	return &Achievements{store: s, clock: clk, loc: loc}
}

func cloneAchievement(a Achievement) Achievement {
	if a.Threshold != nil {
		v := *a.Threshold
		a.Threshold = &v
	}
	if a.MultiplePercent != nil {
		v := *a.MultiplePercent
		a.MultiplePercent = &v
	}
	if a.TargetCount != nil {
		v := *a.TargetCount
		a.TargetCount = &v
	}
	if a.StreakRuleID != nil {
		v := *a.StreakRuleID
		a.StreakRuleID = &v
	}
	if a.DayOfMonth != nil {
		v := *a.DayOfMonth
		a.DayOfMonth = &v
	}
	return a
}

// validateAchievement checks the name, icon, bonus and the parameters the kind needs (and no others).
// checkStreakRule is false when an update leaves streak_rule_id as it was, so a rule deleted since
// does not make the achievement uneditable.
func (s *Achievements) validateAchievement(ctx context.Context, tx *store.Store, a *Achievement, checkStreakRule bool) error {
	a.Name = strings.TrimSpace(a.Name)
	if a.Name == "" || len([]rune(a.Name)) > maxNameLength {
		return ErrInvalidInput{"name must be 1 to 100 characters"}
	}
	if len([]rune(a.Description)) > maxDescriptionLength {
		return ErrInvalidInput{"description must be at most 1000 characters"}
	}
	if !rewards.ValidIcon(a.Icon) {
		return ErrInvalidInput{"icon must be one of the built-in icons"}
	}
	if a.Bonus < 0 || a.Bonus > money.MaxAmount {
		return ErrInvalidInput{"bonus_agorot must be from 0 up to the maximum amount"}
	}
	var wantThreshold, wantMultiple, wantCount, wantRule, wantDay bool
	switch a.Kind {
	case rewards.KindInterestTotal:
		wantThreshold = true
	case rewards.KindBalanceMultiple:
		wantMultiple = true
	case rewards.KindPlansHeldToEnd, rewards.KindGoalsReached, rewards.KindChallengesCompleted, rewards.KindRequestsDeposited:
		wantCount = true
	case rewards.KindStreakCompleted:
		wantCount, wantRule = true, true
	case rewards.KindRequestsOnTime:
		wantCount, wantDay = true, true
	case rewards.KindParentAwarded:
	default:
		return ErrInvalidInput{"kind is not a known achievement kind"}
	}
	for _, p := range []struct {
		field string
		given bool
		want  bool
	}{
		{"threshold_agorot", a.Threshold != nil, wantThreshold},
		{"multiple_percent", a.MultiplePercent != nil, wantMultiple},
		{"target_count", a.TargetCount != nil, wantCount},
		{"streak_rule_id", a.StreakRuleID != nil, wantRule},
		{"day_of_month", a.DayOfMonth != nil, wantDay},
	} {
		switch {
		case p.want && !p.given:
			return ErrInvalidInput{p.field + " is required for this kind"}
		case !p.want && p.given:
			return ErrInvalidInput{p.field + " does not apply to this kind"}
		}
	}
	switch {
	case wantThreshold && (*a.Threshold <= 0 || *a.Threshold > money.MaxAmount):
		return ErrInvalidInput{"threshold_agorot must be greater than 0 and at most the maximum amount"}
	case wantMultiple && (*a.MultiplePercent < minMultiplePercent || *a.MultiplePercent > maxMultiplePercent):
		return ErrInvalidInput{"multiple_percent must be between 101 and 10000"}
	case wantCount && (*a.TargetCount < 1 || *a.TargetCount > maxTargetCount):
		return ErrInvalidInput{"target_count must be between 1 and 1000"}
	case wantDay && (*a.DayOfMonth < minDayOfMonth || *a.DayOfMonth > maxDayOfMonth):
		return ErrInvalidInput{"day_of_month must be between 1 and 28"}
	}
	if wantRule && checkStreakRule {
		exists, err := tx.AchievementStreakRuleExists(ctx, *a.StreakRuleID)
		if err != nil {
			return err
		}
		if !exists {
			return ErrInvalidInput{"streak_rule_id must be an existing streak rule"}
		}
	}
	return nil
}

func sameCondition(a, b Achievement) bool {
	return a.Kind == b.Kind &&
		ptrValue(a.Threshold) == ptrValue(b.Threshold) &&
		ptrValue(a.MultiplePercent) == ptrValue(b.MultiplePercent) &&
		ptrValue(a.TargetCount) == ptrValue(b.TargetCount) &&
		ptrValue(a.StreakRuleID) == ptrValue(b.StreakRuleID) &&
		ptrValue(a.DayOfMonth) == ptrValue(b.DayOfMonth)
}

// ptrValue turns a nil pointer into nil and any other into its value, so two parameters compare by value.
func ptrValue[T comparable](p *T) any {
	if p == nil {
		return nil
	}
	return *p
}

func (s *Achievements) List(ctx context.Context) ([]Achievement, error) {
	return s.store.ListAchievements(ctx)
}

// Create validates and stores a new achievement.
func (s *Achievements) Create(ctx context.Context, actorID int64, in Achievement) (Achievement, error) {
	var id int64
	err := s.store.InTx(ctx, func(tx *store.Store) error {
		if err := s.validateAchievement(ctx, tx, &in, true); err != nil {
			return err
		}
		var err error
		if id, err = tx.InsertAchievement(ctx, actorID, in); err != nil {
			return err
		}
		in.ID = id
		return audit.Record(ctx, tx.Tx(), actorID, "achievement.create", "achievement", id, in)
	})
	if err != nil {
		return Achievement{}, err
	}
	in.ID = id
	return in, nil
}

// Update replaces the achievement with the merged, re-validated result of a patch.
// apply receives a copy of the current row and edits it in place. Once any kid has
// earned the achievement, its kind and parameters can no longer change.
func (s *Achievements) Update(ctx context.Context, actorID, id int64, apply func(*Achievement) error) (Achievement, error) {
	var merged Achievement
	err := s.store.InTx(ctx, func(tx *store.Store) error {
		current, err := tx.AchievementForUpdate(ctx, id)
		if err != nil {
			return err
		}
		merged = cloneAchievement(current)
		if err := apply(&merged); err != nil {
			return err
		}
		merged.ID = id
		if err := s.validateAchievement(ctx, tx, &merged, ptrValue(current.StreakRuleID) != ptrValue(merged.StreakRuleID)); err != nil {
			return err
		}
		if !sameCondition(current, merged) {
			earned, err := tx.AchievementHasAwards(ctx, id)
			if err != nil {
				return err
			}
			if earned {
				return ErrAchievementLocked
			}
		}
		if err := tx.UpdateAchievement(ctx, merged); err != nil {
			return err
		}
		return audit.Record(ctx, tx.Tx(), actorID, "achievement.update", "achievement", id,
			map[string]any{"before": current, "after": merged})
	})
	if err != nil {
		return Achievement{}, err
	}
	return merged, nil
}

// Delete hides the achievement; awards already given stay.
func (s *Achievements) Delete(ctx context.Context, actorID, id int64) error {
	return s.store.InTx(ctx, func(tx *store.Store) error {
		current, err := tx.AchievementForUpdate(ctx, id)
		if err != nil {
			return err
		}
		if err := tx.SoftDeleteAchievement(ctx, id); err != nil {
			return err
		}
		return audit.Record(ctx, tx.Tx(), actorID, "achievement.delete", "achievement", id, current)
	})
}

// Grant gives a parent_awarded achievement to a kid, earned today. It writes the award only; the caller
// pays what is due afterwards. Lock order: the kid, then the achievement row.
func (s *Achievements) Grant(ctx context.Context, actor Principal, achievementID, kidID int64) (Award, error) {
	var granted Award
	err := s.store.InTx(ctx, func(tx *store.Store) error {
		q := tx.DB()
		kid, err := store.UserByIDQ(ctx, q, kidID)
		if err != nil {
			return err
		}
		if kid.Role != store.RoleKid {
			return ErrNotFound
		}
		if err := store.LockKid(ctx, q, kidID); err != nil {
			return err
		}
		// A parent's grant honours the same gates as the engine (R-P9).
		effective, err := (&RewardSettings{}).Effective(ctx, q, kidID)
		if err != nil {
			return err
		}
		if !effective.Features.Achievements {
			return ErrFeatureDisabled
		}
		achievement, err := store.AchievementForShare(ctx, q, achievementID)
		if err != nil {
			return err
		}
		if achievement.Kind != rewards.KindParentAwarded {
			return ErrAchievementNotParentAwarded
		}
		if !achievement.Active {
			return ErrAchievementInactive
		}
		if !kid.Active {
			return ErrKidInactive
		}
		today := calendar.Today(s.clock, s.loc)
		inserted, created, err := (&Awards{}).Create(ctx, q, NewAward{
			KidID: kidID, SourceKind: "achievement", RuleID: achievementID, Title: achievement.Name,
			RecapMonth: calendar.MonthStart(today), EarnedOn: today, Bonus: achievement.Bonus,
			PlacementFrom: calendar.AddMonthsClamped(calendar.MonthStart(today), -2), PlacementTo: today,
			CreatedBy: &actor.UserID,
		})
		if err != nil {
			return err
		}
		if !created {
			return ErrAchievementAlreadyAwarded
		}
		granted = inserted
		return audit.Record(ctx, tx.Tx(), actor.UserID, "achievement.grant", "achievement", achievementID,
			map[string]any{"kid_id": kidID, "award_id": inserted.ID, "bonus_agorot": achievement.Bonus})
	})
	if err != nil {
		return Award{}, err
	}
	return granted, nil
}

// Award returns one award as it stands, for a caller that has just paid what was due.
func (s *Achievements) Award(ctx context.Context, awardID int64) (Award, error) {
	return store.AwardByID(ctx, s.store.DB(), awardID)
}
