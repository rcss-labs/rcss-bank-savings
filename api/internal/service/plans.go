package service

import (
	"context"
	"database/sql"
	"errors"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/audit"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/clock"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
)

type Plan = store.Plan

// ErrPlanTypeNotOffered is returned when opening a plan from a type that is switched off.
var ErrPlanTypeNotOffered = errors.New("plan type is not offered")

// OpenPlanInput is what a parent supplies to open a plan. ApplyOverrides, when
// set, edits a copy of the plan type's terms for this plan only; nil keeps the
// type's terms as they are.
type OpenPlanInput struct {
	KidID          int64
	PlanTypeID     int64
	Name           string
	GoalName       *string
	GoalAmount     *money.Agorot
	Emblem         *string
	ApplyOverrides func(*Terms) error
}

// Plans opens and reads plans. Terms are copied at opening and never change.
type Plans struct {
	store *store.Store
	clock clock.Clock
	loc   *time.Location
}

func NewPlans(s *store.Store, clk clock.Clock, loc *time.Location) *Plans {
	return &Plans{store: s, clock: clk, loc: loc}
}

func validateGoal(isGoal bool, name *string, amount *money.Agorot) error {
	if !isGoal {
		if name != nil || amount != nil {
			return ErrInvalidInput{"goal_name and goal_amount_agorot are only allowed on goal plans"}
		}
		return nil
	}
	if amount == nil || *amount <= 0 || *amount > money.MaxAmount {
		return ErrInvalidInput{"goal_amount_agorot must be greater than 0 and at most the maximum amount for a goal plan"}
	}
	if name != nil && strings.TrimSpace(*name) == "" {
		return ErrInvalidInput{"goal_name must not be empty when given"}
	}
	return nil
}

// planEmblems are the built-in stamps a plan can carry; the migration constraint lists the same names.
var planEmblems = []string{
	"sprout", "bike", "coins", "tent", "target", "plane", "car", "scooter", "ball", "gamepad",
	"phone", "laptop", "headphones", "camera", "guitar", "book", "palette", "paw", "gift", "rocket",
}

// validateEmblem accepts nil (automatic) or one of planEmblems.
func validateEmblem(emblem *string) error {
	if emblem == nil {
		return nil
	}
	if !slices.Contains(planEmblems, *emblem) {
		return ErrInvalidInput{"emblem must be one of the built-in stamps or null"}
	}
	return nil
}

func validPlanName(name string) (string, error) {
	name = strings.TrimSpace(name)
	if name == "" || utf8.RuneCountInString(name) > maxNameLength {
		return "", ErrInvalidInput{"name must be 1 to 100 characters"}
	}
	return name, nil
}

func trimmedGoalName(name *string) *string {
	if name == nil {
		return nil
	}
	t := strings.TrimSpace(*name)
	return &t
}

// Open creates a plan for a kid, freezing the terms and the three dates.
func (p *Plans) Open(ctx context.Context, actor Principal, in OpenPlanInput) (Plan, error) {
	name, err := validPlanName(in.Name)
	if err != nil {
		return Plan{}, err
	}
	if err := validateEmblem(in.Emblem); err != nil {
		return Plan{}, err
	}
	var id int64
	err = p.store.InTx(ctx, func(tx *store.Store) error {
		kid, err := tx.UserByID(ctx, in.KidID)
		if errors.Is(err, store.ErrNotFound) || (err == nil && (kid.Role != RoleKid || !kid.Active)) {
			return ErrInvalidInput{"kid_id must be an active kid"}
		}
		if err != nil {
			return err
		}
		planType, err := tx.PlanTypeByID(ctx, in.PlanTypeID)
		if err != nil {
			return err
		}
		if !planType.Offered {
			return ErrPlanTypeNotOffered
		}
		terms := planType.Terms
		if in.ApplyOverrides != nil {
			if err := in.ApplyOverrides(&terms); err != nil {
				return err
			}
			if err := ValidateTerms(terms); err != nil {
				return err
			}
		}
		if err := validateGoal(terms.IsGoal, in.GoalName, in.GoalAmount); err != nil {
			return err
		}
		openedOn := calendar.Today(p.clock, p.loc)
		plan := Plan{
			KidID: in.KidID, PlanTypeID: in.PlanTypeID, Name: name,
			GoalName: trimmedGoalName(in.GoalName), GoalAmount: in.GoalAmount, Emblem: in.Emblem, Terms: terms,
			OpenedOn:   openedOn,
			BonusUntil: calendar.AddMonthsClamped(openedOn, terms.BonusMonths),
			MaturesOn:  calendar.AddMonthsClamped(openedOn, terms.TermMonths),
		}
		if id, err = tx.InsertPlan(ctx, plan, actor.UserID); err != nil {
			return err
		}
		plan.ID = id
		return audit.Record(ctx, tx.Tx(), actor.UserID, "plan.open", "plan", id, plan)
	})
	if err != nil {
		return Plan{}, err
	}
	return p.store.PlanByID(ctx, id)
}

