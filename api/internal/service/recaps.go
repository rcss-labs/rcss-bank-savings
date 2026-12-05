package service

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/clock"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
)

// ErrRecapForbidden means a parent tried to mark a recap seen; only the kid does that.
var ErrRecapForbidden = errors.New("only the kid can mark a recap as seen")

// RecapItem is a challenge or achievement earned in the month.
type RecapItem struct {
	ID    int64        `json:"id"`
	Name  string       `json:"name"`
	Icon  string       `json:"icon"`
	Bonus money.Agorot `json:"bonus_agorot"`
}

// RecapGoal is an open goal plan with its balance on the month's last day.
type RecapGoal struct {
	PlanID     int64        `json:"plan_id"`
	Name       string       `json:"name"`
	GoalAmount money.Agorot `json:"goal_amount_agorot"`
	Balance    money.Agorot `json:"balance_agorot"`
	Remaining  money.Agorot `json:"remaining_agorot"`
	Reached    bool         `json:"reached"`
}

// RecapData is the snapshot stored for one month.
type RecapData struct {
	PocketMoneyDeposited money.Agorot  `json:"pocket_money_deposited_agorot"`
	OtherDeposited       money.Agorot  `json:"other_deposited_agorot"`
	InterestEarned       money.Agorot  `json:"interest_earned_agorot"`
	BonusesPaid          money.Agorot  `json:"bonuses_paid_agorot"`
	Streaks              []RecapStreak `json:"streaks"`
	ChallengesCompleted  []RecapItem   `json:"challenges_completed"`
	AchievementsEarned   []RecapItem   `json:"achievements_earned"`
	Goals                []RecapGoal   `json:"goals"`
	// RequestsMade counts the requests created in the month, whatever became of them;
	// RequestsDeposited those among them whose deposit is live. Both are 0 with requests off.
	RequestsMade      int `json:"requests_made"`
	RequestsDeposited int `json:"requests_deposited"`
}

// Recap is one month's recap as a kid or parent reads it.
type Recap struct {
	Month calendar.Date `json:"month"`
	Seen  bool          `json:"seen"`
	Data  RecapData     `json:"data"`
}

// Recaps serves the monthly recaps; the reward engine writes them when a month closes.
type Recaps struct {
	store *store.Store
	clock clock.Clock
	loc   *time.Location
}

func NewRecaps(s *store.Store, clk clock.Clock, loc *time.Location) *Recaps {
	return &Recaps{store: s, clock: clk, loc: loc}
}

// List returns the kid's recaps, newest first. A parent may read any kid's; a kid only their own
// (another kid's id is ErrNotFound). Reading never marks a recap as seen.
func (r *Recaps) List(ctx context.Context, actor Principal, kidID int64) ([]Recap, error) {
	if actor.Role == RoleKid && actor.UserID != kidID {
		return nil, ErrNotFound
	}
	kid, err := store.UserByIDQ(ctx, r.store.DB(), kidID)
	if err != nil {
		return nil, err
	}
	if kid.Role != RoleKid {
		return nil, ErrNotFound
	}
	rows, err := store.ListRecaps(ctx, r.store.DB(), kidID)
	if err != nil {
		return nil, err
	}
	out := make([]Recap, 0, len(rows))
	for _, row := range rows {
		recap := Recap{Month: row.Month, Seen: row.Seen}
		if err := json.Unmarshal(row.Data, &recap.Data); err != nil {
			return nil, err
		}
		recap.Data.fillEmptyLists()
		out = append(out, recap)
	}
	return out, nil
}

// MarkSeen records that the kid has seen the month's recap. Only the kid may; repeating it changes nothing.
func (r *Recaps) MarkSeen(ctx context.Context, actor Principal, kidID int64, month calendar.Date) error {
	if actor.Role != RoleKid {
		return ErrRecapForbidden
	}
	if actor.UserID != kidID {
		return ErrNotFound
	}
	found, err := store.MarkRecapSeen(ctx, r.store.DB(), kidID, month, r.clock.Now())
	if err != nil {
		return err
	}
	if !found {
		return ErrNotFound
	}
	return nil
}

// fillEmptyLists turns missing lists into empty ones so the JSON never has nulls.
func (d *RecapData) fillEmptyLists() {
	if d.Streaks == nil {
		d.Streaks = []RecapStreak{}
	}
	if d.ChallengesCompleted == nil {
		d.ChallengesCompleted = []RecapItem{}
	}
	if d.AchievementsEarned == nil {
		d.AchievementsEarned = []RecapItem{}
	}
	if d.Goals == nil {
		d.Goals = []RecapGoal{}
	}
}
