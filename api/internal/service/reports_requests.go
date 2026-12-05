package service

import (
	"context"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
)

// hasntAsked is the parent overview's "hasn't asked yet this month" flag (ruling R8). It is true only for an
// active kid with requests on, from the reminder start day, who has a plan they could ask for and has not
// asked this month. Once the kid's minimum saving is met by this month's net pocket-money deposits there is
// nothing left to ask for. plans are the kid's plans with their effective status.
func (r *Reports) hasntAsked(ctx context.Context, kid store.User, plans []Plan, pocketMoneyDeposited money.Agorot, today calendar.Date) (bool, error) {
	if !kid.Active {
		return false, nil
	}
	if kid.MinSavingAgorot > 0 && pocketMoneyDeposited >= money.Agorot(kid.MinSavingAgorot) {
		return false, nil
	}
	rewards, err := r.settings.Effective(ctx, r.store.DB(), kid.ID)
	if err != nil {
		return false, err
	}
	if !rewards.Features.Requests || today.Day < rewards.ReminderStartDay || !hasAskablePlan(plans) {
		return false, nil
	}
	asked, err := store.KidAskedThisMonth(ctx, r.store.DB(), kid.ID, today)
	if err != nil {
		return false, err
	}
	return !asked, nil
}

// hasAskablePlan reports whether any plan is effectively active and accepts pocket money or external money.
func hasAskablePlan(plans []Plan) bool {
	for _, plan := range plans {
		if plan.Status == statusActive && (plan.AcceptsPocketMoney || plan.AcceptsExternal) {
			return true
		}
	}
	return false
}
