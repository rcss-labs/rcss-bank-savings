package service

import (
	"context"
	"fmt"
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

type StreakRule = store.StreakRule

type StreakRuleInput struct {
	Name         string       `json:"name"`
	AppliesToAll bool         `json:"applies_to_all"`
	KidIDs       []int64      `json:"kid_ids"`
	AmountAgorot money.Agorot `json:"amount_agorot"`
	Months       int          `json:"months"`
	BonusAgorot  money.Agorot `json:"bonus_agorot"`
	Repeats      bool         `json:"repeats"`
	Active       bool         `json:"active"`
}

type StreakRulePatch struct {
	Name         *string       `json:"name"`
	AppliesToAll *bool         `json:"applies_to_all"`
	KidIDs       *[]int64      `json:"kid_ids"`
	AmountAgorot *money.Agorot `json:"amount_agorot"`
	Months       *int          `json:"months"`
	BonusAgorot  *money.Agorot `json:"bonus_agorot"`
	Repeats      *bool         `json:"repeats"`
	Active       *bool         `json:"active"`
}

// StreakRules manages the parent-editable streak rules and their progress.
type StreakRules struct {
	store    *store.Store
	clock    clock.Clock
	loc      *time.Location
	settings *RewardSettings
}

func NewStreakRules(s *store.Store, clk clock.Clock, loc *time.Location, settings *RewardSettings) *StreakRules {
	return &StreakRules{store: s, clock: clk, loc: loc, settings: settings}
}

const maxStreakMonths = 36

// List returns the rules that are not deleted.
func (r *StreakRules) List(ctx context.Context) ([]StreakRule, error) {
	return store.ListStreakRules(ctx, r.store.DB())
}

// Create validates and stores a rule that counts from the first of this month.
func (r *StreakRules) Create(ctx context.Context, actorID int64, in StreakRuleInput) (StreakRule, error) {
	rule := StreakRule{
		Name: in.Name, AppliesToAll: in.AppliesToAll, KidIDs: in.KidIDs, Amount: in.AmountAgorot, Months: in.Months,
		Bonus: in.BonusAgorot, Repeats: in.Repeats, Active: in.Active,
		CountsFrom: calendar.MonthStart(calendar.Today(r.clock, r.loc)),
	}
	var id int64
	err := r.store.InTx(ctx, func(tx *store.Store) error {
		if err := validateStreakRule(&rule); err != nil {
			return err
		}
		if err := checkStreakAmount(ctx, tx.DB(), rule, rule.KidIDs); err != nil {
			return err
		}
		var err error
		if id, err = store.InsertStreakRule(ctx, tx.DB(), rule, actorID); err != nil {
			return err
		}
		rule.ID = id
		return audit.Record(ctx, tx.Tx(), actorID, "streak_rule.create", "streak_rule", id, rule)
	})
	if err != nil {
		return StreakRule{}, err
	}
	return store.StreakRuleByID(ctx, r.store.DB(), id)
}

// Update applies a patch to a rule. Changing the amount or the length restarts every kid's run from
// this month; switching the rule off resets the runs, and switching it on counts from this month.
func (r *StreakRules) Update(ctx context.Context, actorID, id int64, patch StreakRulePatch) (StreakRule, error) {
	thisMonth := calendar.MonthStart(calendar.Today(r.clock, r.loc))
	err := r.store.InTx(ctx, func(tx *store.Store) error {
		q := tx.DB()
		current, err := store.StreakRuleForUpdate(ctx, q, id)
		if err != nil {
			return err
		}
		merged := current
		merged.KidIDs = slices.Clone(current.KidIDs)
		applyStreakPatch(&merged, patch)
		if err := validateStreakRule(&merged); err != nil {
			return err
		}
		kidsChanged := merged.AppliesToAll != current.AppliesToAll || !slices.Equal(merged.KidIDs, current.KidIDs)
		amountChanged := merged.Amount != current.Amount
		restart := amountChanged || merged.Months != current.Months
		if amountChanged || kidsChanged {
			added := slices.DeleteFunc(slices.Clone(merged.KidIDs), func(kid int64) bool { return slices.Contains(current.KidIDs, kid) })
			if err := checkStreakAmount(ctx, q, merged, added); err != nil {
				return err
			}
		}
		if restart || (current.Active && !merged.Active) {
			if err := store.ResetStreakProgress(ctx, q, id, nil); err != nil {
				return err
			}
		}
		if restart || (!current.Active && merged.Active) {
			merged.CountsFrom = thisMonth
		}
		if err := store.UpdateStreakRule(ctx, q, merged); err != nil {
			return err
		}
		if kidsChanged {
			if err := store.ReplaceStreakRuleKids(ctx, q, id, merged.KidIDs); err != nil {
				return err
			}
		}
		return audit.Record(ctx, tx.Tx(), actorID, "streak_rule.update", "streak_rule", id,
			map[string]any{"before": current, "after": merged})
	})
	if err != nil {
		return StreakRule{}, err
	}
	return store.StreakRuleByID(ctx, r.store.DB(), id)
}

// Delete hides a rule (soft delete); the awards it produced keep their title.
func (r *StreakRules) Delete(ctx context.Context, actorID, id int64) error {
	return r.store.InTx(ctx, func(tx *store.Store) error {
		current, err := store.StreakRuleForUpdate(ctx, tx.DB(), id)
		if err != nil {
			return err
		}
		if err := store.SoftDeleteStreakRule(ctx, tx.DB(), id); err != nil {
			return err
		}
		return audit.Record(ctx, tx.Tx(), actorID, "streak_rule.delete", "streak_rule", id, current)
	})
}

func applyStreakPatch(rule *StreakRule, p StreakRulePatch) {
	if p.Name != nil {
		rule.Name = *p.Name
	}
	if p.AmountAgorot != nil {
		rule.Amount = *p.AmountAgorot
	}
	if p.Months != nil {
		rule.Months = *p.Months
	}
	if p.BonusAgorot != nil {
		rule.Bonus = *p.BonusAgorot
	}
	if p.Repeats != nil {
		rule.Repeats = *p.Repeats
	}
	if p.Active != nil {
		rule.Active = *p.Active
	}
	if p.AppliesToAll != nil {
		rule.AppliesToAll = *p.AppliesToAll
		if rule.AppliesToAll {
			rule.KidIDs = nil // switching to all kids drops the list unless the patch sends one
		}
	}
	if p.KidIDs != nil {
		rule.KidIDs = *p.KidIDs
	}
}

// validateStreakRule checks every bound and normalises the name and the kid list (sorted, no duplicates).
func validateStreakRule(rule *StreakRule) error {
	rule.Name = strings.TrimSpace(rule.Name)
	switch {
	case rule.Name == "" || utf8.RuneCountInString(rule.Name) > maxNameLength:
		return ErrInvalidInput{"name must be 1 to 100 characters"}
	case rule.Amount < 1 || rule.Amount > money.MaxAmount:
		return ErrInvalidInput{"amount_agorot must be greater than 0 and at most the maximum amount"}
	case rule.Months < 1 || rule.Months > maxStreakMonths:
		return ErrInvalidInput{"months must be between 1 and 36"}
	case rule.Bonus < 0 || rule.Bonus > money.MaxAmount:
		return ErrInvalidInput{"bonus_agorot must be between 0 and the maximum amount"}
	}
	slices.Sort(rule.KidIDs)
	rule.KidIDs = slices.Compact(rule.KidIDs)
	switch {
	case rule.AppliesToAll && len(rule.KidIDs) > 0:
		return ErrInvalidInput{"applies_to_all and kid_ids cannot both be set"}
	case !rule.AppliesToAll && len(rule.KidIDs) == 0:
		return ErrInvalidInput{"set applies_to_all or name at least one kid in kid_ids"}
	}
	if rule.KidIDs == nil {
		rule.KidIDs = []int64{}
	}
	return nil
}

// checkStreakAmount requires the amount to exceed the minimum monthly saving of every kid the rule
// applies to (all active kids when it applies to all). Only the kids in added must be active kids;
// a kid deactivated since the rule was made stays on it and no longer counts.
func checkStreakAmount(ctx context.Context, q store.Querier, rule StreakRule, added []int64) error {
	var kids []store.StreakKid
	var err error
	if rule.AppliesToAll {
		kids, err = store.AllActiveKids(ctx, q)
	} else {
		kids, err = store.StreakKidsByID(ctx, q, rule.KidIDs)
		if err == nil {
			for _, id := range added {
				if !slices.ContainsFunc(kids, func(k store.StreakKid) bool { return k.ID == id }) {
					return ErrInvalidInput{"kid_ids must name active kids"}
				}
			}
		}
	}
	if err != nil {
		return err
	}
	var tooHigh []string
	for _, kid := range kids {
		if kid.MinSavingAgorot >= rule.Amount {
			tooHigh = append(tooHigh, fmt.Sprintf("%s (%d agorot)", kid.DisplayName, kid.MinSavingAgorot))
		}
	}
	if len(tooHigh) > 0 {
		return ErrStreakAmountTooLow{fmt.Sprintf("amount_agorot must be higher than the monthly minimum saving of %s", strings.Join(tooHigh, ", "))}
	}
	return nil
}

// ErrStreakAmountTooLow means a rule's amount does not exceed a kid's minimum monthly saving.
type ErrStreakAmountTooLow struct{ Message string }

func (e ErrStreakAmountTooLow) Error() string { return e.Message }
