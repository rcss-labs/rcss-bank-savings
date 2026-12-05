package service

import (
	"context"
	"errors"
	"log"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/audit"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/clock"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/rewards"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
)

type Challenge = store.Challenge

// ErrChallengeTermsLocked is returned when a patch changes the terms of a challenge a kid has already been awarded for.
var ErrChallengeTermsLocked = errors.New("the kind, dates, amount, source and plans of a challenge cannot change once a kid has an award for it")

const (
	maxChallengeNameLength        = 100
	maxChallengeDescriptionLength = 500
)

// Challenges manages the parent-editable challenges.
type Challenges struct {
	store  *store.Store
	clock  clock.Clock
	loc    *time.Location
	awards *Awards // TODO: wire the real *Awards through NewChallenges when constructor signatures may change; only its stateless create and pay logic is used, so the frozen constructor needs no new wiring
}

func NewChallenges(s *store.Store, clk clock.Clock, loc *time.Location) *Challenges {
	return &Challenges{store: s, clock: clk, loc: loc, awards: NewAwards(s, clk, loc, nil, NewRewardSettings(s, clk, loc))}
}

func (c *Challenges) List(ctx context.Context) ([]Challenge, error) {
	return c.store.ListChallenges(ctx)
}

// Create validates and stores a challenge for the actor.
func (c *Challenges) Create(ctx context.Context, actorID int64, in Challenge) (Challenge, error) {
	in.ID = 0
	var id int64
	err := c.store.InTx(ctx, func(tx *store.Store) error {
		if err := c.validate(ctx, tx, &in, nil); err != nil {
			return err
		}
		var err error
		if id, err = tx.InsertChallenge(ctx, in, actorID); err != nil {
			return err
		}
		in.ID = id
		return audit.Record(ctx, tx.Tx(), actorID, "challenge.create", "challenge", id, in)
	})
	if err != nil {
		return Challenge{}, err
	}
	return c.store.ChallengeByID(ctx, id)
}

// Update replaces the challenge with the merged, re-validated result of a patch.
// apply receives a copy of the current row (locked) and edits it in place.
func (c *Challenges) Update(ctx context.Context, actorID, id int64, apply func(*Challenge) error) (Challenge, error) {
	err := c.store.InTx(ctx, func(tx *store.Store) error {
		current, err := tx.ChallengeForUpdate(ctx, id)
		if err != nil {
			return err
		}
		merged := cloneChallenge(current)
		if err := apply(&merged); err != nil {
			return err
		}
		merged.ID = id
		if err := c.validate(ctx, tx, &merged, &current); err != nil {
			return err
		}
		if termsChanged(current, merged) {
			awarded, err := tx.ChallengeHasAwards(ctx, id)
			if err != nil {
				return err
			}
			if awarded {
				return ErrChallengeTermsLocked
			}
		}
		if err := tx.UpdateChallenge(ctx, merged); err != nil {
			return err
		}
		return audit.Record(ctx, tx.Tx(), actorID, "challenge.update", "challenge", id,
			map[string]any{"before": current, "after": merged})
	})
	if err != nil {
		return Challenge{}, err
	}
	return c.store.ChallengeByID(ctx, id)
}

// Delete soft-deletes the challenge; awards already given stay.
func (c *Challenges) Delete(ctx context.Context, actorID, id int64) error {
	return c.store.InTx(ctx, func(tx *store.Store) error {
		current, err := tx.ChallengeForUpdate(ctx, id)
		if err != nil {
			return err
		}
		if err := tx.SoftDeleteChallenge(ctx, id); err != nil {
			return err
		}
		return audit.Record(ctx, tx.Tx(), actorID, "challenge.delete", "challenge", id, current)
	})
}

