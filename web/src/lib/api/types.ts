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
  tax_rate_bp: number;
  net_if_ended_today: number;
  goal_name?: string;
  goal_amount?: number;
  goal_remaining?: number;
  goal_reached?: boolean;
};

export type Home = { total_saved: number; total_interest_earned: number; plans: HomePlan[] };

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
};

export type PlanSummary = {
  plan_id: number;
  status: PlanStatus;
  today: string;
  balance_agorot: number;
  deposits_total_agorot: number;
  profit_agorot: number;
  interest_earned_agorot: number;
  current_rate_bp: number;
  net_if_ended_today_agorot: number;
  earliest_deposit_date: string;
  monthly_cap_remaining_agorot: number | null;
  total_cap_remaining_agorot: number | null;
  goal_remaining_agorot: number | null;
  goal_reached: boolean | null;
};
