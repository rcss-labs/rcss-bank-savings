import type { Emblem } from '@/art';

// Shapes of the Family Bank API. Field names are irregular on purpose (the report endpoints have no
// `_agorot` suffix); amounts are agorot, rates are basis points, dates are YYYY-MM-DD.

export type Role = 'parent' | 'kid';
export type Lang = 'he' | 'en';

export type Me = {
  id: number;
  role: Role;
  username: string;
  display_name: string;
  language: Lang;
  password_change_required: boolean;
};

export type User = {
  id: number;
  role: Role;
  username: string;
  display_name: string;
  language: Lang;
  pocket_money_agorot: number;
  min_saving_agorot: number;
  active: boolean;
  must_change_password: boolean;
};

export type Policy = {
  role: Role;
  min_length: number;
  require_lower: boolean;
  require_upper: boolean;
  require_digit: boolean;
  require_symbol: boolean;
  allow_username: boolean;
  expiry_days: number;
  max_failed_attempts: number;
  lock_minutes: number;
};

export type PolicyRule = 'min_length' | 'lower' | 'upper' | 'digit' | 'symbol' | 'contains_username';
export type WithdrawalRule = 'locked' | 'penalty' | 'free';

export type Terms = {
  accepts_pocket_money: boolean;
  accepts_external: boolean;
  accepts_rollover: boolean;
  bonus_rate_bp: number;
  bonus_months: number;
  base_rate_bp: number;
  term_months: number;
  monthly_cap_agorot: number | null;
  total_cap_agorot: number | null;
  withdrawal_rule: WithdrawalRule;
  penalty_months: number;
  tax_rate_bp: number;
  is_goal: boolean;
};

export type PlanType = { id: number; name: string; description: string; offered: boolean } & Terms;

export type PlanStatus = 'active' | 'matured' | 'closed';

export type Plan = {
  id: number;
  kid_id: number;
  plan_type_id: number;
  name: string;
  goal_name: string | null;
  goal_amount_agorot: number | null;
  emblem: Emblem | null;
  opened_on: string;
  bonus_until: string;
  matures_on: string;
  status: PlanStatus;
} & Terms;

export type EntryKind =
  | 'deposit'
  | 'interest'
  | 'bonus'
  | 'withdrawal'
  | 'penalty'
  | 'tax'
  | 'payout'
  | 'reversal';
export type Source = 'pocket_money' | 'external' | 'rollover';

export type Entry = {
  id: number; // 0 on a dry run
  plan_id: number;
  kind: EntryKind;
  amount_agorot: number;
  source: Source | null;
  effective_date: string;
  interest_month: string | null;
  reverses_entry_id: number | null;
  group_id: string | null;
  profit_part_agorot: number | null;
  tax_rate_bp: number | null;
  tax_waived: boolean;
  note: string;
  created_by: number | null;
  created_at: string;
  reversed: boolean;
};

export type DepositResult = {
  entry: Entry;
  balance_after_agorot: number;
  monthly_cap_remaining_agorot: number | null;
  total_cap_remaining_agorot: number | null;
};

export type TakeOutResult = {
  entries: Entry[];
  profit_part_agorot: number;
  penalty_agorot: number;
  tax_agorot: number;
  cash_agorot: number;
  balance_after_agorot: number;
  plan_status_after: PlanStatus;
  rollover_deposit: Entry | null;
};

export type HomePlan = {
  plan_id: number;
  name: string;
  balance: number;
  current_rate_bp: number;
  matures_on: string;
  status: PlanStatus;
  emblem: Emblem | null;
  tax_rate_bp: number;
  net_if_ended_today: number;
  goal_name?: string;
  goal_amount?: number;
  goal_remaining?: number;
  goal_reached?: boolean;
};

export type Home = {
  total_saved: number;
  /** Interest only; bonuses are counted in total_bonuses_earned. */
  total_interest_earned: number;
  total_bonuses_earned: number;
  plans: HomePlan[];
};

