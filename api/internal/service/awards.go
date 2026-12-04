package service

import (
	"context"
	"errors"
	"slices"
	"strconv"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/audit"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/clock"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/rewards"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
)

type Award = store.Award

// ErrAwardNotWaiting means the award is not waiting for a parent's decision.
var ErrAwardNotWaiting = errors.New("this award is not waiting for a decision")

// Awards creates, approves, rejects and pays reward awards.
type Awards struct {
	store    *store.Store
	clock    clock.Clock
	loc      *time.Location
	plans    *Plans
	settings *RewardSettings
}

func NewAwards(s *store.Store, clk clock.Clock, loc *time.Location, plans *Plans, settings *RewardSettings) *Awards {
	return &Awards{store: s, clock: clk, loc: loc, plans: plans, settings: settings}
}

// NewAward is what the reward engine hands over when something is earned.
type NewAward struct {
	KidID                      int64
	SourceKind                 string
	RuleID                     int64
	Title                      string
	PeriodMonth                *calendar.Date
	RecapMonth, EarnedOn       calendar.Date
	Bonus                      money.Agorot
	TargetPlanID               *int64
	PlacementFrom, PlacementTo calendar.Date
	CreatedBy                  *int64
}

type AwardFilter struct {
	KidID  *int64
	Status string
}

type ManualBonusInput struct {
	PlanID int64
	Amount money.Agorot
	Note   string
	DryRun bool
}

type ManualBonusResult struct {
	Entry *Entry `json:"entry"`
	Award *Award `json:"award"`
	// BalanceAfter is the plan's ledger balance plus this bonus. It does not include interest for
	// completed months that has not been credited yet.
	BalanceAfter money.Agorot `json:"balance_after_agorot"`
}

// Create records an earned award in the caller's transaction (it writes no ledger entry). An award
// already earned for the same rule, challenge or achievement, kid and period is left alone and
// returned with created false. It is `no_bonus` when the bonus is 0, else `due`.
func (a *Awards) Create(ctx context.Context, q Querier, in NewAward) (Award, bool, error) {
	award := Award{
		KidID: in.KidID, SourceKind: in.SourceKind, Title: in.Title, PeriodMonth: in.PeriodMonth,
		RecapMonth: in.RecapMonth, EarnedOn: in.EarnedOn, Bonus: in.Bonus, Status: store.AwardDue,
		TargetPlanID: in.TargetPlanID, CreatedBy: in.CreatedBy,
	}
	switch in.SourceKind {
	case "streak":
		award.StreakRuleID = &in.RuleID
		if in.PeriodMonth == nil {
			return Award{}, false, ErrInvalidInput{"a streak award needs its period month"}
		}
	case "challenge":
		award.ChallengeID = &in.RuleID
	case "achievement":
		award.AchievementID = &in.RuleID
	default:
		return Award{}, false, ErrInvalidInput{"award source must be streak, challenge or achievement"}
	}
	if in.SourceKind != "streak" && in.PeriodMonth != nil {
		return Award{}, false, ErrInvalidInput{"only a streak award has a period month"}
	}
	if in.Bonus < 0 || in.Bonus > money.MaxAmount {
		return Award{}, false, ErrInvalidInput{"bonus must be from 0 up to the maximum amount"}
	}
	if in.Bonus == 0 {
		award.Status = store.AwardNoBonus
	}
	if in.PlacementFrom.Year != 0 || in.PlacementTo.Year != 0 {
		from, to := in.PlacementFrom, in.PlacementTo
		award.PlacementFrom, award.PlacementTo = &from, &to
	}
	return store.InsertAward(ctx, q, award)
}

// placementPlan picks the plan with the most pocket money for the kid in [from, to]; false when none
// qualifies. Reading goes through q, so a transaction sees its own state.
func (a *Awards) placementPlan(ctx context.Context, st *store.Store, kidID int64, from, to calendar.Date) (int64, bool, error) {
	plans, err := a.rewardPlans(ctx, st, kidID)
	if err != nil {
		return 0, false, err
	}
	id, ok := rewards.PlacementPlan(plans, from, to, calendar.Today(a.clock, a.loc))
	return id, ok, nil
}

