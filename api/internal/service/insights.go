package service

import (
	"context"
	"errors"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/clock"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/insight"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/projection"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/rewards"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
)

const (
	minSimulationMonths = 1
	maxSimulationMonths = 600
)

// ErrInsightUnavailable means the plan cannot answer the question asked (not an active goal plan, say).
type ErrInsightUnavailable struct{ Message string }

func (e ErrInsightUnavailable) Error() string { return e.Message }

// Insights serves forecasts, simulations and earnings.
type Insights struct {
	store    *store.Store
	clock    clock.Clock
	loc      *time.Location
	plans    *Plans
	settings *RewardSettings
}

func NewInsights(s *store.Store, clk clock.Clock, loc *time.Location, plans *Plans, settings *RewardSettings) *Insights {
	return &Insights{store: s, clock: clk, loc: loc, plans: plans, settings: settings}
}

// ForecastView is the goal estimate with the settings it was made under.
type ForecastView struct {
	GoalAmount            money.Agorot   `json:"goal_amount"`
	AverageMonthlyDeposit money.Agorot   `json:"average_monthly_deposit"`
	AlreadyReached        bool           `json:"already_reached"`
	ReachDate             *calendar.Date `json:"reach_date"`
	Extra                 money.Agorot   `json:"extra"`
	ReachDateWithExtra    *calendar.Date `json:"reach_date_with_extra"`
	DaysSooner            int            `json:"days_sooner"`
	ReachableBeforeEnd    bool           `json:"reachable_before_end"`
	MonthlyNeeded         *money.Agorot  `json:"monthly_needed"`
	WindowMonths          int            `json:"window_months"`
	MaturesOn             calendar.Date  `json:"matures_on"`
	Estimate              bool           `json:"estimate"`
}

// SimulationView is a what-if run plus the bounds the caller's sliders need.
type SimulationView struct {
	Points                  []projection.Point `json:"points"`
	MonthsUsed              int                `json:"months_used"`
	DepositsAdded           money.Agorot       `json:"deposits_added"`
	InterestEarned          money.Agorot       `json:"interest_earned"`
	FinalBalance            money.Agorot       `json:"final_balance"`
	FinalAfterTax           money.Agorot       `json:"final_after_tax"`
	LimitedByCap            bool               `json:"limited_by_cap"`
	MaxMonths               int                `json:"max_months"`
	MonthlyCapAgorot        *money.Agorot      `json:"monthly_cap_agorot"`
	TotalCapRemainingAgorot *money.Agorot      `json:"total_cap_remaining_agorot"`
	TaxRateBP               int                `json:"tax_rate_bp"`
}

// PlanEarnings is what one plan has paid out in interest and bonuses.
type PlanEarnings struct {
	PlanID                  int64        `json:"plan_id"`
	Name                    string       `json:"name"`
	InterestThisMonth       money.Agorot `json:"interest_this_month"`
	InterestTotal           money.Agorot `json:"interest_total"`
	InterestOnInterestTotal money.Agorot `json:"interest_on_interest_total"`
	BonusesTotal            money.Agorot `json:"bonuses_total"`
}

// EarningsView is a kid's earnings over all their plans, closed ones included.
type EarningsView struct {
	InterestThisMonth       money.Agorot   `json:"interest_this_month"`
	InterestTotal           money.Agorot   `json:"interest_total"`
	InterestOnInterestTotal money.Agorot   `json:"interest_on_interest_total"`
	BonusesTotal            money.Agorot   `json:"bonuses_total"`
	Plans                   []PlanEarnings `json:"plans"`
}

// requireFeature is ErrFeatureDisabled when the switch is off for the kid (a parent sees what the kid sees).
func (i *Insights) requireFeature(ctx context.Context, kidID int64, on func(Features) bool) (EffectiveRewards, error) {
	effective, err := i.settings.Effective(ctx, i.store.DB(), kidID)
	if err != nil {
		return EffectiveRewards{}, err
	}
	if !on(effective.Features) {
		return EffectiveRewards{}, ErrFeatureDisabled
	}
	return effective, nil
}

// activePlanBase loads an accessible, active plan with its entries and the projection start state.
func (i *Insights) activePlanBase(ctx context.Context, plan Plan) ([]Entry, PlanState, insight.Base, error) {
	if plan.Status != statusActive {
		return nil, PlanState{}, insight.Base{}, ErrInsightUnavailable{"the plan is not active"}
	}
	entries, err := store.Ledger{}.Entries(ctx, i.store.DB(), plan.ID)
	if err != nil {
		return nil, PlanState{}, insight.Base{}, err
	}
	state := stateOf(plan, entries)
	today := calendar.Today(i.clock, i.loc)
	opening, movements := currentMonthBalances(entries, today)
	return entries, state, insight.Base{
		Today: today, Balance: state.Balance, Profit: state.Profit, Terms: interestTerms(plan),
		MonthOpening: opening, MonthMovements: movements,
		MonthlyCap:        plan.MonthlyCapAgorot,
		TotalCapRemaining: nonNegative(capRemaining(plan.TotalCapAgorot, state.DepositsTotal)),
		TaxRateBP:         plan.TaxRateBP,
	}, nil
}

