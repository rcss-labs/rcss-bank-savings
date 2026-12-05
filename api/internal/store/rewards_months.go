package store

import (
	"context"
	"database/sql"
	"errors"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
)

// LastKidMonth returns the latest month the kid has a kid_months row for; false when there is none.
func LastKidMonth(ctx context.Context, q Querier, kidID int64) (calendar.Date, bool, error) {
	var month calendar.Date
	err := q.QueryRowContext(ctx, `SELECT month FROM kid_months WHERE kid_id = $1 ORDER BY month DESC LIMIT 1`, kidID).Scan(&month)
	if errors.Is(err, sql.ErrNoRows) {
		return calendar.Date{}, false, nil
	}
	return month, err == nil, err
}

// InsertKidMonth records a closed month with its net pocket money. It reports false when the
// month was already recorded (nothing is changed then).
func InsertKidMonth(ctx context.Context, q Querier, kidID int64, month calendar.Date, pocketMoney money.Agorot, closedAt time.Time) (bool, error) {
	res, err := q.ExecContext(ctx, `INSERT INTO kid_months (kid_id, month, pocket_money_agorot, closed_at)
		VALUES ($1, $2, $3, $4) ON CONFLICT (kid_id, month) DO NOTHING`, kidID, month, pocketMoney, closedAt)
	if err != nil {
		return false, err
	}
	n, err := res.RowsAffected()
	return n == 1, err
}

// KidPlans returns every plan of one kid (any status), oldest first.
func KidPlans(ctx context.Context, q Querier, kidID int64) ([]Plan, error) {
	rows, err := q.QueryContext(ctx, `SELECT `+planColumns+` FROM plans WHERE kid_id = $1 ORDER BY id`, kidID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Plan
	for rows.Next() {
		p, err := scanPlan(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

// UserByIDQ reads one user through q (the pool or a transaction).
func UserByIDQ(ctx context.Context, q Querier, id int64) (User, error) {
	return scanUser(q.QueryRowContext(ctx, `SELECT `+userColumns+` FROM users WHERE id = $1`, id))
}

// KidIDsWithPlans lists the kids that have at least one plan, in id order.
func KidIDsWithPlans(ctx context.Context, q Querier) ([]int64, error) {
	rows, err := q.QueryContext(ctx, `SELECT DISTINCT kid_id FROM plans ORDER BY kid_id`)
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
