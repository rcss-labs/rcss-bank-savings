package service

import (
	"context"
	"slices"
	"time"

	"github.com/rcss-labs/rcss-bank-savings/api/internal/calendar"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/clock"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/money"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/rewards"
	"github.com/rcss-labs/rcss-bank-savings/api/internal/store"
)

// RewardViews builds what a kid sees of their rewards.
type RewardViews struct {
	store    *store.Store
	clock    clock.Clock
	loc      *time.Location
	settings *RewardSettings
}

func NewRewardViews(s *store.Store, clk clock.Clock, loc *time.Location, settings *RewardSettings) *RewardViews {
	return &RewardViews{store: s, clock: clk, loc: loc, settings: settings}
}

// What a kid sees of an award's bonus. Both waiting reasons look the same to a kid.
const (
	bonusStatusPaid     = "paid"
	bonusStatusWaiting  = "waiting"
	bonusStatusDeclined = "declined"
	bonusStatusNone     = "none"
)

// KidStreak is the kid's progress on one active streak rule.
type KidStreak struct {
	RuleID      int64        `json:"rule_id"`
	Name        string       `json:"name"`
	Amount      money.Agorot `json:"amount_agorot"`
	Months      int          `json:"months"`
	Bonus       money.Agorot `json:"bonus_agorot"`
	Run         int          `json:"run"`
	Completions int          `json:"completions"`
	// Repeats is false for a one-time rule: once Completions is above 0 it is finished for this kid.
	Repeats    bool         `json:"repeats"`
	MonthSoFar money.Agorot `json:"month_so_far_agorot"`
	Needed     money.Agorot `json:"needed_agorot"`
}

// KidOpenChallenge is a challenge the kid can still win.
type KidOpenChallenge struct {
	ID          int64         `json:"id"`
	Name        string        `json:"name"`
	Description string        `json:"description"`
	Kind        string        `json:"kind"`
	EndsOn      calendar.Date `json:"ends_on"`
	DaysLeft    int           `json:"days_left"`
	Current     money.Agorot  `json:"current_agorot"`
	Target      money.Agorot  `json:"target_agorot"`
	Bonus       money.Agorot  `json:"bonus_agorot"`
}

// KidFinishedChallenge is a challenge that was won ("completed") or lost ("failed").
type KidFinishedChallenge struct {
	ID      int64         `json:"id"`
	Name    string        `json:"name"`
	Outcome string        `json:"outcome"`
	EndedOn calendar.Date `json:"ended_on"`
	Bonus   money.Agorot  `json:"bonus_agorot"`
}

// KidChallenges splits the kid's challenges into open and finished.
type KidChallenges struct {
	Open     []KidOpenChallenge     `json:"open"`
	Finished []KidFinishedChallenge `json:"finished"`
}

// KidAchievement is one achievement with the kid's progress. Current and Target are in the unit of
// the achievement's kind (agorot, percent or a count).
type KidAchievement struct {
	ID          int64          `json:"id"`
	Name        string         `json:"name"`
	Description string         `json:"description"`
	Icon        string         `json:"icon"`
	Kind        string         `json:"kind"`
	Earned      bool           `json:"earned"`
	EarnedOn    *calendar.Date `json:"earned_on"`
	Current     int64          `json:"current"`
	Target      int64          `json:"target"`
	Bonus       money.Agorot   `json:"bonus_agorot"`
}

// KidAward is something the kid earned and what became of its bonus.
type KidAward struct {
	ID         int64  `json:"id"`
	Title      string `json:"title"`
	SourceKind string `json:"source_kind"`
	// SourceID is the streak rule, challenge or achievement the award came from; 0 for a manual bonus.
	SourceID      int64         `json:"source_id"`
	EarnedOn      calendar.Date `json:"earned_on"`
	Bonus         money.Agorot  `json:"bonus_agorot"`
	BonusStatus   string        `json:"bonus_status"`
	BonusReversed bool          `json:"bonus_reversed"`
}

