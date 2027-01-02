package service

import (
	"context"
	"sort"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/clock"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/interest"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/projection"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/rewards"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/takeout"
)

// Reports builds the read-only screens: kid home, chart series, parent overview and liability.
type Reports struct {
	store *store.Store
	plans *Plans
	clock clock.Clock
	loc   *time.Location
	// settings and awards serve the bonus figures; they are built here so the constructor's callers do not change.
	settings *RewardSettings
	awards   *Awards
}

func NewReports(s *store.Store, plans *Plans, clk clock.Clock, loc *time.Location) *Reports {
	settings := NewRewardSettings(s, clk, loc)
	return &Reports{store: s, plans: plans, clock: clk, loc: loc, settings: settings,
		awards: NewAwards(s, clk, loc, plans, settings)}
}

// planLedger is a plan with its entries and derived state.
type planLedger struct {
	plan    Plan
	entries []Entry
	state   PlanState
}

func (r *Reports) load(ctx context.Context, plan Plan) (planLedger, error) {
	entries, err := store.Ledger{}.Entries(ctx, r.store.DB(), plan.ID)
	if err != nil {
		return planLedger{}, err
	}
	plan.Status = EffectiveStatus(plan, calendar.Today(r.clock, r.loc))
	return planLedger{plan: plan, entries: entries, state: stateOf(plan, entries)}, nil
}

func (r *Reports) loadAll(ctx context.Context, plans []Plan) ([]planLedger, error) {
	out := make([]planLedger, 0, len(plans))
	for _, plan := range plans {
		pl, err := r.load(ctx, plan)
		if err != nil {
			return nil, err
		}
		out = append(out, pl)
	}
	return out, nil
}

func isOpen(plan Plan) bool { return plan.Status == statusActive || plan.Status == statusMatured }

// currentRateBP is the bonus rate before bonus_until, else the base rate; 0 once matured.
func currentRateBP(plan Plan, today calendar.Date) int {
	if plan.Status == statusMatured || !today.Before(plan.MaturesOn) {
		return 0
	}
	if today.Before(plan.BonusUntil) {
		return plan.BonusRateBP
	}
	return plan.BaseRateBP
}

// currentMonthBalances splits a plan's entries around the month containing today: the balance
// before the month began and the movements from the month's first day through today.
func currentMonthBalances(entries []Entry, today calendar.Date) (money.Agorot, []interest.Movement) {
	monthStart := calendar.MonthStart(today)
	var opening money.Agorot
	movements := []interest.Movement{}
	for _, e := range entries {
		switch {
		case e.EffectiveDate.Before(monthStart):
			opening += e.AmountAgorot
		case !e.EffectiveDate.After(today):
			movements = append(movements, interest.Movement{Date: e.EffectiveDate, Amount: e.AmountAgorot})
		}
	}
	return opening, movements
}

// netAfterTax is the cash received by taking the whole balance out with no penalty.
func netAfterTax(balance, profit money.Agorot, taxRateBP int) (money.Agorot, error) {
	if balance <= 0 {
		return max(balance, 0), nil
	}
	split, err := takeout.Split(takeout.Input{
		Amount: balance, Balance: balance, Profit: profit, TaxRateBP: taxRateBP, ChargeTax: true,
	})
	return split.Cash, err
}

func interestTerms(plan Plan) interest.Terms {
	return interest.Terms{BonusRateBP: plan.BonusRateBP, BaseRateBP: plan.BaseRateBP,
		BonusUntil: plan.BonusUntil, MaturesOn: plan.MaturesOn}
}

// HomePlan is one plan card on a kid's home screen.
type HomePlan struct {
	PlanID          int64         `json:"plan_id"`
	Name            string        `json:"name"`
	Balance         money.Agorot  `json:"balance"`
	CurrentRateBP   int           `json:"current_rate_bp"`
	MaturesOn       calendar.Date `json:"matures_on"`
	Status          string        `json:"status"`
	TaxRateBP       int           `json:"tax_rate_bp"`
	NetIfEndedToday money.Agorot  `json:"net_if_ended_today"`
	GoalName        *string       `json:"goal_name,omitempty"`
	GoalAmount      *money.Agorot `json:"goal_amount,omitempty"`
	GoalRemaining   *money.Agorot `json:"goal_remaining,omitempty"`
	GoalReached     *bool         `json:"goal_reached,omitempty"`
	Emblem          *string       `json:"emblem"`
}