// Get returns a plan; a kid who does not own it gets ErrNotFound.
func (p *Plans) Get(ctx context.Context, actor Principal, id int64) (Plan, error) {
	plan, err := p.store.PlanByID(ctx, id)
	if err != nil {
		return Plan{}, err
	}
	if actor.Role == RoleKid && plan.KidID != actor.UserID {
		return Plan{}, ErrNotFound
	}
	plan.Status = EffectiveStatus(plan, calendar.Today(p.clock, p.loc))
	return plan, nil
}

// List returns a parent's view (all plans, or one kid's) or a kid's own plans;
// kidID is ignored for kids.
func (p *Plans) List(ctx context.Context, actor Principal, kidID *int64) ([]Plan, error) {
	if actor.Role == RoleKid {
		kidID = &actor.UserID
	}
	plans, err := p.store.ListPlans(ctx, kidID)
	if err != nil {
		return nil, err
	}
	today := calendar.Today(p.clock, p.loc)
	for i := range plans {
		plans[i].Status = EffectiveStatus(plans[i], today)
	}
	return plans, nil
}

// LockForUpdate locks the plan row inside tx; every money operation starts here
// so concurrent operations on one plan are serialised.
func (p *Plans) LockForUpdate(ctx context.Context, tx *sql.Tx, id int64) (Plan, error) {
	return store.NewTx(tx).PlanForUpdate(ctx, id)
}

// PlanPatch holds the editable fields; nil means "leave unchanged".
type PlanPatch struct {
	Name       *string
	GoalName   *string
	GoalAmount *money.Agorot
}

// UpdateDetails edits name and goal fields only; terms never change.
func (p *Plans) UpdateDetails(ctx context.Context, actor Principal, id int64, patch PlanPatch) (Plan, error) {
	err := p.store.InTx(ctx, func(tx *store.Store) error {
		current, err := tx.PlanForUpdate(ctx, id)
		if err != nil {
			return err
		}
		merged := current
		if patch.Name != nil {
			if merged.Name, err = validPlanName(*patch.Name); err != nil {
				return err
			}
		}
		if patch.GoalName != nil {
			merged.GoalName = trimmedGoalName(patch.GoalName)
		}
		if patch.GoalAmount != nil {
			merged.GoalAmount = patch.GoalAmount
		}
		if err := validateGoal(merged.IsGoal, merged.GoalName, merged.GoalAmount); err != nil {
			return err
		}
		if err := tx.UpdatePlanDetails(ctx, merged); err != nil {
			return err
		}
		return audit.Record(ctx, tx.Tx(), actor.UserID, "plan.update", "plan", id, map[string]any{
			"before": map[string]any{"name": current.Name, "goal_name": current.GoalName, "goal_amount_agorot": current.GoalAmount},
			"after":  map[string]any{"name": merged.Name, "goal_name": merged.GoalName, "goal_amount_agorot": merged.GoalAmount},
		})
	})
	if err != nil {
		return Plan{}, err
	}
	plan, err := p.store.PlanByID(ctx, id)
	if err != nil {
		return Plan{}, err
	}
	plan.Status = EffectiveStatus(plan, calendar.Today(p.clock, p.loc))
	return plan, nil
}

// SetEmblem changes a plan's stamp. A parent may change any plan; a kid only their own plan that is not closed.
func (p *Plans) SetEmblem(ctx context.Context, actor Principal, id int64, emblem *string) (Plan, error) {
	if err := validateEmblem(emblem); err != nil {
		return Plan{}, err
	}
	err := p.store.InTx(ctx, func(tx *store.Store) error {
		current, err := tx.PlanForUpdate(ctx, id)
		if err != nil {
			return err
		}
		// Ownership before status, so another kid's closed plan looks missing too.
		if actor.Role == RoleKid && current.KidID != actor.UserID {
			return ErrNotFound
		}
		if actor.Role == RoleKid && !isOpen(current) {
			return ErrPlanNotActive
		}
		if err := tx.SetPlanEmblem(ctx, id, emblem); err != nil {
			return err
		}
		return audit.Record(ctx, tx.Tx(), actor.UserID, "plan.emblem", "plan", id, map[string]any{
			"before": map[string]any{"emblem": current.Emblem},
			"after":  map[string]any{"emblem": emblem},
		})
	})
	if err != nil {
		return Plan{}, err
	}
	plan, err := p.store.PlanByID(ctx, id)
	if err != nil {
		return Plan{}, err
	}
	plan.Status = EffectiveStatus(plan, calendar.Today(p.clock, p.loc))
	return plan, nil
}

// EffectiveStatus is "matured" for an active plan whose maturity date has come, else the stored status.
func EffectiveStatus(plan Plan, today calendar.Date) string {
	if plan.Status == statusActive && !today.Before(plan.MaturesOn) {
		return statusMatured
	}
	return plan.Status
}
