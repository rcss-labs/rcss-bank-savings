package store

import (
	"context"
	"database/sql"
	"errors"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
)

// Terms are the rules a plan is opened with; a plan keeps its own copy.
// Nil caps mean "no cap".
type Terms struct {
	AcceptsPocketMoney bool          `json:"accepts_pocket_money"`
	AcceptsExternal    bool          `json:"accepts_external"`
	AcceptsRollover    bool          `json:"accepts_rollover"`
	BonusRateBP        int           `json:"bonus_rate_bp"`
	BonusMonths        int           `json:"bonus_months"`
	BaseRateBP         int           `json:"base_rate_bp"`
	TermMonths         int           `json:"term_months"`
	MonthlyCapAgorot   *money.Agorot `json:"monthly_cap_agorot"`
	TotalCapAgorot     *money.Agorot `json:"total_cap_agorot"`
	WithdrawalRule     string        `json:"withdrawal_rule"`
	PenaltyMonths      int           `json:"penalty_months"`
	TaxRateBP          int           `json:"tax_rate_bp"`
	IsGoal             bool          `json:"is_goal"`
}

// PlanType is a row of plan_types: a named template of Terms.
type PlanType struct {
	ID          int64  `json:"id"`
	Name        string `json:"name"`
	Description string `json:"description"`
	Offered     bool   `json:"offered"`
	Terms
}

const planTypeColumns = `id, name, description, offered, accepts_pocket_money, accepts_external,
	accepts_rollover, bonus_rate_bp, bonus_months, base_rate_bp, term_months, monthly_cap_agorot,
	total_cap_agorot, withdrawal_rule, penalty_months, tax_rate_bp, is_goal`

func scanPlanType(row rowScanner) (PlanType, error) {
	var p PlanType
	var monthly, total sql.NullInt64
	err := row.Scan(&p.ID, &p.Name, &p.Description, &p.Offered, &p.AcceptsPocketMoney, &p.AcceptsExternal,
		&p.AcceptsRollover, &p.BonusRateBP, &p.BonusMonths, &p.BaseRateBP, &p.TermMonths, &monthly,
		&total, &p.WithdrawalRule, &p.PenaltyMonths, &p.TaxRateBP, &p.IsGoal)
	if errors.Is(err, sql.ErrNoRows) {
		return PlanType{}, ErrNotFound
	}
	if err != nil {
		return PlanType{}, err
	}
	if monthly.Valid {
		v := money.Agorot(monthly.Int64)
		p.MonthlyCapAgorot = &v
	}
	if total.Valid {
		v := money.Agorot(total.Int64)
		p.TotalCapAgorot = &v
	}
	return p, nil
}

func nullableAgorot(a *money.Agorot) sql.NullInt64 {
	if a == nil {
		return sql.NullInt64{}
	}
	return sql.NullInt64{Int64: int64(*a), Valid: true}
}

func (s *Store) ListPlanTypes(ctx context.Context) ([]PlanType, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT `+planTypeColumns+` FROM plan_types ORDER BY id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []PlanType{}
	for rows.Next() {
		p, err := scanPlanType(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

func (s *Store) PlanTypeByID(ctx context.Context, id int64) (PlanType, error) {
	return scanPlanType(s.db.QueryRowContext(ctx, `SELECT `+planTypeColumns+` FROM plan_types WHERE id = $1`, id))
}

// PlanTypeForUpdate locks the row for the rest of the transaction.
func (s *Store) PlanTypeForUpdate(ctx context.Context, id int64) (PlanType, error) {
	return scanPlanType(s.db.QueryRowContext(ctx, `SELECT `+planTypeColumns+` FROM plan_types WHERE id = $1 FOR UPDATE`, id))
}

func (s *Store) InsertPlanType(ctx context.Context, p PlanType) (int64, error) {
	var id int64
	err := s.db.QueryRowContext(ctx,
		`INSERT INTO plan_types (name, description, offered, accepts_pocket_money, accepts_external,
			accepts_rollover, bonus_rate_bp, bonus_months, base_rate_bp, term_months, monthly_cap_agorot,
			total_cap_agorot, withdrawal_rule, penalty_months, tax_rate_bp, is_goal)
		 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING id`,
		p.Name, p.Description, p.Offered, p.AcceptsPocketMoney, p.AcceptsExternal, p.AcceptsRollover,
		p.BonusRateBP, p.BonusMonths, p.BaseRateBP, p.TermMonths, nullableAgorot(p.MonthlyCapAgorot),
		nullableAgorot(p.TotalCapAgorot), p.WithdrawalRule, p.PenaltyMonths, p.TaxRateBP, p.IsGoal).Scan(&id)
	return id, err
}

func (s *Store) UpdatePlanType(ctx context.Context, p PlanType) error {
	_, err := s.db.ExecContext(ctx,
		`UPDATE plan_types SET name=$2, description=$3, offered=$4, accepts_pocket_money=$5,
			accepts_external=$6, accepts_rollover=$7, bonus_rate_bp=$8, bonus_months=$9, base_rate_bp=$10,
			term_months=$11, monthly_cap_agorot=$12, total_cap_agorot=$13, withdrawal_rule=$14,
			penalty_months=$15, tax_rate_bp=$16, is_goal=$17 WHERE id=$1`,
		p.ID, p.Name, p.Description, p.Offered, p.AcceptsPocketMoney, p.AcceptsExternal, p.AcceptsRollover,
		p.BonusRateBP, p.BonusMonths, p.BaseRateBP, p.TermMonths, nullableAgorot(p.MonthlyCapAgorot),
		nullableAgorot(p.TotalCapAgorot), p.WithdrawalRule, p.PenaltyMonths, p.TaxRateBP, p.IsGoal)
	return err
}
