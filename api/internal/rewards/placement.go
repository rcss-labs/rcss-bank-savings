package rewards

import "github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"

// PlacementPlan picks the plan that receives a bonus: among active plans that
// have not matured, the one with the most net pocket money in [from, to]
// (must be above zero); ties go to the lowest id.
func PlacementPlan(plans []Plan, from, to, today calendar.Date) (int64, bool) {
	var bestID int64
	var bestAmount int64
	for _, plan := range plans {
		if plan.Status != statusActive || !today.Before(plan.MaturesOn) {
			continue
		}
		amount := int64(DepositsNet(plans, from, to, sourcePocketMoney, plan.ID))
		if amount > bestAmount || (amount == bestAmount && amount > 0 && plan.ID < bestID) {
			bestID, bestAmount = plan.ID, amount
		}
	}
	return bestID, bestAmount > 0
}
