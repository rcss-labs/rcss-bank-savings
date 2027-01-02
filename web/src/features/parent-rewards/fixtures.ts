import type { Award, BankRewardSettings, Plan, RewardSettings, User } from '@/lib/api';

export const NOA: User = {
  id: 2,
  role: 'kid',
  username: 'noa',
  display_name: 'Noa',
  language: 'en',
  pocket_money_agorot: 0,
  min_saving_agorot: 0,
  active: true,
  must_change_password: false,
};

export const AMIT: User = { ...NOA, id: 3, username: 'amit', display_name: 'Amit' };

export const YUVAL: User = { ...NOA, id: 4, username: 'yuval', display_name: 'Yuval', active: false };

export function award(overrides: Pick<Award, 'id' | 'kid_id'> & Partial<Award>): Award {
  return {
    source_kind: 'streak',
    streak_rule_id: null,
    challenge_id: null,
    achievement_id: null,
    title: 'Saver',
    period_month: null,
    recap_month: '2026-11',
    earned_on: '2026-11-18',
    bonus_agorot: 2000,
    status: 'waiting',
    waiting_reason: 'monthly_limit',
    target_plan_id: null,
    suggested_plan_id: null,
    ledger_entry_id: null,
    bonus_reversed: false,
    decided_by: null,
    decided_at: null,
    ...overrides,
  };
}

export const bankSettings: BankRewardSettings = {
  streaks: true,
  challenges: true,
  achievements: true,
  forecast: true,
  simulator: true,
  earnings: true,
  recap: true,
  requests: true,
  reminder_start_day: 15,
  default_monthly_bonus_limit_agorot: 5000,
  forecast_window_months: 3,
  forecast_extra_agorot: 1000,
};

export function rewardSettings(
  kids: { kid_id: number; monthly_bonus_limit_agorot: number }[],
): RewardSettings {
  return {
    bank: bankSettings,
    kids: kids.map((kid) => ({
      ...kid,
      streaks: true,
      challenges: true,
      achievements: true,
      forecast: true,
      simulator: true,
      earnings: true,
      recap: true,
      requests: true,
    })),
  };
}

export function plan(overrides: Pick<Plan, 'id' | 'kid_id' | 'name'> & Partial<Plan>): Plan {
  return {
    plan_type_id: 1,
    goal_name: null,
    goal_amount_agorot: null,
    emblem: null,
    opened_on: '2026-01-01',
    bonus_until: '2026-12-31',
    matures_on: '2027-12-31',
    status: 'active',
    accepts_pocket_money: true,
    accepts_external: true,
    accepts_rollover: false,
    bonus_rate_bp: 0,
    bonus_months: 0,
    base_rate_bp: 400,
    term_months: 12,
    monthly_cap_agorot: null,
    total_cap_agorot: null,
    withdrawal_rule: 'penalty',
    penalty_months: 2,
    tax_rate_bp: 1000,
    is_goal: false,
    ...overrides,
  };
}