export type Point = { date: string; balance: number };
export type Series = { history: Point[]; projection: Point[] }; // projection[0] is today

export type OverviewKid = {
  kid_id: number;
  display_name: string;
  total_saved: number;
  pocket_money_deposited: number;
  min_saving: number;
  shortfall: boolean;
  matured: { plan_id: number; name: string; balance: number; matures_on: string }[];
  awards_waiting: AwardWaiting[];
  /** Active kid with requests on, past the reminder start day, who has not asked yet this month. */
  hasnt_asked: boolean;
};
export type Overview = { kids: OverviewKid[] };

export type LiabilityFigures = {
  owed_now: number;
  owed_now_after_tax: number;
  at_maturity_no_deposits: number;
  at_maturity_no_deposits_after_tax: number;
  at_maturity_with_deposits: number;
  at_maturity_with_deposits_after_tax: number;
  no_monthly_cap: boolean;
};
export type Liability = {
  plans: ({ plan_id: number; kid_id: number; kid_name: string; name: string } & LiabilityFigures)[];
  totals: LiabilityFigures;
  bonuses: LiabilityBonuses;
};

export type PlanSummary = {
  plan_id: number;
  status: PlanStatus;
  today: string;
  balance_agorot: number;
  deposits_total_agorot: number;
  profit_agorot: number;
  /** Interest only; bonuses are counted in bonuses_earned_agorot. */
  interest_earned_agorot: number;
  bonuses_earned_agorot: number;
  current_rate_bp: number;
  net_if_ended_today_agorot: number;
  earliest_deposit_date: string;
  monthly_cap_remaining_agorot: number | null;
  total_cap_remaining_agorot: number | null;
  goal_remaining_agorot: number | null;
  goal_reached: boolean | null;
};

// Rewards (plan 3). Amounts are agorot; dates are YYYY-MM-DD; recap months are `YYYY-MM-01` in
// responses and `YYYY-MM` in the path of the seen call.

export type Features = {
  streaks: boolean;
  challenges: boolean;
  achievements: boolean;
  forecast: boolean;
  simulator: boolean;
  earnings: boolean;
  recap: boolean;
  requests: boolean;
};
export type FeatureName = keyof Features;

export type BankRewardSettings = Features & {
  default_monthly_bonus_limit_agorot: number;
  forecast_window_months: number;
  forecast_extra_agorot: number;
  /** The day of the month the reminder starts, 1 to 28. */
  reminder_start_day: number;
};
export type KidRewardSettings = Features & { kid_id: number; monthly_bonus_limit_agorot: number };
export type RewardSettings = { bank: BankRewardSettings; kids: KidRewardSettings[] };

export type StreakRule = {
  id: number;
  name: string;
  applies_to_all: boolean;
  kid_ids: number[];
  amount_agorot: number;
  months: number;
  bonus_agorot: number;
  repeats: boolean;
  active: boolean;
  counts_from: string;
  below_minimum_kid_ids: number[];
};

export type ChallengeKind =
  | 'deposit_total'
  | 'no_withdrawals'
  | 'goal_reached'
  | 'balance_at_least'
  | 'parent_decides'
  | 'requests_every_month';

export type Challenge = {
  id: number;
  name: string;
  description: string;
  applies_to_all: boolean;
  kid_ids: number[];
  starts_on: string;
  ends_on: string;
  kind: ChallengeKind;
  amount_agorot: number | null;
  source: 'pocket_money' | 'external' | null;
  condition_plan_id: number | null;
  bonus_agorot: number;
  bonus_plan_id: number | null;
  /** Last day of the month a request counts as on time (1 to 28); only for requests_every_month. */
  day_of_month: number | null;
  active: boolean;
};