// Forecast estimates when an active goal plan reaches its goal at the recent monthly pace.
func (i *Insights) Forecast(ctx context.Context, actor Principal, planID int64) (ForecastView, error) {
	plan, err := i.plans.Get(ctx, actor, planID)
	if err != nil {
		return ForecastView{}, err
	}
	effective, err := i.requireFeature(ctx, plan.KidID, func(f Features) bool { return f.Forecast })
	if err != nil {
		return ForecastView{}, err
	}
	if !plan.IsGoal || plan.GoalAmount == nil {
		return ForecastView{}, ErrInsightUnavailable{"only a goal plan has a forecast"}
	}
	entries, _, base, err := i.activePlanBase(ctx, plan)
	if err != nil {
		return ForecastView{}, err
	}
	totals := monthlyDepositTotals(entries, plan, base.Today, effective.ForecastWindowMonths)
	forecast := insight.GoalForecast(base, *plan.GoalAmount, insight.AverageMonthlyDeposit(totals), effective.ForecastExtra)
	return ForecastView{
		GoalAmount: forecast.GoalAmount, AverageMonthlyDeposit: forecast.AverageMonthlyDeposit,
		AlreadyReached: forecast.AlreadyReached, ReachDate: forecast.ReachDate, Extra: forecast.Extra,
		ReachDateWithExtra: forecast.ReachDateWithExtra, DaysSooner: forecast.DaysSooner,
		ReachableBeforeEnd: forecast.ReachableBeforeEnd, MonthlyNeeded: forecast.MonthlyNeeded,
		WindowMonths: effective.ForecastWindowMonths, MaturesOn: plan.MaturesOn, Estimate: true,
	}, nil
}

// monthlyDepositTotals is what the kid put in during each of the last `window` calendar months the
// plan was open in, ending with the last complete month. Ruling R-P2: the month the plan opened in
// counts as a full month, which keeps the average conservative; a plan with no complete month yet
// uses this month so far. Each month is netted the D5 way by rewards.DepositsNet: pocket money and
// external deposits count, rollovers and bonuses never, and a reversal lowers the month it is dated in.
func monthlyDepositTotals(entries []Entry, plan Plan, today calendar.Date, window int) []money.Agorot {
	thisMonth := calendar.MonthStart(today)
	last := calendar.AddMonthsClamped(thisMonth, -1)
	first := calendar.AddMonthsClamped(thisMonth, -window)
	if opened := calendar.MonthStart(plan.OpenedOn); opened.After(first) {
		first = opened
	}
	var months []calendar.Date
	for month := first; !month.After(last); month = calendar.NextMonthStart(month) {
		months = append(months, month)
	}
	if len(months) == 0 {
		months = []calendar.Date{thisMonth}
	}
	rewardPlans := []rewards.Plan{{ID: plan.ID, Entries: rewardEntries(entries)}}
	totals := make([]money.Agorot, len(months))
	for index, month := range months {
		monthEnd := calendar.NextMonthStart(month).AddDays(-1)
		totals[index] = rewards.DepositsNet(rewardPlans, month, monthEnd, "", 0)
	}
	return totals
}

// rewardEntries converts ledger entries for the reward maths; a reversal carries the kind and
// source of the entry it cancels.
func rewardEntries(entries []Entry) []rewards.Entry {
	byID := make(map[int64]Entry, len(entries))
	for _, e := range entries {
		byID[e.ID] = e
	}
	out := make([]rewards.Entry, 0, len(entries))
	for _, e := range entries {
		converted := rewards.Entry{Kind: e.Kind, Amount: e.AmountAgorot, Date: e.EffectiveDate, Live: isLive(e)}
		if e.Source != nil {
			converted.Source = *e.Source
		}
		if e.ReversesEntryID != nil {
			if original, ok := byID[*e.ReversesEntryID]; ok {
				converted.ReversedKind = original.Kind
				if original.Source != nil {
					converted.ReversedSource = *original.Source
				}
			}
		}
		out = append(out, converted)
	}
	return out
}

