import type { DepositResult, Plan, PlanSummary, TakeOutResult } from '@/lib/api';

export const planFixture: Plan = {
  id: 7,
  kid_id: 2,
  plan_type_id: 1,
  name: 'Bike',
  goal_name: null,
  goal_amount_agorot: null,
  emblem: null,
  opened_on: '2026-09-01',
  bonus_until: '2027-03-01',
  matures_on: '2027-09-01',
  status: 'active',
  accepts_pocket_money: true,
  accepts_external: true,
  accepts_rollover: false,
  bonus_rate_bp: 200,
  bonus_months: 6,
  base_rate_bp: 400,
  term_months: 12,
  monthly_cap_agorot: 20000,
  total_cap_agorot: 150000,
  withdrawal_rule: 'penalty',
  penalty_months: 2,
  tax_rate_bp: 2500,
  is_goal: false,
};

export const summaryFixture: PlanSummary = {
  plan_id: 7,
  status: 'active',
  today: '2026-12-04',
  balance_agorot: 100000,
  deposits_total_agorot: 90000,
  profit_agorot: 10000,
  interest_earned_agorot: 10000,
  bonuses_earned_agorot: 0,
  current_rate_bp: 600,
  net_if_ended_today_agorot: 97500,
  earliest_deposit_date: '2026-12-01',
  monthly_cap_remaining_agorot: 12000,
  total_cap_remaining_agorot: 119800,
  goal_remaining_agorot: null,
  goal_reached: null,
};

export const depositResultFixture: DepositResult = {
  entry: {
    id: 0,
    plan_id: 7,
    kind: 'deposit',
    amount_agorot: 4000,
    source: 'pocket_money',
    effective_date: '2026-12-04',
    interest_month: null,
    reverses_entry_id: null,
    group_id: null,
    profit_part_agorot: null,
    tax_rate_bp: null,
    tax_waived: false,
    note: '',
    created_by: 1,
    created_at: '2026-12-04T10:00:00Z',
    reversed: false,
  },
  balance_after_agorot: 104000,
  monthly_cap_remaining_agorot: 8000,
  total_cap_remaining_agorot: 115800,
};

export const takeOutResultFixture: TakeOutResult = {
  entries: [],
  profit_part_agorot: 5000,
  penalty_agorot: 5000,
  tax_agorot: 1250,
  cash_agorot: 43750,
  balance_after_agorot: 50000,
  plan_status_after: 'active',
  rollover_deposit: null,
};

export const usersFixture = [
  { id: 2, role: 'kid', username: 'noa', display_name: 'Noa', language: 'en', active: true },
];

export const maturedPlanFixture: Plan = { ...planFixture, status: 'matured' };

/** Payout of the whole balance (1000.00) of the matured fixture plan: tax 25.00 on a profit part of 100.00. */
export const payoutResultFixture: TakeOutResult = {
  entries: [],
  profit_part_agorot: 10000,
  penalty_agorot: 0,
  tax_agorot: 2500,
  cash_agorot: 97500,
  balance_after_agorot: 0,
  plan_status_after: 'closed',
  rollover_deposit: null,
};