export type AchievementKind =
  | 'interest_total'
  | 'balance_multiple'
  | 'plans_held_to_end'
  | 'goals_reached'
  | 'streak_completed'
  | 'challenges_completed'
  | 'parent_awarded'
  | 'requests_deposited'
  | 'requests_on_time';

export type IconId =
  | 'sprout'
  | 'coins'
  | 'piggy-bank'
  | 'rocket'
  | 'flag'
  | 'target'
  | 'flame'
  | 'trophy'
  | 'star'
  | 'medal'
  | 'gem'
  | 'mountain'
  | 'calendar'
  | 'lock'
  | 'gift'
  | 'crown';

export type Achievement = {
  id: number;
  name: string;
  description: string;
  icon: IconId;
  kind: AchievementKind;
  threshold_agorot: number | null;
  multiple_percent: number | null;
  target_count: number | null;
  streak_rule_id: number | null;
  /** Only for requests_on_time: the last day of the month a request counts as on time (1 to 28). */
  day_of_month: number | null;
  bonus_agorot: number;
  hidden: boolean;
  active: boolean;
};

export type AwardStatus = 'no_bonus' | 'due' | 'waiting' | 'paid' | 'declined';
export type WaitingReason = 'monthly_limit' | 'no_plan';
/** What a kid sees of an award's bonus (the server folds due into waiting). */
export type KidBonusStatus = 'paid' | 'waiting' | 'declined' | 'none';
export type AwardSourceKind = 'streak' | 'challenge' | 'achievement' | 'manual';

export type Award = {
  id: number;
  kid_id: number;
  source_kind: AwardSourceKind;
  streak_rule_id: number | null;
  challenge_id: number | null;
  achievement_id: number | null;
  title: string;
  period_month: string | null;
  recap_month: string;
  earned_on: string;
  bonus_agorot: number;
  status: AwardStatus;
  waiting_reason: WaitingReason | null;
  target_plan_id: number | null;
  suggested_plan_id: number | null;
  ledger_entry_id: number | null;
  bonus_reversed: boolean;
  decided_by: number | null;
  decided_at: string | null;
};

export type ManualBonusResult = {
  entry: Entry; // ids are 0 on a dry run
  award: Award; // ids are 0 on a dry run
  balance_after_agorot: number;
};

export type StreakView = {
  rule_id: number;
  name: string;
  amount_agorot: number;
  months: number;
  bonus_agorot: number;
  run: number;
  completions: number;
  /** False for a one-time rule: with completions above 0 it is finished for this kid. */
  repeats: boolean;
  month_so_far_agorot: number;
  needed_agorot: number;
};
export type ChallengeView = {
  open: {
    id: number;
    name: string;
    description: string;
    kind: ChallengeKind;
    ends_on: string;
    days_left: number;
    current_agorot: number;
    target_agorot: number;
    bonus_agorot: number;
  }[];
  finished: {
    id: number;
    name: string;
    outcome: 'completed' | 'failed';
    ended_on: string;
    bonus_agorot: number;
  }[];
};
export type AchievementView = {
  id: number;
  name: string;
  description: string;
  icon: IconId;
  kind: AchievementKind;
  earned: boolean;
  earned_on: string | null;
  current: number;
  target: number;
  bonus_agorot: number;
};
export type KidAward = {
  id: number;
  title: string;
  source_kind: AwardSourceKind;
  /** The streak rule, challenge or achievement the award came from; 0 for a manual bonus. */
  source_id: number;
  earned_on: string;
  bonus_agorot: number;
  bonus_status: KidBonusStatus;
  bonus_reversed: boolean;
};
export type KidRewards = {
  features: Features;
  streaks: StreakView[];
  challenges: ChallengeView;
  achievements: AchievementView[];
  awards: KidAward[];
};