// KidRewards is the whole rewards view of one kid.
type KidRewards struct {
	Features     Features         `json:"features"`
	Streaks      []KidStreak      `json:"streaks"`
	Challenges   KidChallenges    `json:"challenges"`
	Achievements []KidAchievement `json:"achievements"`
	Awards       []KidAward       `json:"awards"`
}

// ForKid builds the kid's rewards view. A parent may ask for any kid, a kid only for themselves
// (another kid's id, or an id that is not a kid, is ErrNotFound). It reads without locks and writes
// nothing. A section whose feature is off for the kid is empty, so a parent sees what the kid sees.
func (v *RewardViews) ForKid(ctx context.Context, actor Principal, kidID int64) (KidRewards, error) {
	if actor.Role == RoleKid && actor.UserID != kidID {
		return KidRewards{}, ErrNotFound
	}
	var out KidRewards
	// One read-only snapshot, so the sections agree with each other.
	err := v.store.ReadTx(ctx, func(tx *store.Store) error {
		var err error
		out, err = v.build(ctx, tx.DB(), kidID)
		return err
	})
	return out, err
}

func (v *RewardViews) build(ctx context.Context, q Querier, kidID int64) (KidRewards, error) {
	kid, err := store.UserByIDQ(ctx, q, kidID)
	if err != nil {
		return KidRewards{}, err
	}
	if kid.Role != RoleKid {
		return KidRewards{}, ErrNotFound
	}
	settings, err := v.settings.Effective(ctx, q, kidID)
	if err != nil {
		return KidRewards{}, err
	}
	features := settings.Features
	if !kid.Active {
		// Like the engine, treat a deactivated kid as having these sections off.
		features.Streaks, features.Challenges, features.Achievements = false, false, false
	}
	plans, err := v.loadPlans(ctx, q, kidID)
	if err != nil {
		return KidRewards{}, err
	}
	awards, err := store.ListAwards(ctx, q, &kidID, "")
	if err != nil {
		return KidRewards{}, err
	}
	today := calendar.Today(v.clock, v.loc)
	out := KidRewards{
		Features:     features,
		Streaks:      []KidStreak{},
		Challenges:   KidChallenges{Open: []KidOpenChallenge{}, Finished: []KidFinishedChallenge{}},
		Achievements: []KidAchievement{},
		Awards:       kidAwards(awards),
	}
	var requests []rewards.Request
	if features.Requests {
		facts, err := store.RequestFacts(ctx, q, kidID, v.loc.String())
		if err != nil {
			return KidRewards{}, err
		}
		requests = toRewardRequests(facts)
	}
	if features.Streaks {
		if out.Streaks, err = v.streaks(ctx, q, kidID, plans, today); err != nil {
			return KidRewards{}, err
		}
	}
	if features.Challenges {
		if out.Challenges, err = v.challenges(ctx, q, kidID, plans, requests, features.Requests, awards, today); err != nil {
			return KidRewards{}, err
		}
	}
	if features.Achievements {
		if out.Achievements, err = v.achievements(ctx, q, kidID, plans, requests, features.Requests, awards, today); err != nil {
			return KidRewards{}, err
		}
	}
	return out, nil
}

func (v *RewardViews) loadPlans(ctx context.Context, q Querier, kidID int64) ([]rewards.Plan, error) {
	stored, err := store.KidPlans(ctx, q, kidID)
	if err != nil {
		return nil, err
	}
	plans := make([]rewards.Plan, 0, len(stored))
	for _, plan := range stored {
		entries, err := store.Ledger{}.Entries(ctx, q, plan.ID)
		if err != nil {
			return nil, err
		}
		plans = append(plans, toRewardPlan(plan, entries))
	}
	return plans, nil
}