// Home is the kid's home screen.
type Home struct {
	TotalSaved          money.Agorot `json:"total_saved"`
	TotalInterestEarned money.Agorot `json:"total_interest_earned"`
	TotalBonusesEarned  money.Agorot `json:"total_bonuses_earned"`
	Plans               []HomePlan   `json:"plans"`
}

// liveInterest sums a plan's live interest entries; bonuses are a separate figure (R-P34), so no total counts one twice.
func liveInterest(entries []Entry) money.Agorot { return liveKindTotal(entries, KindInterest) }

// liveBonuses sums a plan's live bonus entries.
func liveBonuses(entries []Entry) money.Agorot { return liveKindTotal(entries, KindBonus) }

func liveKindTotal(entries []Entry, kind string) money.Agorot {
	var total money.Agorot
	for _, e := range entries {
		if isLive(e) && e.Kind == kind {
			total += e.AmountAgorot
		}
	}
	return total
}

// Home builds a kid's cards (active and matured plans) and lifetime totals.
func (r *Reports) Home(ctx context.Context, kidID int64) (Home, error) {
	plans, err := r.store.ListPlans(ctx, &kidID)
	if err != nil {
		return Home{}, err
	}
	ledgers, err := r.loadAll(ctx, plans)
	if err != nil {
		return Home{}, err
	}
	today := calendar.Today(r.clock, r.loc)
	home := Home{Plans: []HomePlan{}}
	for _, pl := range ledgers {
		home.TotalInterestEarned += liveInterest(pl.entries)
		home.TotalBonusesEarned += liveBonuses(pl.entries)
		if !isOpen(pl.plan) {
			continue
		}
		net, err := netAfterTax(pl.state.Balance, pl.state.Profit, pl.plan.TaxRateBP)
		if err != nil {
			return Home{}, err
		}
		card := HomePlan{
			PlanID: pl.plan.ID, Name: pl.plan.Name, Balance: pl.state.Balance,
			CurrentRateBP: currentRateBP(pl.plan, today), MaturesOn: pl.plan.MaturesOn, Status: pl.plan.Status,
			TaxRateBP: pl.plan.TaxRateBP, NetIfEndedToday: net, Emblem: pl.plan.Emblem,
		}
		if pl.plan.IsGoal && pl.plan.GoalAmount != nil {
			remaining := max(*pl.plan.GoalAmount-pl.state.Balance, 0)
			reached := pl.state.Balance >= *pl.plan.GoalAmount
			card.GoalName, card.GoalAmount, card.GoalRemaining, card.GoalReached =
				pl.plan.GoalName, pl.plan.GoalAmount, &remaining, &reached
		}
		home.TotalSaved += pl.state.Balance
		home.Plans = append(home.Plans, card)
	}
	return home, nil
}

// KidHome is a kid's home screen as a parent sees it. An id that is not a kid is ErrNotFound.
func (r *Reports) KidHome(ctx context.Context, kidID int64) (Home, error) {
	kid, err := r.store.UserByID(ctx, kidID)
	if err != nil {
		return Home{}, err
	}
	if kid.Role != RoleKid {
		return Home{}, ErrNotFound
	}
	return r.Home(ctx, kidID)
}

// PlanSummary is the figures a plan screen needs. The cap and goal fields are nil when the plan has no such cap or goal.
type PlanSummary struct {
	PlanID                    int64         `json:"plan_id"`
	Status                    string        `json:"status"`
	Today                     calendar.Date `json:"today"`
	Balance                   money.Agorot  `json:"balance_agorot"`
	DepositsTotal             money.Agorot  `json:"deposits_total_agorot"`
	Profit                    money.Agorot  `json:"profit_agorot"`
	InterestEarned            money.Agorot  `json:"interest_earned_agorot"`
	BonusesEarned             money.Agorot  `json:"bonuses_earned_agorot"`
	CurrentRateBP             int           `json:"current_rate_bp"`
	NetIfEndedToday           money.Agorot  `json:"net_if_ended_today_agorot"`
	EarliestDepositDate       calendar.Date `json:"earliest_deposit_date"`
	MonthlyCapRemainingAgorot *money.Agorot `json:"monthly_cap_remaining_agorot"`
	TotalCapRemainingAgorot   *money.Agorot `json:"total_cap_remaining_agorot"`
	GoalRemainingAgorot       *money.Agorot `json:"goal_remaining_agorot"`
	GoalReached               *bool         `json:"goal_reached"`
}

