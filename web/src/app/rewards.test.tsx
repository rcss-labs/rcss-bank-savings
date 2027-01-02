import { cleanup, screen } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { renderApp, TEST_KID, TEST_PARENT } from '@/test/render';
import { clearSlots } from './slots';

// Each registered component is replaced by a probe that prints the props it received.
vi.mock('@/features/kid-home-strip', () => ({
  default: (props: object) => <p data-testid="kid-home-strip">{JSON.stringify(props)}</p>,
}));
vi.mock('@/features/kid-plan-extras', () => ({
  default: (props: { plan: { name: string }; summary: { plan_id: number } }) => (
    <p data-testid="kid-plan-extras">{`${props.plan.name}|${props.summary.plan_id}`}</p>
  ),
}));
vi.mock('@/features/parent-reward-slots', () => ({
  OverviewAwards: (props: { overview: { kids: unknown[] } }) => (
    <p data-testid="parent-overview-extras">{`kids:${props.overview.kids.length}`}</p>
  ),
  LiabilityBonuses: (props: { liability: { totals: { owed_now: number } } }) => (
    <p data-testid="parent-liability-extras">{`owed:${props.liability.totals.owed_now}`}</p>
  ),
  RecordBonusAction: (props: { plan: { name: string }; summary: { plan_id: number } }) => (
    <p data-testid="parent-plan-actions">{`${props.plan.name}|${props.summary.plan_id}`}</p>
  ),
}));

const plan = {
  id: 4,
  kid_id: 2,
  plan_type_id: 1,
  name: 'Bike',
  goal_name: null,
  goal_amount_agorot: null,
  opened_on: '2026-01-01',
  bonus_until: '2026-03-01',
  matures_on: '2027-01-01',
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
  withdrawal_rule: 'locked',
  penalty_months: 0,
  tax_rate_bp: 0,
  is_goal: false,
};
const summary = {
  plan_id: 4,
  status: 'active',
  today: '2026-06-01',
  balance_agorot: 1000,
  deposits_total_agorot: 1000,
  profit_agorot: 0,
  interest_earned_agorot: 0,
  current_rate_bp: 400,
  net_if_ended_today_agorot: 1000,
  earliest_deposit_date: '2026-01-01',
  monthly_cap_remaining_agorot: null,
  total_cap_remaining_agorot: null,
  goal_remaining_agorot: null,
  goal_reached: null,
};
const figures = {
  owed_now: 777,
  owed_now_after_tax: 777,
  at_maturity_no_deposits: 0,
  at_maturity_no_deposits_after_tax: 0,
  at_maturity_with_deposits: 0,
  at_maturity_with_deposits_after_tax: 0,
  no_monthly_cap: false,
};
const bonuses = {
  paid_total: 0,
  paid_this_month: 0,
  waiting: 0,
  next_month_possible: 0,
  next_month_automatic_max: 0,
  kids: [],
};

// The slots register at import time, as main.tsx does.
beforeAll(async () => {
  await import('./rewards');
});
afterAll(clearSlots);

describe('reward slots', () => {
  it('each of the five slots renders its registered component with the props its screen passes', async () => {
    // kid home
    renderApp({
      path: '/',
      me: TEST_KID,
      lang: 'en',
      api: { 'GET /api/v1/home': { body: { total_saved: 0, total_interest_earned: 0, plans: [] } } },
    });
    expect((await screen.findByTestId('kid-home-strip')).textContent).toBe('{}');
    cleanup();

    // kid plan
    renderApp({
      path: '/plans/4',
      me: TEST_KID,
      lang: 'en',
      api: {
        'GET /api/v1/plans/4': { body: plan },
        'GET /api/v1/plans/4/summary': { body: summary },
        'GET /api/v1/plans/4/series': { body: { history: [], projection: [] } },
        'GET /api/v1/plans/4/entries': { body: [] },
      },
    });
    expect((await screen.findByTestId('kid-plan-extras')).textContent).toBe('Bike|4');
    cleanup();

    // parent overview
    renderApp({
      path: '/parent',
      me: TEST_PARENT,
      lang: 'en',
      api: {
        'GET /api/v1/plans': { body: [] },
        'GET /api/v1/liability': { body: { plans: [], totals: figures, bonuses } },
        'GET /api/v1/overview': {
          body: {
            kids: [
              {
                kid_id: 2,
                display_name: 'Noa',
                total_saved: 0,
                pocket_money_deposited: 0,
                hasnt_asked: false,
                min_saving: 0,
                shortfall: false,
                matured: [],
                awards_waiting: [],
              },
            ],
          },
        },
      },
    });
    expect((await screen.findByTestId('parent-overview-extras')).textContent).toBe('kids:1');
    cleanup();

    // parent liability
    renderApp({
      path: '/parent/liability',
      me: TEST_PARENT,
      lang: 'en',
      api: { 'GET /api/v1/liability': { body: { plans: [], totals: figures, bonuses } } },
    });
    expect((await screen.findByTestId('parent-liability-extras')).textContent).toBe('owed:777');
    cleanup();

    // parent plan
    renderApp({
      path: '/parent/plans/4',
      me: TEST_PARENT,
      lang: 'en',
      api: {
        'GET /api/v1/plans/4': { body: plan },
        'GET /api/v1/plans/4/summary': { body: summary },
        'GET /api/v1/plans/4/series': { body: { history: [], projection: [] } },
        'GET /api/v1/plans/4/entries': { body: [] },
        'GET /api/v1/users': { body: [] },
      },
    });
    expect((await screen.findByTestId('parent-plan-actions')).textContent).toBe('Bike|4');
  });
});