// rewardPlans loads the kid's plans with their ledgers in the shape the reward rules read.
func (a *Awards) rewardPlans(ctx context.Context, st *store.Store, kidID int64) ([]rewards.Plan, error) {
	plans, err := st.ListPlans(ctx, &kidID)
	if err != nil {
		return nil, err
	}
	var out []rewards.Plan
	for _, plan := range plans {
		entries, err := store.Ledger{}.Entries(ctx, st.DB(), plan.ID)
		if err != nil {
			return nil, err
		}
		byID := make(map[int64]Entry, len(entries))
		for _, e := range entries {
			byID[e.ID] = e
		}
		converted := rewards.Plan{ID: plan.ID, Status: plan.Status, IsGoal: plan.IsGoal, GoalAmount: plan.GoalAmount,
			OpenedOn: plan.OpenedOn, MaturesOn: plan.MaturesOn}
		for _, e := range entries {
			re := rewards.Entry{Kind: e.Kind, Amount: e.AmountAgorot, Date: e.EffectiveDate, Live: isLive(e)}
			if e.Source != nil {
				re.Source = *e.Source
			}
			if e.ReversesEntryID != nil {
				if original, ok := byID[*e.ReversesEntryID]; ok {
					re.ReversedKind = original.Kind
					if original.Source != nil {
						re.ReversedSource = *original.Source
					}
				}
			}
			converted.Entries = append(converted.Entries, re)
		}
		out = append(out, converted)
	}
	return out, nil
}

// PayDue pays every due award (one kid's, or everyone's), oldest first, each in its own transaction.
// It returns how many were paid; a failing award does not stop the others, and the errors are joined.
func (a *Awards) PayDue(ctx context.Context, kidID *int64) (int, error) {
	ids, err := store.DueAwardIDs(ctx, a.store.DB(), kidID)
	if err != nil {
		return 0, err
	}
	var paid int
	var errs []error
	for _, id := range ids {
		ok, err := a.payOne(ctx, id)
		if err != nil {
			errs = append(errs, err)
			continue
		}
		if ok {
			paid++
		}
	}
	return paid, errors.Join(errs...)
}

// payOne settles one due award: it is paid, or it waits for a plan or for the monthly limit.
// Lock order is plan row, then the kid's bonus lock, then the award row.
func (a *Awards) payOne(ctx context.Context, awardID int64) (bool, error) {
	paid := false
	err := a.store.InTx(ctx, func(tx *store.Store) error {
		q := tx.DB()
		award, err := store.AwardByID(ctx, q, awardID)
		if err != nil {
			return err
		}
		if award.Status != store.AwardDue {
			return nil
		}
		today := calendar.Today(a.clock, a.loc)
		planID, ok := int64(0), false
		switch {
		case award.TargetPlanID != nil:
			planID, ok = *award.TargetPlanID, true
		case award.PlacementFrom != nil && award.PlacementTo != nil:
			if planID, ok, err = a.placementPlan(ctx, tx, award.KidID, *award.PlacementFrom, *award.PlacementTo); err != nil {
				return err
			}
		}
		if !ok {
			_, err := store.WaitAward(ctx, q, awardID, store.WaitingNoPlan, nil)
			return err
		}
		plan, err := tx.PlanForUpdate(ctx, planID)
		if errors.Is(err, store.ErrNotFound) {
			// The target plan is gone: wait for a parent to name another instead of failing every run.
			_, err := store.WaitAward(ctx, q, awardID, store.WaitingNoPlan, nil)
			return err
		}
		if err != nil {
			return err
		}
		if err := store.LockKid(ctx, q, award.KidID); err != nil {
			return err
		}
		if award, err = store.AwardForUpdate(ctx, q, awardID); err != nil {
			return err
		}
		if award.Status != store.AwardDue {
			return nil
		}
		if !payable(plan, award.KidID, today) {
			_, err := store.WaitAward(ctx, q, awardID, store.WaitingNoPlan, nil)
			return err
		}
		effective, err := a.settings.Effective(ctx, q, award.KidID)
		if err != nil {
			return err
		}
		soFar, err := store.BonusesPaidInMonth(ctx, q, award.KidID, today)
		if err != nil {
			return err
		}
		if soFar+award.Bonus > effective.MonthlyBonusLimit {
			_, err := store.WaitAward(ctx, q, awardID, store.WaitingMonthlyLimit, &plan.ID)
			return err
		}
		entry, err := a.writeBonus(ctx, tx, plan, award, today, nil)
		if err != nil {
			return err
		}
		if err := store.PayAward(ctx, q, awardID, entry.ID, plan.ID, nil, a.clock.Now()); err != nil {
			return err
		}
		paid = true
		return audit.RecordSystem(ctx, tx.Tx(), "bonus.pay", "award", awardID,
			map[string]any{"entry_id": entry.ID, "plan_id": plan.ID, "amount_agorot": award.Bonus})
	})
	return paid && err == nil, err
}

