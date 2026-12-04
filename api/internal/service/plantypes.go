package service

import (
	"context"
	"strings"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/audit"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
)

type (
	Terms    = store.Terms
	PlanType = store.PlanType
)

const (
	maxRateBP            = 100000
	maxTaxRateBP         = 10000
	maxTermMonths        = 240
	maxNameLength        = 100
	maxDescriptionLength = 1000
)

// ValidateTerms checks the rules a plan type's terms must satisfy. The message
// names the offending field.
func ValidateTerms(t Terms) error {
	switch {
	case t.BaseRateBP < 0 || t.BaseRateBP > maxRateBP:
		return ErrInvalidInput{"base_rate_bp must be between 0 and 100000"}
	case t.BonusRateBP < 0 || t.BonusRateBP > maxRateBP:
		return ErrInvalidInput{"bonus_rate_bp must be between 0 and 100000"}
	case t.TaxRateBP < 0 || t.TaxRateBP > maxTaxRateBP:
		return ErrInvalidInput{"tax_rate_bp must be between 0 and 10000"}
	case t.TermMonths < 1 || t.TermMonths > maxTermMonths:
		return ErrInvalidInput{"term_months must be between 1 and 240"}
	case t.BonusMonths < 0 || t.BonusMonths > t.TermMonths:
		return ErrInvalidInput{"bonus_months must be between 0 and term_months"}
	case !t.AcceptsPocketMoney && !t.AcceptsExternal && !t.AcceptsRollover:
		return ErrInvalidInput{"at least one of accepts_pocket_money, accepts_external, accepts_rollover must be true"}
	}
	for _, c := range []struct {
		field string
		value *money.Agorot
	}{{"monthly_cap_agorot", t.MonthlyCapAgorot}, {"total_cap_agorot", t.TotalCapAgorot}} {
		if c.value != nil && (*c.value <= 0 || *c.value > money.MaxAmount) {
			return ErrInvalidInput{c.field + " must be greater than 0 and at most the maximum amount"}
		}
	}
	if t.MonthlyCapAgorot != nil && t.TotalCapAgorot != nil && *t.MonthlyCapAgorot > *t.TotalCapAgorot {
		return ErrInvalidInput{"monthly_cap_agorot cannot exceed total_cap_agorot"}
	}
	switch t.WithdrawalRule {
	case "penalty":
		if t.PenaltyMonths < 1 || t.PenaltyMonths > t.TermMonths {
			return ErrInvalidInput{"penalty_months must be between 1 and term_months when withdrawal_rule is penalty"}
		}
	case "locked", "free":
		if t.PenaltyMonths != 0 {
			return ErrInvalidInput{"penalty_months must be 0 unless withdrawal_rule is penalty"}
		}
	default:
		return ErrInvalidInput{"withdrawal_rule must be locked, penalty or free"}
	}
	return nil
}

func validatePlanType(p *PlanType) error {
	p.Name = strings.TrimSpace(p.Name)
	if p.Name == "" || len([]rune(p.Name)) > maxNameLength {
		return ErrInvalidInput{"name must be 1 to 100 characters"}
	}
	if len([]rune(p.Description)) > maxDescriptionLength {
		return ErrInvalidInput{"description must be at most 1000 characters"}
	}
	return ValidateTerms(p.Terms)
}

// clonePlanType copies the cap pointers so edits to the copy never show in the original.
func clonePlanType(p PlanType) PlanType {
	if p.MonthlyCapAgorot != nil {
		v := *p.MonthlyCapAgorot
		p.MonthlyCapAgorot = &v
	}
	if p.TotalCapAgorot != nil {
		v := *p.TotalCapAgorot
		p.TotalCapAgorot = &v
	}
	return p
}

// PlanTypes manages plan type templates. Plans copy the terms when opened, so
// editing a type never changes an existing plan.
type PlanTypes struct{ store *store.Store }

func NewPlanTypes(s *store.Store) *PlanTypes { return &PlanTypes{store: s} }

func (p *PlanTypes) List(ctx context.Context) ([]PlanType, error) { return p.store.ListPlanTypes(ctx) }

func (p *PlanTypes) Get(ctx context.Context, id int64) (PlanType, error) {
	return p.store.PlanTypeByID(ctx, id)
}

// Create validates and stores a new type; the caller sets Offered (default true).
func (p *PlanTypes) Create(ctx context.Context, actorID int64, in PlanType) (PlanType, error) {
	if err := validatePlanType(&in); err != nil {
		return PlanType{}, err
	}
	var id int64
	err := p.store.InTx(ctx, func(tx *store.Store) error {
		var err error
		if id, err = tx.InsertPlanType(ctx, in); err != nil {
			return err
		}
		in.ID = id
		return audit.Record(ctx, tx.Tx(), actorID, "plan_type.create", "plan_type", id, in)
	})
	if err != nil {
		return PlanType{}, err
	}
	return p.store.PlanTypeByID(ctx, id)
}

// Update replaces the type with the merged, re-validated result of a patch.
// apply receives the current row (locked) and edits it in place.
func (p *PlanTypes) Update(ctx context.Context, actorID, id int64, apply func(*PlanType) error) (PlanType, error) {
	err := p.store.InTx(ctx, func(tx *store.Store) error {
		current, err := tx.PlanTypeForUpdate(ctx, id)
		if err != nil {
			return err
		}
		merged := clonePlanType(current)
		if err := apply(&merged); err != nil {
			return err
		}
		merged.ID = id
		if err := validatePlanType(&merged); err != nil {
			return err
		}
		if err := tx.UpdatePlanType(ctx, merged); err != nil {
			return err
		}
		return audit.Record(ctx, tx.Tx(), actorID, "plan_type.update", "plan_type", id,
			map[string]any{"before": current, "after": merged})
	})
	if err != nil {
		return PlanType{}, err
	}
	return p.store.PlanTypeByID(ctx, id)
}