func cloneChallenge(c Challenge) Challenge {
	c.KidIDs = slices.Clone(c.KidIDs)
	if c.Amount != nil {
		v := *c.Amount
		c.Amount = &v
	}
	if c.Source != nil {
		v := *c.Source
		c.Source = &v
	}
	if c.ConditionPlanID != nil {
		v := *c.ConditionPlanID
		c.ConditionPlanID = &v
	}
	if c.BonusPlanID != nil {
		v := *c.BonusPlanID
		c.BonusPlanID = &v
	}
	if c.DayOfMonth != nil {
		v := *c.DayOfMonth
		c.DayOfMonth = &v
	}
	return c
}

func equalPointer[T comparable](a, b *T) bool {
	if a == nil || b == nil {
		return a == b
	}
	return *a == *b
}

// termsChanged reports a difference in any field a kid's award depends on.
func termsChanged(a, b Challenge) bool {
	return a.Kind != b.Kind || !a.StartsOn.Equal(b.StartsOn) || !a.EndsOn.Equal(b.EndsOn) ||
		!equalPointer(a.Amount, b.Amount) || !equalPointer(a.Source, b.Source) ||
		!equalPointer(a.ConditionPlanID, b.ConditionPlanID) || !equalPointer(a.BonusPlanID, b.BonusPlanID) ||
		!equalPointer(a.DayOfMonth, b.DayOfMonth)
}

// validate checks a challenge against the rules of its kind and normalises it (trimmed name, sorted kid ids).
// before is the stored row on update (nil on create): kids, plans and an end date it already had are not re-checked.
func (c *Challenges) validate(ctx context.Context, tx *store.Store, in *Challenge, before *Challenge) error {
	in.Name = strings.TrimSpace(in.Name)
	if in.Name == "" || utf8.RuneCountInString(in.Name) > maxChallengeNameLength {
		return ErrInvalidInput{"name must be 1 to 100 characters"}
	}
	if utf8.RuneCountInString(in.Description) > maxChallengeDescriptionLength {
		return ErrInvalidInput{"description must be at most 500 characters"}
	}
	if in.Bonus < 0 || in.Bonus > money.MaxAmount {
		return ErrInvalidInput{"bonus_agorot must be between 0 and the maximum amount"}
	}
	if in.StartsOn == (calendar.Date{}) || in.EndsOn == (calendar.Date{}) {
		return ErrInvalidInput{"starts_on and ends_on are required"}
	}
	if in.EndsOn.Before(in.StartsOn) {
		return ErrInvalidInput{"ends_on cannot be before starts_on"}
	}
	if (before == nil || !in.EndsOn.Equal(before.EndsOn)) && in.EndsOn.Before(calendar.Today(c.clock, c.loc)) {
		return ErrInvalidInput{"ends_on cannot be in the past"}
	}
	if err := validateChallengeKind(*in); err != nil {
		return err
	}
	if in.Kind == rewards.ChallengeRequestsEveryMonth && len(rewards.FullMonths(in.StartsOn, in.EndsOn)) == 0 {
		return ErrInvalidInput{"the period must include at least one full calendar month"}
	}
	if err := validateChallengeKids(ctx, tx, in, before); err != nil {
		return err
	}
	return validateChallengePlans(ctx, tx, *in, before)
}