// Summary returns one plan's figures as of today without settling anything. A kid asking for another kid's plan gets ErrNotFound.
func (r *Reports) Summary(ctx context.Context, actor Principal, planID int64) (PlanSummary, error) {
	plan, err := r.plans.Get(ctx, actor, planID)
	if err != nil {
		return PlanSummary{}, err
	}
	pl, err := r.load(ctx, plan)
	if err != nil {
		return PlanSummary{}, err
	}
	today := calendar.Today(r.clock, r.loc)
	net, err := netAfterTax(pl.state.Balance, pl.state.Profit, plan.TaxRateBP)
	if err != nil {
		return PlanSummary{}, err
	}
	earliest := pl.state.OpenMonthStart
	if plan.OpenedOn.After(earliest) {
		earliest = plan.OpenedOn
	}
	monthDeposits := liveDepositsInMonth(pl.entries, today)
	summary := PlanSummary{
		PlanID: plan.ID, Status: pl.plan.Status, Today: today,
		Balance: pl.state.Balance, DepositsTotal: pl.state.DepositsTotal, Profit: pl.state.Profit,
		InterestEarned: liveInterest(pl.entries), BonusesEarned: liveBonuses(pl.entries), CurrentRateBP: currentRateBP(pl.plan, today),
		NetIfEndedToday: net, EarliestDepositDate: earliest,
		MonthlyCapRemainingAgorot: nonNegative(capRemaining(plan.MonthlyCapAgorot, monthDeposits)),
		TotalCapRemainingAgorot:   nonNegative(capRemaining(plan.TotalCapAgorot, pl.state.DepositsTotal)),
	}
	if plan.IsGoal && plan.GoalAmount != nil {
		remaining := max(*plan.GoalAmount-pl.state.Balance, 0)
		reached := pl.state.Balance >= *plan.GoalAmount
		summary.GoalRemainingAgorot, summary.GoalReached = &remaining, &reached
	}
	return summary, nil
}

func nonNegative(v *money.Agorot) *money.Agorot {
	if v == nil {
		return nil
	}
	clamped := max(*v, 0)
	return &clamped
}

// Series is the data behind a plan's chart.
type Series struct {
	History    []projection.Point `json:"history"`
	Projection []projection.Point `json:"projection"`
}

// Series returns the plan's balance at each month end since opening plus today, and the
// no-further-deposits projection from today to maturity. A kid asking for another kid's plan gets ErrNotFound.
func (r *Reports) Series(ctx context.Context, actor Principal, planID int64) (Series, error) {
	plan, err := r.plans.Get(ctx, actor, planID)
	if err != nil {
		return Series{}, err
	}
	pl, err := r.load(ctx, plan)
	if err != nil {
		return Series{}, err
	}
	today := calendar.Today(r.clock, r.loc)

	balanceOn := func(day calendar.Date) money.Agorot {
		var balance money.Agorot
		for _, e := range pl.entries {
			if !e.EffectiveDate.After(day) {
				balance += e.AmountAgorot
			}
		}
		return balance
	}
	history := []projection.Point{}
	for month := calendar.MonthStart(plan.OpenedOn); !month.After(today); month = calendar.NextMonthStart(month) {
		monthEnd := calendar.NextMonthStart(month).AddDays(-1)
		if monthEnd.Before(today) {
			history = append(history, projection.Point{Date: monthEnd, Balance: balanceOn(monthEnd)})
		}
	}
	history = append(history, projection.Point{Date: today, Balance: pl.state.Balance})

	opening, movements := currentMonthBalances(pl.entries, today)
	return Series{
		History:    history,
		Projection: projection.Project(today, pl.state.Balance, interestTerms(plan), opening, movements, 0, nil, nil),
	}, nil
}

// OverviewKid is one kid's row on the parent overview.
type OverviewKid struct {
	KidID                int64          `json:"kid_id"`
	DisplayName          string         `json:"display_name"`
	TotalSaved           money.Agorot   `json:"total_saved"`
	PocketMoneyDeposited money.Agorot   `json:"pocket_money_deposited"`
	MinSaving            money.Agorot   `json:"min_saving"`
	Shortfall            bool           `json:"shortfall"`
	Matured              []MaturedPlan  `json:"matured"`
	AwardsWaiting        []WaitingAward `json:"awards_waiting"`
	HasntAsked           bool           `json:"hasnt_asked"`
}