// streaks lists the kid's active, not deleted rules with this month's progress.
func (v *RewardViews) streaks(ctx context.Context, q Querier, kidID int64, plans []rewards.Plan, today calendar.Date) ([]KidStreak, error) {
	rules, err := store.ListStreakRules(ctx, q)
	if err != nil {
		return nil, err
	}
	soFar := rewards.PocketMoneyInMonth(plans, today)
	out := []KidStreak{}
	for _, rule := range rules {
		if !rule.Active || !(rule.AppliesToAll || slices.Contains(rule.KidIDs, kidID)) {
			continue
		}
		run, completions, err := store.StreakProgress(ctx, q, rule.ID, kidID)
		if err != nil {
			return nil, err
		}
		out = append(out, KidStreak{RuleID: rule.ID, Name: rule.Name, Amount: rule.Amount, Months: rule.Months,
			Bonus: rule.Bonus, Run: run, Completions: completions, Repeats: rule.Repeats, MonthSoFar: soFar, Needed: max(rule.Amount-soFar, 0)})
	}
	return out, nil
}

// challenges splits the challenges that apply to the kid. A challenge is open while it has started,
// is not awarded or failed, and the month it ends in is not closed yet (the engine still looks at it
// while that month closes). Everything else that has started is finished: completed when awarded,
// failed otherwise. Like the engine, it ignores a challenge that ended before the kid's first plan
// opened, and, for a kid with no plans, every challenge that has ended. A parent_decides challenge
// shows as failed once its end month closes, and flips to completed if a parent marks it.
func (v *RewardViews) challenges(ctx context.Context, q Querier, kidID int64, plans []rewards.Plan, requests []rewards.Request,
	requestsOn bool, awards []Award, today calendar.Date) (KidChallenges, error) {
	out := KidChallenges{Open: []KidOpenChallenge{}, Finished: []KidFinishedChallenge{}}
	challenges, err := store.ChallengesForKid(ctx, q, kidID)
	if err != nil {
		return out, err
	}
	lastClosed, anyClosed, err := store.LastKidMonth(ctx, q, kidID)
	if err != nil {
		return out, err
	}
	// Awarded challenges stay visible even when they were switched off or deleted afterwards.
	won, err := store.AwardedChallenges(ctx, q, kidID)
	if err != nil {
		return out, err
	}
	awarded := map[int64]bool{}
	for _, challenge := range won {
		awarded[challenge.ID] = true
		out.Finished = append(out.Finished, KidFinishedChallenge{ID: challenge.ID, Name: challenge.Name,
			Outcome: string(rewards.OutcomeCompleted), EndedOn: challenge.EndsOn, Bonus: challenge.Bonus})
	}
	for _, challenge := range challenges {
		if awarded[challenge.ID] || challenge.StartsOn.After(today) {
			continue
		}
		if challenge.Kind == rewards.ChallengeRequestsEveryMonth && !requestsOn {
			continue // an unawarded request challenge is hidden while requests are off
		}
		if len(plans) == 0 {
			if today.After(challenge.EndsOn) {
				continue
			}
		} else if calendar.MonthStart(challenge.EndsOn).Before(firstPlanMonth(plans)) {
			continue
		}
		status := challengeStatus(challenge, plans, requests, today)
		monthClosed := anyClosed && !calendar.MonthStart(challenge.EndsOn).After(lastClosed)
		if status.Outcome == rewards.OutcomeFailed || monthClosed {
			out.Finished = append(out.Finished, KidFinishedChallenge{ID: challenge.ID, Name: challenge.Name,
				Outcome: string(rewards.OutcomeFailed), EndedOn: challenge.EndsOn})
			continue
		}
		out.Open = append(out.Open, KidOpenChallenge{ID: challenge.ID, Name: challenge.Name, Description: challenge.Description,
			Kind: challenge.Kind, EndsOn: challenge.EndsOn, DaysLeft: status.DaysLeft, Current: status.Current,
			Target: status.Target, Bonus: challenge.Bonus})
	}
	slices.SortFunc(out.Finished, func(a, b KidFinishedChallenge) int {
		if a.EndedOn != b.EndedOn {
			if a.EndedOn.After(b.EndedOn) {
				return -1
			}
			return 1
		}
		return int(b.ID - a.ID)
	})
	return out, nil
}

