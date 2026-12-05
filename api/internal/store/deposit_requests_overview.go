package store

import (
	"context"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
)

// KidAskedThisMonth reports whether the kid has asked for money this month: a pending request on a plan
// that is still active today, or a request deposited with a ledger entry dated in today's month that has not
// been reversed (the kid's reminder is net of reversals, so the overview agrees with it).
// A plan is still active until its maturity date, as EffectiveStatus has it.
func KidAskedThisMonth(ctx context.Context, q Querier, kidID int64, today calendar.Date) (bool, error) {
	var asked bool
	err := q.QueryRowContext(ctx, `
		SELECT EXISTS (
			SELECT 1 FROM deposit_requests dr
			JOIN plans p ON p.id = dr.plan_id
			WHERE dr.kid_id = $1 AND dr.status = 'pending' AND p.status = 'active' AND $2 < p.matures_on
		) OR EXISTS (
			SELECT 1 FROM deposit_requests dr
			JOIN ledger_entries le ON le.id = dr.ledger_entry_id
			WHERE dr.kid_id = $1 AND dr.status = 'deposited' AND le.effective_date >= $3 AND le.effective_date < $4
				AND NOT EXISTS (SELECT 1 FROM ledger_entries r WHERE r.reverses_entry_id = le.id)
		)`, kidID, today, calendar.MonthStart(today), calendar.NextMonthStart(today)).Scan(&asked)
	return asked, err
}