// MaturedPlan is a matured plan waiting to be collected.
type MaturedPlan struct {
	PlanID    int64         `json:"plan_id"`
	Name      string        `json:"name"`
	Balance   money.Agorot  `json:"balance"`
	MaturesOn calendar.Date `json:"matures_on"`
}

// Overview is the parent's per-kid summary.
type Overview struct {
	Kids []OverviewKid `json:"kids"`
}

// Overview summarises each active kid (and any inactive kid still holding an open plan): savings, this month's pocket money against the minimum,
// and matured plans to collect.
func (r *Reports) Overview(ctx context.Context) (Overview, error) {
	users, err := r.store.ListUsers(ctx)
	if err != nil {
		return Overview{}, err
	}
	today := calendar.Today(r.clock, r.loc)
	overview := Overview{Kids: []OverviewKid{}}
	for _, u := range users {
		if u.Role != RoleKid {
			continue
		}
		kidID := u.ID
		plans, err := r.store.ListPlans(ctx, &kidID)
		if err != nil {
			return Overview{}, err
		}
		ledgers, err := r.loadAll(ctx, plans)
		if err != nil {
			return Overview{}, err
		}
		// An inactive kid stays visible while they still hold an active or matured plan.
		if !u.Active && !holdsOpenPlan(ledgers) {
			continue
		}
		row := OverviewKid{KidID: u.ID, DisplayName: u.DisplayName, MinSaving: money.Agorot(u.MinSavingAgorot), Matured: []MaturedPlan{}}
		rewardPlans := make([]rewards.Plan, 0, len(ledgers))
		for _, pl := range ledgers {
			// Closed plans count too: a reversal can sit on a plan that has since ended.
			rewardPlans = append(rewardPlans, toRewardPlan(pl.plan, pl.entries))
			if !isOpen(pl.plan) {
				continue
			}
			row.TotalSaved += pl.state.Balance
			if pl.plan.Status == statusMatured {
				row.Matured = append(row.Matured, MaturedPlan{
					PlanID: pl.plan.ID, Name: pl.plan.Name, Balance: pl.state.Balance, MaturesOn: pl.plan.MaturesOn})
			}
		}
		// Same net rule as the reminder, so a reversal of an earlier deposit lowers this month too.
		row.PocketMoneyDeposited = rewards.PocketMoneyInMonth(rewardPlans, today)
		row.Shortfall = row.PocketMoneyDeposited < row.MinSaving
		if row.AwardsWaiting, err = r.awardsWaiting(ctx, u.ID); err != nil {
			return Overview{}, err
		}
		effectivePlans := make([]Plan, 0, len(ledgers))
		for _, pl := range ledgers {
			effectivePlans = append(effectivePlans, pl.plan)
		}
		if row.HasntAsked, err = r.hasntAsked(ctx, u, effectivePlans, row.PocketMoneyDeposited, today); err != nil {
			return Overview{}, err
		}
		overview.Kids = append(overview.Kids, row)
	}
	return overview, nil
}

func holdsOpenPlan(ledgers []planLedger) bool {
	for _, pl := range ledgers {
		if isOpen(pl.plan) {
			return true
		}
	}
	return false
}

// LiabilityFigures is what the bank owes, before and after tax. In plan rows NoMonthlyCap says the
// plan has no monthly cap; in totals it is true when any plan lacks one.
type LiabilityFigures struct {
	OwedNow                        money.Agorot `json:"owed_now"`
	OwedNowAfterTax                money.Agorot `json:"owed_now_after_tax"`
	AtMaturityNoDeposits           money.Agorot `json:"at_maturity_no_deposits"`
	AtMaturityNoDepositsAfterTax   money.Agorot `json:"at_maturity_no_deposits_after_tax"`
	AtMaturityWithDeposits         money.Agorot `json:"at_maturity_with_deposits"`
	AtMaturityWithDepositsAfterTax money.Agorot `json:"at_maturity_with_deposits_after_tax"`
	NoMonthlyCap                   bool         `json:"no_monthly_cap"`
}

// PlanLiability is one plan's row.
type PlanLiability struct {
	PlanID  int64  `json:"plan_id"`
	KidID   int64  `json:"kid_id"`
	KidName string `json:"kid_name"`
	Name    string `json:"name"`
	LiabilityFigures
}

