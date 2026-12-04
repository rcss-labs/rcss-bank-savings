package store

import (
	"context"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
)

// RecapRow is a stored monthly recap: the snapshot as JSON and whether the kid has seen it.
type RecapRow struct {
	Month calendar.Date
	Seen  bool
	Data  []byte
}

// InsertRecap stores a month's recap. It reports false, changing nothing, when one already exists.
func InsertRecap(ctx context.Context, q Querier, kidID int64, month calendar.Date, data []byte, createdAt time.Time) (bool, error) {
	res, err := q.ExecContext(ctx, `INSERT INTO monthly_recaps (kid_id, month, data, created_at)
		VALUES ($1, $2, $3, $4) ON CONFLICT (kid_id, month) DO NOTHING`, kidID, month, data, createdAt)
	if err != nil {
		return false, err
	}
	n, err := res.RowsAffected()
	return n == 1, err
}

// ListRecaps returns the kid's recaps, newest month first.
func ListRecaps(ctx context.Context, q Querier, kidID int64) ([]RecapRow, error) {
	rows, err := q.QueryContext(ctx,
		`SELECT month, seen_at IS NOT NULL, data FROM monthly_recaps WHERE kid_id = $1 ORDER BY month DESC`, kidID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []RecapRow
	for rows.Next() {
		var r RecapRow
		if err := rows.Scan(&r.Month, &r.Seen, &r.Data); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

// MarkRecapSeen sets seen_at once; a repeat changes nothing. It reports false when the kid has no recap for the month.
func MarkRecapSeen(ctx context.Context, q Querier, kidID int64, month calendar.Date, at time.Time) (bool, error) {
	res, err := q.ExecContext(ctx, `UPDATE monthly_recaps SET seen_at = coalesce(seen_at, $3) WHERE kid_id = $1 AND month = $2`,
		kidID, month, at)
	if err != nil {
		return false, err
	}
	n, err := res.RowsAffected()
	return n == 1, err
}

// InterestForMonth sums the kid's live interest entries whose interest_month is the month.
func InterestForMonth(ctx context.Context, q Querier, kidID int64, month calendar.Date) (money.Agorot, error) {
	var total int64
	err := q.QueryRowContext(ctx, `SELECT coalesce(sum(e.amount_agorot), 0) FROM ledger_entries e
		JOIN plans p ON p.id = e.plan_id
		WHERE p.kid_id = $1 AND e.kind = 'interest' AND e.interest_month = $2
		  AND NOT EXISTS (SELECT 1 FROM ledger_entries r WHERE r.reverses_entry_id = e.id)`, kidID, month).Scan(&total)
	return money.Agorot(total), err
}

// RecapAward is an award shown in a recap: the challenge or achievement it came from, as titled when earned.
type RecapAward struct {
	ID    int64
	Name  string
	Icon  string
	Bonus money.Agorot
}

// RecapAwards lists the kid's challenge or achievement awards whose recap_month is the month, oldest first.
// sourceKind is "challenge" or "achievement"; challenges have no icon.
func RecapAwards(ctx context.Context, q Querier, kidID int64, month calendar.Date, sourceKind string) ([]RecapAward, error) {
	rows, err := q.QueryContext(ctx, `SELECT coalesce(a.challenge_id, a.achievement_id), a.title, coalesce(ach.icon, ''), a.bonus_agorot
		FROM awards a LEFT JOIN achievements ach ON ach.id = a.achievement_id
		WHERE a.kid_id = $1 AND a.recap_month = $2 AND a.source_kind = $3 ORDER BY a.id`, kidID, month, sourceKind)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []RecapAward
	for rows.Next() {
		var item RecapAward
		if err := rows.Scan(&item.ID, &item.Name, &item.Icon, &item.Bonus); err != nil {
			return nil, err
		}
		out = append(out, item)
	}
	return out, rows.Err()
}