// payable reports whether a bonus may go into a locked plan: the kid's own, active and not yet matured.
func payable(plan Plan, kidID int64, today calendar.Date) bool {
	return plan.KidID == kidID && EffectiveStatus(plan, today) == statusActive
}

// writeBonus appends the bonus entry for an award; author is nil for the automatic payer.
func (a *Awards) writeBonus(ctx context.Context, tx *store.Store, plan Plan, award Award, today calendar.Date, author *int64) (Entry, error) {
	return store.Ledger{}.InsertEntry(ctx, tx.Tx(), Entry{
		PlanID: plan.ID, Kind: KindBonus, AmountAgorot: award.Bonus, EffectiveDate: today, Note: award.Title, CreatedBy: author,
	})
}

// Approve pays a waiting award by a parent's decision, past the monthly limit. The plan is the given
// one, else the award's own target.
func (a *Awards) Approve(ctx context.Context, actor Principal, awardID int64, planID *int64) (Award, error) {
	award, err := store.AwardByID(ctx, a.store.DB(), awardID)
	if err != nil {
		return Award{}, err
	}
	if award.Status != store.AwardWaiting {
		return Award{}, ErrAwardNotWaiting
	}
	if planID == nil {
		planID = award.TargetPlanID
	}
	if planID == nil {
		return Award{}, ErrInvalidInput{"plan_id is required: this award has no plan yet"}
	}
	err = a.store.InTx(ctx, func(tx *store.Store) error {
		q := tx.DB()
		plan, err := tx.PlanForUpdate(ctx, *planID)
		if err != nil {
			return err
		}
		if err := store.LockKid(ctx, q, award.KidID); err != nil {
			return err
		}
		if award, err = store.AwardForUpdate(ctx, q, awardID); err != nil {
			return err
		}
		if award.Status != store.AwardWaiting {
			return ErrAwardNotWaiting
		}
		today := calendar.Today(a.clock, a.loc)
		if !payable(plan, award.KidID, today) {
			return ErrPlanNotActive
		}
		entry, err := a.writeBonus(ctx, tx, plan, award, today, &actor.UserID)
		if err != nil {
			return err
		}
		if err := store.PayAward(ctx, q, awardID, entry.ID, plan.ID, &actor.UserID, a.clock.Now()); err != nil {
			return err
		}
		return audit.Record(ctx, tx.Tx(), actor.UserID, "award.approve", "award", awardID,
			map[string]any{"entry_id": entry.ID, "plan_id": plan.ID, "amount_agorot": award.Bonus})
	})
	if err != nil {
		return Award{}, err
	}
	return store.AwardByID(ctx, a.store.DB(), awardID)
}

// Decline closes a waiting award without paying; what it was earned for stays earned.
func (a *Awards) Decline(ctx context.Context, actor Principal, awardID int64) (Award, error) {
	err := a.store.InTx(ctx, func(tx *store.Store) error {
		award, err := store.AwardForUpdate(ctx, tx.DB(), awardID)
		if err != nil {
			return err
		}
		if award.Status != store.AwardWaiting {
			return ErrAwardNotWaiting
		}
		if err := store.DeclineAward(ctx, tx.DB(), awardID, actor.UserID, a.clock.Now()); err != nil {
			return err
		}
		return audit.Record(ctx, tx.Tx(), actor.UserID, "award.decline", "award", awardID,
			map[string]any{"amount_agorot": award.Bonus})
	})
	if err != nil {
		return Award{}, err
	}
	return store.AwardByID(ctx, a.store.DB(), awardID)
}