// achievements lists every earned achievement and the unearned ones that are active and not hidden.
// A hidden achievement the kid has not earned is left out entirely.
// firstPlanMonth is the month the kid's earliest plan opened in; plans must not be empty.
func firstPlanMonth(plans []rewards.Plan) calendar.Date {
	first := calendar.MonthStart(plans[0].OpenedOn)
	for _, plan := range plans {
		if opened := calendar.MonthStart(plan.OpenedOn); opened.Before(first) {
			first = opened
		}
	}
	return first
}

func (v *RewardViews) achievements(ctx context.Context, q Querier, kidID int64, plans []rewards.Plan, requests []rewards.Request,
	requestsOn bool, awards []Award, today calendar.Date) ([]KidAchievement, error) {
	active, err := store.ActiveAchievements(ctx, q)
	if err != nil {
		return nil, err
	}
	// Earned achievements stay visible even when they were switched off or deleted afterwards.
	earnedAll, err := store.EarnedAchievements(ctx, q, kidID)
	if err != nil {
		return nil, err
	}
	all := slices.Concat(active, earnedAll)
	slices.SortFunc(all, func(a, b Achievement) int { return int(a.ID - b.ID) })
	all = slices.CompactFunc(all, func(a, b Achievement) bool { return a.ID == b.ID })
	earnedOn := map[int64]calendar.Date{}
	for _, award := range awards {
		if award.SourceKind == "achievement" && award.AchievementID != nil {
			earnedOn[*award.AchievementID] = award.EarnedOn
		}
	}
	streakCompletions, err := store.StreakCompletionsByRule(ctx, q, kidID)
	if err != nil {
		return nil, err
	}
	challengesCompleted, err := store.ChallengeAwardCount(ctx, q, kidID)
	if err != nil {
		return nil, err
	}
	out := []KidAchievement{}
	for _, achievement := range all {
		date, earned := earnedOn[achievement.ID]
		if !earned && (achievement.Hidden || !achievement.Active) {
			continue
		}
		if !earned && !requestsOn && isRequestAchievement(achievement.Kind) {
			continue // an unearned request achievement is hidden while requests are off
		}
		counts := rewards.Counts{ChallengesCompleted: challengesCompleted, Requests: requests}
		if achievement.StreakRuleID != nil {
			counts.StreakCompletions = streakCompletions[*achievement.StreakRuleID]
		}
		current, target := rewards.AchievementProgress(toRewardAchievement(achievement), plans, counts, today)
		item := KidAchievement{ID: achievement.ID, Name: achievement.Name, Description: achievement.Description,
			Icon: achievement.Icon, Kind: achievement.Kind, Earned: earned, Current: min(current, target), Target: target, Bonus: achievement.Bonus}
		if earned {
			item.EarnedOn, item.Current = &date, target
		}
		out = append(out, item)
	}
	return out, nil
}

func kidAwards(awards []Award) []KidAward {
	out := make([]KidAward, 0, len(awards))
	for _, award := range awards {
		out = append(out, KidAward{ID: award.ID, Title: award.Title, SourceKind: award.SourceKind,
			SourceID: awardSourceID(award), EarnedOn: award.EarnedOn,
			Bonus: award.Bonus, BonusStatus: kidBonusStatus(award.Status), BonusReversed: award.BonusReversed})
	}
	return out
}

// awardSourceID is the id of the rule, challenge or achievement behind an award, 0 when there is none.
func awardSourceID(award Award) int64 {
	switch {
	case award.StreakRuleID != nil:
		return *award.StreakRuleID
	case award.ChallengeID != nil:
		return *award.ChallengeID
	case award.AchievementID != nil:
		return *award.AchievementID
	}
	return 0
}

// kidBonusStatus maps an award status to what a kid is told. A due bonus is about to be paid, so it
// reads as waiting, like both waiting reasons.
func kidBonusStatus(status string) string {
	switch status {
	case store.AwardPaid:
		return bonusStatusPaid
	case store.AwardWaiting, store.AwardDue:
		return bonusStatusWaiting
	case store.AwardDeclined:
		return bonusStatusDeclined
	}
	return bonusStatusNone
}