export type RecapItem = { id: number; name: string; icon: string; bonus_agorot: number };
export type RecapData = {
  pocket_money_deposited_agorot: number;
  other_deposited_agorot: number;
  interest_earned_agorot: number;
  bonuses_paid_agorot: number;
  streaks: {
    rule_id: number;
    name: string;
    run: number;
    months: number;
    qualified: boolean;
    completed: boolean;
  }[];
  challenges_completed: RecapItem[];
  achievements_earned: RecapItem[];
  goals: {
    plan_id: number;
    name: string;
    goal_amount_agorot: number;
    balance_agorot: number;
    remaining_agorot: number;
    reached: boolean;
  }[];
  /** Deposit requests created in the month and how many of them were deposited; older recaps lack both. */
  requests_made?: number;
  requests_deposited?: number;
};
export type Recap = { month: string; seen: boolean; data: RecapData };

export type Forecast = {
  goal_amount: number;
  average_monthly_deposit: number;
  already_reached: boolean;
  reach_date: string | null;
  extra: number;
  reach_date_with_extra: string | null;
  days_sooner: number;
  reachable_before_end: boolean;
  monthly_needed: number | null;
  window_months: number;
  matures_on: string;
  estimate: boolean;
};
export type Simulation = {
  points: Point[];
  months_used: number;
  deposits_added: number;
  interest_earned: number;
  final_balance: number;
  final_after_tax: number;
  limited_by_cap: boolean;
  max_months: number;
  monthly_cap_agorot: number | null;
  total_cap_remaining_agorot: number | null;
  tax_rate_bp: number;
};
export type Earnings = {
  interest_this_month: number;
  interest_total: number;
  interest_on_interest_total: number;
  bonuses_total: number;
  plans: {
    plan_id: number;
    name: string;
    interest_this_month: number;
    interest_total: number;
    interest_on_interest_total: number;
    bonuses_total: number;
  }[];
};

export type BonusFigures = {
  paid_total: number;
  paid_this_month: number;
  waiting: number;
  next_month_possible: number;
  next_month_automatic_max: number;
};
export type LiabilityBonuses = BonusFigures & {
  kids: ({ kid_id: number; kid_name: string; monthly_limit: number } & BonusFigures)[];
};
export type AwardWaiting = {
  award_id: number;
  title: string;
  bonus_agorot: number;
  reason: WaitingReason | '';
  suggested_plan_id: number | null;
};

// Deposit requests (plan 4). Only pocket money and external money can be asked for; rollover never.

export type RequestSource = 'pocket_money' | 'external';
export type DepositRequestStatus = 'pending' | 'deposited' | 'declined' | 'cancelled' | 'expired';

export type DepositRequest = {
  id: number;
  kid_id: number;
  kid_name: string;
  plan_id: number;
  plan_name: string;
  amount_agorot: number;
  source: RequestSource;
  note: string;
  status: DepositRequestStatus;
  created_at: string;
  /** The Jerusalem date of created_at. */
  created_on: string;
  age_days: number;
  decided_at: string | null;
  decided_by: number | null;
  decline_reason: string;
  ledger_entry_id: number | null;
  /** True when the request's deposit was reversed; the request stays deposited. */
  deposit_reversed: boolean;
  /** The last day of this month on a pending request; null otherwise. */
  approve_by: string | null;
};

export type RequestOptionsReason = '' | 'feature_disabled' | 'plan_not_active' | 'no_source';

export type RequestOptions = {
  can_ask: boolean;
  reason: RequestOptionsReason;
  sources: RequestSource[];
  /** The most that can be asked for now; null when the plan has no cap. */
  max_agorot: number | null;
  pending_agorot: number;
};

export type ReminderState = 'ask' | 'waiting' | 'plain';
export type ReminderUrgency = 'early' | 'soon' | 'last';

/** With show false the other fields are empty, zero or null. */
export type Reminder = {
  show: boolean;
  state: ReminderState | '';
  amount_agorot: number;
  urgency: ReminderUrgency | '';
  days_left: number;
  plan_id: number | null;
  source: RequestSource | '';
};