// Liability lists every active and matured plan with the totals.
type Liability struct {
	Plans  []PlanLiability  `json:"plans"`
	Totals LiabilityFigures `json:"totals"`
	// Bonuses are paid, waiting and possible bonuses; the figures above already include paid bonuses.
	Bonuses LiabilityBonuses `json:"bonuses"`
}

// afterTaxAtMaturity taxes the projected profit (current profit plus projected interest) at the plan's rate.
func afterTaxAtMaturity(currentProfit money.Agorot, run projection.Result, taxRateBP int) (money.Agorot, error) {
	return netAfterTax(run.FinalBalance, currentProfit+run.InterestEarned, taxRateBP)
}

// Liability computes what the bank owes now and at maturity. The "with deposits" case assumes a
// monthly deposit of the plan's monthly cap, limited by the total cap remaining; with no monthly cap it
// assumes the kid's pocket money when the plan accepts pocket money (else 0) and sets NoMonthlyCap.
func (r *Reports) Liability(ctx context.Context) (Liability, error) {
	plans, err := r.store.ListPlans(ctx, nil)
	if err != nil {
		return Liability{}, err
	}
	users, err := r.store.ListUsers(ctx)
	if err != nil {
		return Liability{}, err
	}
	kids := map[int64]store.User{}
	for _, u := range users {
		kids[u.ID] = u
	}
	sort.Slice(plans, func(i, j int) bool { return plans[i].ID < plans[j].ID }) // oldest first
	today := calendar.Today(r.clock, r.loc)
	out := Liability{Plans: []PlanLiability{}}
	for _, plan := range plans {
		if !isOpen(plan) {
			continue
		}
		pl, err := r.load(ctx, plan)
		if err != nil {
			return Liability{}, err
		}
		kid := kids[plan.KidID]
		var totalRemaining *money.Agorot
		if plan.TotalCapAgorot != nil {
			remaining := max(*plan.TotalCapAgorot-pl.state.DepositsTotal, 0)
			totalRemaining = &remaining
		}
		var monthlyDeposit money.Agorot
		switch {
		case plan.MonthlyCapAgorot != nil:
			monthlyDeposit = *plan.MonthlyCapAgorot
		case plan.AcceptsPocketMoney:
			monthlyDeposit = money.Agorot(kid.PocketMoneyAgorot)
		}
		terms := interestTerms(plan)
		opening, movements := currentMonthBalances(pl.entries, today)
		without := projection.Run(today, pl.state.Balance, terms, opening, movements, 0, nil, nil)
		with := projection.Run(today, pl.state.Balance, terms, opening, movements, monthlyDeposit, plan.MonthlyCapAgorot, totalRemaining)

		row := PlanLiability{PlanID: plan.ID, KidID: plan.KidID, KidName: kid.DisplayName, Name: plan.Name}
		row.OwedNow = pl.state.Balance
		row.AtMaturityNoDeposits = without.FinalBalance
		row.AtMaturityWithDeposits = with.FinalBalance
		row.NoMonthlyCap = plan.MonthlyCapAgorot == nil
		if row.OwedNowAfterTax, err = netAfterTax(pl.state.Balance, pl.state.Profit, plan.TaxRateBP); err != nil {
			return Liability{}, err
		}
		if row.AtMaturityNoDepositsAfterTax, err = afterTaxAtMaturity(pl.state.Profit, without, plan.TaxRateBP); err != nil {
			return Liability{}, err
		}
		if row.AtMaturityWithDepositsAfterTax, err = afterTaxAtMaturity(pl.state.Profit, with, plan.TaxRateBP); err != nil {
			return Liability{}, err
		}
		out.Plans = append(out.Plans, row)
		out.Totals.OwedNow += row.OwedNow
		out.Totals.OwedNowAfterTax += row.OwedNowAfterTax
		out.Totals.AtMaturityNoDeposits += row.AtMaturityNoDeposits
		out.Totals.AtMaturityNoDepositsAfterTax += row.AtMaturityNoDepositsAfterTax
		out.Totals.AtMaturityWithDeposits += row.AtMaturityWithDeposits
		out.Totals.AtMaturityWithDepositsAfterTax += row.AtMaturityWithDepositsAfterTax
		out.Totals.NoMonthlyCap = out.Totals.NoMonthlyCap || row.NoMonthlyCap
	}
	if out.Bonuses, err = r.liabilityBonuses(ctx, users, today); err != nil {
		return Liability{}, err
	}
	return out, nil
}