// Simulate runs an active plan forward with a what-if monthly deposit. Nothing is saved.
func (i *Insights) Simulate(ctx context.Context, actor Principal, planID int64, monthlyDeposit money.Agorot, months int) (SimulationView, error) {
	plan, err := i.plans.Get(ctx, actor, planID)
	if err != nil {
		return SimulationView{}, err
	}
	if _, err := i.requireFeature(ctx, plan.KidID, func(f Features) bool { return f.Simulator }); err != nil {
		return SimulationView{}, err
	}
	if monthlyDeposit < 0 || monthlyDeposit > money.MaxAmount {
		return SimulationView{}, ErrInvalidInput{"monthly_deposit_agorot must be from 0 up to the maximum amount"}
	}
	if months < minSimulationMonths || months > maxSimulationMonths {
		return SimulationView{}, ErrInvalidInput{"months must be from 1 to 600"}
	}
	_, _, base, err := i.activePlanBase(ctx, plan)
	if err != nil {
		return SimulationView{}, err
	}
	simulation := insight.Simulate(base, monthlyDeposit, months)
	return SimulationView{
		Points: simulation.Points, MonthsUsed: simulation.MonthsUsed, DepositsAdded: simulation.DepositsAdded,
		InterestEarned: simulation.InterestEarned, FinalBalance: simulation.FinalBalance,
		FinalAfterTax: simulation.FinalAfterTax, LimitedByCap: simulation.LimitedByCap,
		MaxMonths:        simulationMonthsLeft(base.Today, plan.MaturesOn),
		MonthlyCapAgorot: base.MonthlyCap, TotalCapRemainingAgorot: base.TotalCapRemaining, TaxRateBP: base.TaxRateBP,
	}, nil
}

// simulationMonthsLeft is the longest run the simulator will actually use: the whole months to maturity.
func simulationMonthsLeft(today, maturesOn calendar.Date) int {
	months := 0
	for months < maxSimulationMonths && !calendar.AddMonthsClamped(today, months+1).After(maturesOn) {
		months++
	}
	return max(months, minSimulationMonths)
}

// Earnings totals a kid's live interest and bonuses over all their plans, closed ones included.
func (i *Insights) Earnings(ctx context.Context, actor Principal, kidID int64) (EarningsView, error) {
	if actor.Role == RoleKid && actor.UserID != kidID {
		return EarningsView{}, ErrNotFound
	}
	if actor.Role != RoleKid {
		kid, err := i.store.UserByID(ctx, kidID)
		if errors.Is(err, store.ErrNotFound) || (err == nil && kid.Role != RoleKid) {
			return EarningsView{}, ErrNotFound
		}
		if err != nil {
			return EarningsView{}, err
		}
	}
	if _, err := i.requireFeature(ctx, kidID, func(f Features) bool { return f.Earnings }); err != nil {
		return EarningsView{}, err
	}
	plans, err := i.store.ListPlans(ctx, &kidID)
	if err != nil {
		return EarningsView{}, err
	}
	thisMonth := calendar.MonthStart(calendar.Today(i.clock, i.loc))
	view := EarningsView{Plans: []PlanEarnings{}}
	for _, plan := range plans {
		entries, err := store.Ledger{}.Entries(ctx, i.store.DB(), plan.ID)
		if err != nil {
			return EarningsView{}, err
		}
		earned := planEarnings(plan, entries, thisMonth)
		view.Plans = append(view.Plans, earned)
		view.InterestThisMonth += earned.InterestThisMonth
		view.InterestTotal += earned.InterestTotal
		view.InterestOnInterestTotal += earned.InterestOnInterestTotal
		view.BonusesTotal += earned.BonusesTotal
	}
	return view, nil
}

func planEarnings(plan Plan, entries []Entry, thisMonth calendar.Date) PlanEarnings {
	earned := PlanEarnings{PlanID: plan.ID, Name: plan.Name}
	interestIDs := map[int64]bool{}
	for _, e := range entries {
		if e.Kind == KindInterest {
			interestIDs[e.ID] = true
		}
	}
	// the same entries with every interest line, and the reversal of one, left out
	var withoutInterest []Entry
	for _, e := range entries {
		if e.Kind == KindInterest || (e.ReversesEntryID != nil && interestIDs[*e.ReversesEntryID]) {
			continue
		}
		withoutInterest = append(withoutInterest, e)
	}

	var months []insight.MonthInterest
	for _, e := range entries {
		if !isLive(e) {
			continue
		}
		switch e.Kind {
		case KindBonus:
			earned.BonusesTotal += e.AmountAgorot
		case KindInterest:
			earned.InterestTotal += e.AmountAgorot
			if calendar.MonthStart(e.EffectiveDate) == thisMonth {
				earned.InterestThisMonth += e.AmountAgorot
			}
			if e.InterestMonth != nil {
				month := *e.InterestMonth
				months = append(months, insight.MonthInterest{
					Month: month, Opening: balanceBefore(entries, month), Movements: movementsIn(entries, month),
					OpeningWithoutInterest:   balanceBefore(withoutInterest, month),
					MovementsWithoutInterest: movementsIn(withoutInterest, month),
					Credited:                 e.AmountAgorot,
				})
			}
		}
	}
	earned.InterestOnInterestTotal = insight.InterestOnInterest(months, interestTerms(plan))
	return earned
}
