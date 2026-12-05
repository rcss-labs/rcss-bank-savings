package store

import (
	"context"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
)

// PendingRequestTotals sums the kid's pending pocket-money requests and reports whether any pending
// request exists, counting only requests on plans still active on today (stored active and not
// matured), so the answer does not depend on the expiry sweep having run.
func PendingRequestTotals(ctx context.Context, q Querier, kidID int64, today calendar.Date) (pocket money.Agorot, any bool, err error) {
	err = q.QueryRowContext(ctx, `SELECT COALESCE(SUM(r.amount_agorot) FILTER (WHERE r.source = 'pocket_money'), 0), COUNT(*) > 0
		FROM deposit_requests r JOIN plans p ON p.id = r.plan_id
		WHERE r.kid_id = $1 AND r.status = 'pending' AND p.status = 'active' AND p.matures_on > $2`,
		kidID, today).Scan(&pocket, &any)
	return pocket, any, err
}