// ManualBonus pays a parent's own bonus straight into a plan. It is not limited, but it counts toward
// the month's total. A dry run applies every rule and writes nothing.
func (a *Awards) ManualBonus(ctx context.Context, actor Principal, in ManualBonusInput) (ManualBonusResult, error) {
	if in.Amount <= 0 || in.Amount > money.MaxAmount {
		return ManualBonusResult{}, ErrInvalidInput{"amount_agorot must be a whole number from 1 up to the maximum amount"}
	}
	if err := checkNote(in.Note); err != nil {
		return ManualBonusResult{}, err
	}
	title := in.Note
	if title == "" {
		title = "Bonus"
	}
	var result ManualBonusResult
	err := a.store.InTx(ctx, func(tx *store.Store) error {
		q := tx.DB()
		plan, err := tx.PlanForUpdate(ctx, in.PlanID)
		if err != nil {
			return err
		}
		today := calendar.Today(a.clock, a.loc)
		if !payable(plan, plan.KidID, today) {
			return ErrPlanNotActive
		}
		if err := store.LockKid(ctx, q, plan.KidID); err != nil {
			return err
		}
		entries, err := store.Ledger{}.Entries(ctx, q, plan.ID)
		if err != nil {
			return err
		}
		award := Award{KidID: plan.KidID, SourceKind: "manual", Title: title, RecapMonth: calendar.MonthStart(today),
			EarnedOn: today, Bonus: in.Amount, Status: store.AwardPaid, TargetPlanID: &plan.ID}
		entry := Entry{PlanID: plan.ID, Kind: KindBonus, AmountAgorot: in.Amount, EffectiveDate: today, Note: title,
			CreatedBy: &actor.UserID, CreatedAt: a.clock.Now()}
		result = ManualBonusResult{Entry: &entry, Award: &award, BalanceAfter: stateOf(plan, entries).Balance + in.Amount}
		if in.DryRun {
			return errDryRunRollback
		}
		if entry, err = (store.Ledger{}).InsertEntry(ctx, q, entry); err != nil {
			return err
		}
		award.LedgerEntryID = &entry.ID
		if award, err = store.InsertPaidManualAward(ctx, q, award, actor.UserID); err != nil {
			return err
		}
		result.Entry, result.Award = &entry, &award
		return audit.Record(ctx, tx.Tx(), actor.UserID, "bonus.manual", "plan", plan.ID, map[string]any{
			"entry_id": entry.ID, "award_id": award.ID, "amount_agorot": in.Amount, "note": in.Note,
		})
	})
	if err = endDryRun(err); err != nil {
		return ManualBonusResult{}, err
	}
	return result, nil
}

var awardStatuses = []string{store.AwardNoBonus, store.AwardDue, store.AwardWaiting, store.AwardPaid, store.AwardDeclined}

// List returns awards newest first. A waiting award that has no plan gets the plan its bonus would go
// into now, when one can be found.
func (a *Awards) List(ctx context.Context, filter AwardFilter) ([]Award, error) {
	if filter.Status != "" && !slices.Contains(awardStatuses, filter.Status) {
		return nil, ErrInvalidInput{"status must be no_bonus, due, waiting, paid or declined"}
	}
	awards, err := store.ListAwards(ctx, a.store.DB(), filter.KidID, filter.Status)
	if err != nil {
		return nil, err
	}
	type suggestion struct {
		id int64
		ok bool
	}
	cache := map[[3]string]suggestion{} // kid and placement range -> suggested plan
	for i := range awards {
		award := &awards[i]
		if award.Status != store.AwardWaiting || award.WaitingReason == nil || *award.WaitingReason != store.WaitingNoPlan ||
			award.TargetPlanID != nil || award.PlacementFrom == nil || award.PlacementTo == nil {
			continue
		}
		key := [3]string{strconv.FormatInt(award.KidID, 10), award.PlacementFrom.String(), award.PlacementTo.String()}
		found, seen := cache[key]
		if !seen {
			id, ok, err := a.placementPlan(ctx, a.store, award.KidID, *award.PlacementFrom, *award.PlacementTo)
			if err != nil {
				return nil, err
			}
			found = suggestion{id, ok}
			cache[key] = found
		}
		if found.ok {
			id := found.id
			award.SuggestedPlanID = &id
		}
	}
	return awards, nil
}
