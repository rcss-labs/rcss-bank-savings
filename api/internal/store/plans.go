package store

import (
	"context"
	"database/sql"
	"errors"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
)

// Plan is a row of plans: one kid's savings plan with its own frozen copy of
// the terms it was opened with.
type Plan struct {
	ID         int64         `json:"id"`
	KidID      int64         `json:"kid_id"`
	PlanTypeID int64         `json:"plan_type_id"`
	Name       string        `json:"name"`
	GoalName   *string       `json:"goal_name"`
	GoalAmount *money.Agorot `json:"goal_amount_agorot"`
	Emblem     *string       `json:"emblem"`
	Terms
	OpenedOn   calendar.Date `json:"opened_on"`
	BonusUntil calendar.Date `json:"bonus_until"`
	MaturesOn  calendar.Date `json:"matures_on"`
	Status     string        `json:"status"`
}

const planColumns = `id, kid_id, plan_type_id, name, goal_name, goal_amount_agorot, emblem, accepts_pocket_money,
	accepts_external, accepts_rollover, bonus_rate_bp, bonus_months, base_rate_bp, term_months,
	monthly_cap_agorot, total_cap_agorot, withdrawal_rule, penalty_months, tax_rate_bp, is_goal,
	opened_on, bonus_until, matures_on, status`

func scanPlan(row rowScanner) (Plan, error) {
	var p Plan
	var goalName, emblem sql.NullString
	var goalAmount, monthly, total sql.NullInt64
	err := row.Scan(&p.ID, &p.KidID, &p.PlanTypeID, &p.Name, &goalName, &goalAmount, &emblem, &p.AcceptsPocketMoney,
		&p.AcceptsExternal, &p.AcceptsRollover, &p.BonusRateBP, &p.BonusMonths, &p.BaseRateBP, &p.TermMonths,
		&monthly, &total, &p.WithdrawalRule, &p.PenaltyMonths, &p.TaxRateBP, &p.IsGoal,
		&p.OpenedOn, &p.BonusUntil, &p.MaturesOn, &p.Status)
	if errors.Is(err, sql.ErrNoRows) {
		return Plan{}, ErrNotFound
	}
	if err != nil {
		return Plan{}, err
	}
	if goalName.Valid {
		p.GoalName = &goalName.String
	}
	if emblem.Valid {
		p.Emblem = &emblem.String
	}
	if goalAmount.Valid {
		v := money.Agorot(goalAmount.Int64)
		p.GoalAmount = &v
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

func nullableString(s *string) sql.NullString {
	if s == nil {
		return sql.NullString{}
	}
	return sql.NullString{String: *s, Valid: true}
}

func (s *Store) InsertPlan(ctx context.Context, p Plan, createdBy int64) (int64, error) {
	var id int64
	err := s.db.QueryRowContext(ctx,
		`INSERT INTO plans (kid_id, plan_type_id, name, goal_name, goal_amount_agorot, emblem, accepts_pocket_money,
			accepts_external, accepts_rollover, bonus_rate_bp, bonus_months, base_rate_bp, term_months,
			monthly_cap_agorot, total_cap_agorot, withdrawal_rule, penalty_months, tax_rate_bp, is_goal,
			opened_on, bonus_until, matures_on, created_by)
		 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23) RETURNING id`,
		p.KidID, p.PlanTypeID, p.Name, nullableString(p.GoalName), nullableAgorot(p.GoalAmount), nullableString(p.Emblem),
		p.AcceptsPocketMoney, p.AcceptsExternal, p.AcceptsRollover, p.BonusRateBP, p.BonusMonths,
		p.BaseRateBP, p.TermMonths, nullableAgorot(p.MonthlyCapAgorot), nullableAgorot(p.TotalCapAgorot),
		p.WithdrawalRule, p.PenaltyMonths, p.TaxRateBP, p.IsGoal, p.OpenedOn, p.BonusUntil, p.MaturesOn,
		createdBy).Scan(&id)
	return id, err
}

func (s *Store) PlanByID(ctx context.Context, id int64) (Plan, error) {
	return scanPlan(s.db.QueryRowContext(ctx, `SELECT `+planColumns+` FROM plans WHERE id = $1`, id))
}

// PlanForUpdate locks the plan row for the rest of the transaction. It is FOR NO KEY UPDATE, not FOR UPDATE:
// a plan's key is never changed, and a plain FOR UPDATE would conflict with the FOR KEY SHARE that a foreign key
// (awards.target_plan_id, ledger entries) takes on the plan while the reward engine holds the kid lock. A plan
// lock taken while holding the kid lock would invert the lock order and deadlock (R-P33).
func (s *Store) PlanForUpdate(ctx context.Context, id int64) (Plan, error) {
	return scanPlan(s.db.QueryRowContext(ctx, `SELECT `+planColumns+` FROM plans WHERE id = $1 FOR NO KEY UPDATE`, id))
}

// ListPlans returns plans newest first, optionally only one kid's.
func (s *Store) ListPlans(ctx context.Context, kidID *int64) ([]Plan, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT `+planColumns+` FROM plans WHERE ($1::bigint IS NULL OR kid_id = $1) ORDER BY id DESC`,
		nullableInt64(kidID))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Plan{}
	for rows.Next() {
		p, err := scanPlan(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

func nullableInt64(v *int64) sql.NullInt64 {
	if v == nil {
		return sql.NullInt64{}
	}
	return sql.NullInt64{Int64: *v, Valid: true}
}

// UpdatePlanDetails changes only the fields a parent may edit after opening.
func (s *Store) UpdatePlanDetails(ctx context.Context, p Plan) error {
	_, err := s.db.ExecContext(ctx,
		`UPDATE plans SET name = $2, goal_name = $3, goal_amount_agorot = $4 WHERE id = $1`,
		p.ID, p.Name, nullableString(p.GoalName), nullableAgorot(p.GoalAmount))
	return err
}

// SetPlanEmblem changes the stamp and nothing else; nil means automatic.
func (s *Store) SetPlanEmblem(ctx context.Context, id int64, emblem *string) error {
	_, err := s.db.ExecContext(ctx, `UPDATE plans SET emblem = $2 WHERE id = $1`, id, nullableString(emblem))
	return err
}

// ActivePlanIDs lists the plans that still earn interest, oldest first.
// A deactivated kid's plans stay active until they mature.
func (s *Store) ActivePlanIDs(ctx context.Context) ([]int64, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT id FROM plans WHERE status = 'active' ORDER BY id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var ids []int64
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}

// SetPlanStatus moves a plan to a new status (active, matured or closed).
func (s *Store) SetPlanStatus(ctx context.Context, id int64, status string) error {
	_, err := s.db.ExecContext(ctx, `UPDATE plans SET status = $2 WHERE id = $1`, id, status)
	return err
}
