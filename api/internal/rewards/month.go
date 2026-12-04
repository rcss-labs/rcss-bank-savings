package rewards

import (
	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
)

const (
	kindDeposit  = "deposit"
	kindReversal = "reversal"

	sourcePocketMoney = "pocket_money"
	sourceExternal    = "external"
)

func sourceCounts(filter, source string) bool {
	if filter == "" {
		return source == sourcePocketMoney || source == sourceExternal
	}
	return source == filter
}

func inRange(d, from, to calendar.Date) bool {
	return !d.Before(from) && !d.After(to)
}

func abs(a money.Agorot) money.Agorot {
	if a < 0 {
		return -a
	}
	return a
}

// DepositsNet returns deposits dated in [from, to] minus reversals dated in
// [from, to] that cancel a deposit (a reversal lowers the month it is dated
// in, not the month of the original). source "" means pocket_money and
// external; rollover never counts. planID 0 means all plans. Never below 0.
func DepositsNet(plans []Plan, from, to calendar.Date, source string, planID int64) money.Agorot {
	var total money.Agorot
	for _, plan := range plans {
		if planID != 0 && plan.ID != planID {
			continue
		}
		for _, entry := range plan.Entries {
			if !inRange(entry.Date, from, to) {
				continue
			}
			switch {
			case entry.Kind == kindDeposit && sourceCounts(source, entry.Source):
				total += abs(entry.Amount)
			case entry.Kind == kindReversal && entry.ReversedKind == kindDeposit && sourceCounts(source, entry.ReversedSource):
				total -= abs(entry.Amount)
			}
		}
	}
	if total < 0 {
		return 0
	}
	return total
}

// PocketMoneyInMonth is the net pocket money deposited in the calendar month of the given date.
func PocketMoneyInMonth(plans []Plan, month calendar.Date) money.Agorot {
	start := calendar.MonthStart(month)
	end := calendar.NextMonthStart(month).AddDays(-1)
	return DepositsNet(plans, start, end, sourcePocketMoney, 0)
}
