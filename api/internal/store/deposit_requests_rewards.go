package store

import (
	"context"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
)

// RequestFact is what the reward rules need to know about one deposit request.
// DepositedOn is the effective date of the linked deposit, nil when there is none.
// Reversed is true when a ledger entry reverses that deposit.
type RequestFact struct {
	CreatedOn   calendar.Date
	Status      string
	DepositedOn *calendar.Date
	Reversed    bool
}

// RequestFacts lists every request of the kid, oldest first. A request's creation day is the calendar
// day of created_at in the time zone tz, the same day the kid saw when sending it.
func RequestFacts(ctx context.Context, q Querier, kidID int64, tz string) ([]RequestFact, error) {
	rows, err := q.QueryContext(ctx, `SELECT (r.created_at AT TIME ZONE $2)::date, r.status, e.effective_date,
			EXISTS (SELECT 1 FROM ledger_entries x WHERE x.reverses_entry_id = r.ledger_entry_id)
		FROM deposit_requests r LEFT JOIN ledger_entries e ON e.id = r.ledger_entry_id
		WHERE r.kid_id = $1 ORDER BY r.id`, kidID, tz)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var facts []RequestFact
	for rows.Next() {
		var fact RequestFact
		if err := rows.Scan(&fact.CreatedOn, &fact.Status, &fact.DepositedOn, &fact.Reversed); err != nil {
			return nil, err
		}
		facts = append(facts, fact)
	}
	return facts, rows.Err()
}
