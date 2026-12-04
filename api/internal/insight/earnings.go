package insight

import (
	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/interest"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
)

// MonthInterest is one credited month. Opening and Movements are the real inputs the service
// fills (ForMonth over them gives Credited). The "WithoutInterest" fields are the same month's
// opening balance and movements with every earlier interest entry left out.
type MonthInterest struct {
	Month                    calendar.Date
	Opening                  money.Agorot
	Movements                []interest.Movement
	MovementsWithoutInterest []interest.Movement
	OpeningWithoutInterest   money.Agorot
	Credited                 money.Agorot
}

// InterestOnInterest sums, per month, the part of the credited interest that came from earlier
// interest: Credited minus what the month would have earned without it, clamped to [0, Credited].
func InterestOnInterest(months []MonthInterest, t interest.Terms) money.Agorot {
	var total money.Agorot
	for _, month := range months {
		withoutInterest := interest.ForMonth(month.Month, month.OpeningWithoutInterest, month.MovementsWithoutInterest, t)
		total += min(max(month.Credited-withoutInterest, 0), max(month.Credited, 0))
	}
	return total
}