func validateChallengeKind(in Challenge) error {
	needsAmount, allowsSource, needsDay, planRule := false, false, false, "optional"
	switch in.Kind {
	case rewards.ChallengeDepositTotal:
		needsAmount, allowsSource = true, true
	case rewards.ChallengeNoWithdrawals:
	case rewards.ChallengeGoalReached:
		planRule = "required"
	case rewards.ChallengeBalanceAtLeast:
		needsAmount = true
	case rewards.ChallengeParentDecides:
		planRule = "forbidden"
	case rewards.ChallengeRequestsEveryMonth:
		needsDay, planRule = true, "forbidden"
	default:
		return ErrInvalidInput{"kind must be deposit_total, no_withdrawals, goal_reached, balance_at_least, parent_decides or requests_every_month"}
	}
	switch {
	case needsAmount && (in.Amount == nil || *in.Amount <= 0 || *in.Amount > money.MaxAmount):
		return ErrInvalidInput{"amount_agorot must be greater than 0 and at most the maximum amount for this kind"}
	case !needsAmount && in.Amount != nil:
		return ErrInvalidInput{"amount_agorot is not allowed for this kind"}
	case needsDay && (in.DayOfMonth == nil || *in.DayOfMonth < minDayOfMonth || *in.DayOfMonth > maxDayOfMonth):
		return ErrInvalidInput{"day_of_month must be between 1 and 28 for this kind"}
	case !needsDay && in.DayOfMonth != nil:
		return ErrInvalidInput{"day_of_month is not allowed for this kind"}
	case in.Source != nil && !allowsSource:
		return ErrInvalidInput{"source is not allowed for this kind"}
	case in.Source != nil && *in.Source != "pocket_money" && *in.Source != "external":
		return ErrInvalidInput{"source must be pocket_money or external"}
	case planRule == "required" && in.ConditionPlanID == nil:
		return ErrInvalidInput{"condition_plan_id is required for this kind"}
	case planRule == "forbidden" && in.ConditionPlanID != nil:
		return ErrInvalidInput{"condition_plan_id is not allowed for this kind"}
	}
	return nil
}

func validateChallengeKids(ctx context.Context, tx *store.Store, in *Challenge, before *Challenge) error {
	if in.AppliesToAll {
		if len(in.KidIDs) != 0 {
			return ErrInvalidInput{"kid_ids must be empty when applies_to_all is true"}
		}
		in.KidIDs = []int64{}
		return nil
	}
	in.KidIDs = slices.Compact(slices.Sorted(slices.Values(in.KidIDs)))
	if len(in.KidIDs) == 0 {
		return ErrInvalidInput{"kid_ids must name at least one kid unless applies_to_all is true"}
	}
	for _, kidID := range in.KidIDs {
		alreadyListed := before != nil && slices.Contains(before.KidIDs, kidID)
		kid, err := tx.UserByID(ctx, kidID)
		if errors.Is(err, store.ErrNotFound) || (err == nil && (kid.Role != RoleKid || (!kid.Active && !alreadyListed))) {
			return ErrInvalidInput{"kid_ids must be active kids"}
		}
		if err != nil {
			return err
		}
	}
	return nil
}

// validateChallengePlans requires a plan on a challenge to belong to the challenge's only kid.
func validateChallengePlans(ctx context.Context, tx *store.Store, in Challenge, before *Challenge) error {
	for _, ref := range []struct {
		field  string
		planID *int64
	}{{"condition_plan_id", in.ConditionPlanID}, {"bonus_plan_id", in.BonusPlanID}} {
		if ref.planID == nil {
			continue
		}
		unchanged := before != nil && ((ref.field == "condition_plan_id" && equalPointer(ref.planID, before.ConditionPlanID)) ||
			(ref.field == "bonus_plan_id" && equalPointer(ref.planID, before.BonusPlanID)))
		if in.AppliesToAll || len(in.KidIDs) != 1 {
			return ErrInvalidInput{ref.field + " needs a challenge that applies to exactly one kid"}
		}
		plan, err := tx.PlanByID(ctx, *ref.planID)
		if errors.Is(err, store.ErrNotFound) || (err == nil && plan.KidID != in.KidIDs[0]) {
			return ErrInvalidInput{ref.field + " must be a plan of the challenge's kid"}
		}
		if err != nil {
			return err
		}
		if !unchanged && plan.Status != "active" {
			return ErrInvalidInput{ref.field + " must be an active plan"}
		}
		if ref.field == "condition_plan_id" && in.Kind == rewards.ChallengeGoalReached && (!plan.IsGoal || plan.GoalAmount == nil) {
			return ErrInvalidInput{"condition_plan_id must be a goal plan for a goal_reached challenge"}
		}
	}
	return nil
}

