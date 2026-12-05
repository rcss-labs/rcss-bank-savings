package service

import (
	"context"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/clock"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/rewards"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
)

// placementLookbackMonths is how far back the plan suggestion looks, the same window bonuses use.
const placementLookbackMonths = 2

// Reminders tells a kid when to ask for the month's deposit.
type Reminders struct {
	store    *store.Store
	clock    clock.Clock
	loc      *time.Location
	settings *RewardSettings
}

func NewReminders(s *store.Store, clk clock.Clock, loc *time.Location, settings *RewardSettings) *Reminders {
	return &Reminders{store: s, clock: clk, loc: loc, settings: settings}
}

// ReminderView is the reminder as the API returns it. With Show false the other fields are empty.
type ReminderView struct {
	Show     bool   `json:"show"`
	State    string `json:"state"`
	Amount   int64  `json:"amount_agorot"`
	Urgency  string `json:"urgency"`
	DaysLeft int    `json:"days_left"`
	PlanID   *int64 `json:"plan_id"`
	Source   string `json:"source"`
}

// ForKid computes the kid's reminder for today. A parent may ask for any kid, a kid only for
// themselves (another kid's id, or an id that is not a kid, is ErrNotFound). It writes nothing.
func (r *Reminders) ForKid(ctx context.Context, actor Principal, kidID int64) (ReminderView, error) {
	if actor.Role == RoleKid && actor.UserID != kidID {
		return ReminderView{}, ErrNotFound
	}
	var out ReminderView
	// One read-only snapshot, so deposits and pending requests agree with each other.
	err := r.store.ReadTx(ctx, func(tx *store.Store) error {
		var err error
		out, err = r.build(ctx, tx.DB(), kidID)
		return err
	})
	return out, err
}

func (r *Reminders) build(ctx context.Context, q Querier, kidID int64) (ReminderView, error) {
	kid, err := store.UserByIDQ(ctx, q, kidID)
	if err != nil {
		return ReminderView{}, err
	}
	if kid.Role != RoleKid {
		return ReminderView{}, ErrNotFound
	}
	settings, err := r.settings.Effective(ctx, q, kidID)
	if err != nil {
		return ReminderView{}, err
	}
	today := calendar.Today(r.clock, r.loc)
	stored, err := store.KidPlans(ctx, q, kidID)
	if err != nil {
		return ReminderView{}, err
	}
	rewardPlans := make([]rewards.Plan, 0, len(stored))
	pocketPlanIDs := map[int64]bool{}
	var lowestPocketPlan int64
	for _, plan := range stored {
		entries, err := store.Ledger{}.Entries(ctx, q, plan.ID)
		if err != nil {
			return ReminderView{}, err
		}
		rewardPlans = append(rewardPlans, toRewardPlan(plan, entries))
		if plan.AcceptsPocketMoney && EffectiveStatus(plan, today) == statusActive {
			pocketPlanIDs[plan.ID] = true
			if lowestPocketPlan == 0 || plan.ID < lowestPocketPlan {
				lowestPocketPlan = plan.ID
			}
		}
	}
	pendingPocket, anyPending, err := store.PendingRequestTotals(ctx, q, kidID, today)
	if err != nil {
		return ReminderView{}, err
	}
	reminder := rewards.BuildReminder(rewards.ReminderInput{
		Enabled:       settings.Features.Requests && kid.Active,
		Today:         today,
		StartDay:      settings.ReminderStartDay,
		HasPocketPlan: len(pocketPlanIDs) > 0,
		MinSaving:     money.Agorot(kid.MinSavingAgorot),
		Deposited:     rewards.PocketMoneyInMonth(rewardPlans, today),
		PendingPocket: pendingPocket,
		AnyPending:    anyPending,
	})
	if !reminder.Show {
		return ReminderView{}, nil
	}
	// Suggest the plan bonuses would go to, if it takes pocket money; otherwise the lowest-id one that does.
	from := calendar.MonthStart(calendar.AddMonthsClamped(today, -placementLookbackMonths))
	suggested, found := rewards.PlacementPlan(rewardPlans, from, today, today)
	if !found || !pocketPlanIDs[suggested] {
		suggested = lowestPocketPlan
	}
	return ReminderView{Show: true, State: reminder.State, Amount: int64(reminder.Amount), Urgency: reminder.Urgency,
		DaysLeft: reminder.DaysLeft, PlanID: &suggested, Source: SourcePocketMoney}, nil
}