// ErrChallengeNotCompletable means a parent cannot mark this challenge complete for this kid.
var ErrChallengeNotCompletable = errors.New("this challenge cannot be marked complete for this kid")

// ErrAlreadyAwarded means the kid already has an award for the challenge.
var ErrAlreadyAwarded = errors.New("this kid has already been awarded for this challenge")

// MarkCompleted lets a parent mark a parent_decides challenge complete for a kid it applies to, any
// time from its start date (also after the end date). The award is created and its bonus paid at once.
// It honours the engine's gates: challenges switched off, an inactive challenge or an inactive kid refuse.
// Lock order is the bonus plan row (if any), then the kid, then the challenge and award rows.
func (c *Challenges) MarkCompleted(ctx context.Context, actor Principal, challengeID, kidID int64) (Award, error) {
	if err := c.requireKid(ctx, c.store, kidID); err != nil {
		return Award{}, err
	}
	preview, err := c.store.ChallengeByID(ctx, challengeID)
	if err != nil {
		return Award{}, err
	}
	var awardID int64
	err = c.store.InTx(ctx, func(tx *store.Store) error {
		if preview.BonusPlanID != nil {
			if _, err := tx.PlanForUpdate(ctx, *preview.BonusPlanID); err != nil && !errors.Is(err, store.ErrNotFound) {
				return err
			}
		}
		if err := store.LockKid(ctx, tx.DB(), kidID); err != nil {
			return err
		}
		challenge, err := tx.ChallengeForUpdate(ctx, challengeID)
		if err != nil {
			return err
		}
		if !equalPointer(challenge.BonusPlanID, preview.BonusPlanID) {
			return ErrChallengeNotCompletable // edited while we waited for the locks; the caller can retry
		}
		kid, err := store.UserByIDQ(ctx, tx.DB(), kidID)
		if err != nil {
			return err
		}
		effective, err := c.awards.settings.Effective(ctx, tx.DB(), kidID)
		if err != nil {
			return err
		}
		if !effective.Features.Challenges {
			return ErrFeatureDisabled
		}
		today := calendar.Today(c.clock, c.loc)
		switch {
		case !kid.Active, !challenge.Active, challenge.Kind != rewards.ChallengeParentDecides,
			!challenge.AppliesToAll && !slices.Contains(challenge.KidIDs, kidID), challenge.StartsOn.After(today):
			return ErrChallengeNotCompletable
		}
		award, created, err := c.awards.Create(ctx, tx.DB(), NewAward{
			KidID: kidID, SourceKind: "challenge", RuleID: challengeID, Title: challenge.Name,
			RecapMonth: calendar.MonthStart(today), EarnedOn: today, Bonus: challenge.Bonus, TargetPlanID: challenge.BonusPlanID,
			PlacementFrom: challenge.StartsOn, PlacementTo: challenge.EndsOn, CreatedBy: &actor.UserID,
		})
		if err != nil {
			return err
		}
		if !created {
			return ErrAlreadyAwarded
		}
		awardID = award.ID
		return audit.Record(ctx, tx.Tx(), actor.UserID, "challenge.complete", "challenge", challengeID,
			map[string]any{"kid_id": kidID, "award_id": award.ID, "bonus_agorot": challenge.Bonus})
	})
	if err != nil {
		return Award{}, err
	}
	if _, err := c.awards.PayDue(ctx, &kidID); err != nil {
		// The award is saved; a later run pays it. Do not fail the parent's action.
		log.Printf("challenges: pay due awards for kid %d: %v", kidID, err)
	}
	return store.AwardByID(ctx, c.store.DB(), awardID)
}

// requireKid is an invalid-input error unless kidID is a kid.
func (c *Challenges) requireKid(ctx context.Context, st *store.Store, kidID int64) error {
	kid, err := st.UserByID(ctx, kidID)
	if errors.Is(err, store.ErrNotFound) || (err == nil && kid.Role != RoleKid) {
		return ErrInvalidInput{"kid_id must be a kid"}
	}
	return err
}
