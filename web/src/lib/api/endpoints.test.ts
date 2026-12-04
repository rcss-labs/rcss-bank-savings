import { describe, expect, it } from 'vitest';
import { mockApi } from '../../test/mockApi';
import * as api from './endpoints';

const policy = {
  min_length: 8,
  require_lower: true,
  require_upper: false,
  require_digit: true,
  require_symbol: false,
  allow_username: false,
  expiry_days: 0,
  max_failed_attempts: 5,
  lock_minutes: 15,
};
const terms = {
  accepts_pocket_money: true,
  accepts_external: false,
  accepts_rollover: false,
  bonus_rate_bp: 0,
  bonus_months: 0,
  base_rate_bp: 400,
  term_months: 12,
  monthly_cap_agorot: null,
  total_cap_agorot: null,
  withdrawal_rule: 'locked' as const,
  penalty_months: 0,
  tax_rate_bp: 0,
  is_goal: false,
};
const key = 'key-1';

type Case = [string, () => Promise<unknown>, string, string, string, unknown];

const cases: Case[] = [
  [
    'login',
    () => api.login({ username: 'a', password: 'b' }),
    'POST',
    '/api/v1/auth/login',
    '',
    { username: 'a', password: 'b' },
  ],
  ['logout', () => api.logout(), 'POST', '/api/v1/auth/logout', '', {}],
  ['getMe', () => api.getMe(), 'GET', '/api/v1/auth/me', '', undefined],
  [
    'changeOwnPassword',
    () => api.changeOwnPassword({ current_password: 'a', new_password: 'b' }),
    'POST',
    '/api/v1/me/password',
    '',
    { current_password: 'a', new_password: 'b' },
  ],
  ['setOwnLanguage', () => api.setOwnLanguage('he'), 'PATCH', '/api/v1/me', '', { language: 'he' }],
  ['getOwnPolicy', () => api.getOwnPolicy(), 'GET', '/api/v1/security/password-policy', '', undefined],
  ['listPolicies', () => api.listPolicies(), 'GET', '/api/v1/security/password-policies', '', undefined],
  [
    'savePolicy',
    () => api.savePolicy('kid', policy),
    'PUT',
    '/api/v1/security/password-policies/kid',
    '',
    policy,
  ],
  ['listUsers', () => api.listUsers(), 'GET', '/api/v1/users', '', undefined],
  [
    'createUser',
    () => api.createUser({ role: 'kid', username: 'u', display_name: 'U', password: 'p' }),
    'POST',
    '/api/v1/users',
    '',
    { role: 'kid', username: 'u', display_name: 'U', password: 'p' },
  ],
  [
    'updateUser',
    () => api.updateUser(4, { active: false }),
    'PATCH',
    '/api/v1/users/4',
    '',
    { active: false },
  ],
  [
    'resetPassword',
    () => api.resetPassword(4, 'pw'),
    'POST',
    '/api/v1/users/4/password',
    '',
    { password: 'pw' },
  ],
  ['listPlanTypes', () => api.listPlanTypes(), 'GET', '/api/v1/plan-types', '', undefined],
  ['getPlanType', () => api.getPlanType(2), 'GET', '/api/v1/plan-types/2', '', undefined],
  [
    'createPlanType',
    () => api.createPlanType({ name: 'n', description: 'd', ...terms }),
    'POST',
    '/api/v1/plan-types',
    '',
    { name: 'n', description: 'd', ...terms },
  ],
  [
    'updatePlanType',
    () => api.updatePlanType(2, { monthly_cap_agorot: null }),
    'PATCH',
    '/api/v1/plan-types/2',
    '',
    { monthly_cap_agorot: null },
  ],
  ['listPlans', () => api.listPlans(), 'GET', '/api/v1/plans', '', undefined],
  ['listPlans(kidId)', () => api.listPlans(3), 'GET', '/api/v1/plans', 'kid_id=3', undefined],
  ['getPlan', () => api.getPlan(9), 'GET', '/api/v1/plans/9', '', undefined],
  [
    'openPlan',
    () => api.openPlan({ kid_id: 1, plan_type_id: 2, name: 'Bike' }, key),
    'POST',
    '/api/v1/plans',
    '',
    { kid_id: 1, plan_type_id: 2, name: 'Bike' },
  ],
  ['updatePlan', () => api.updatePlan(9, { name: 'New' }), 'PATCH', '/api/v1/plans/9', '', { name: 'New' }],
  ['getSummary', () => api.getSummary(9), 'GET', '/api/v1/plans/9/summary', '', undefined],
  ['listEntries', () => api.listEntries(9), 'GET', '/api/v1/plans/9/entries', '', undefined],
  ['getSeries', () => api.getSeries(9), 'GET', '/api/v1/plans/9/series', '', undefined],
  ['getHome', () => api.getHome(), 'GET', '/api/v1/home', '', undefined],
  ['getKidHome', () => api.getKidHome(3), 'GET', '/api/v1/kids/3/home', '', undefined],
  ['getOverview', () => api.getOverview(), 'GET', '/api/v1/overview', '', undefined],
  ['getLiability', () => api.getLiability(), 'GET', '/api/v1/liability', '', undefined],
  [
    'deposit',
    () => api.deposit(9, { amount_agorot: 100, source: 'external', note: '' }, { idempotencyKey: key }),
    'POST',
    '/api/v1/plans/9/deposits',
    '',
    { amount_agorot: 100, source: 'external', note: '' },
  ],
  [
    'withdraw',
    () => api.withdraw(9, { amount_agorot: 100, note: '' }, { idempotencyKey: key }),
    'POST',
    '/api/v1/plans/9/withdrawals',
    '',
    { amount_agorot: 100, note: '' },
  ],
  [
    'payOut',
    () => api.payOut(9, { amount_agorot: 100, note: '' }, { idempotencyKey: key }),
    'POST',
    '/api/v1/plans/9/payouts',
    '',
    { amount_agorot: 100, note: '' },
  ],
  [
    'rollOver',
    () =>
      api.rollOver(
        9,
        { target_plan_id: 2, amount_agorot: 100, charge_tax: true, note: '' },
        { idempotencyKey: key },
      ),
    'POST',
    '/api/v1/plans/9/rollovers',
    '',
    { target_plan_id: 2, amount_agorot: 100, charge_tax: true, note: '' },
  ],
  [
    'reverse',
    () => api.reverse(77, { note: 'oops' }, { idempotencyKey: key }),
    'POST',
    '/api/v1/entries/77/reversal',
    '',
    { note: 'oops' },
  ],
  [
    'deposit dry run',
    () => api.deposit(9, { amount_agorot: 100, source: 'external', note: '' }, { dryRun: true }),
    'POST',
    '/api/v1/plans/9/deposits',
    'dry_run=true',
    { amount_agorot: 100, source: 'external', note: '' },
  ],
];

describe('endpoints', () => {
  it.each(cases)('%s sends the right request', async (_name, call, method, path, query, body) => {
    const mock = mockApi({ [`${method} ${path}`]: { body: {} } });
    await call();
    expect(mock.calls).toHaveLength(1);
    expect(mock.calls[0]).toMatchObject({ method, path, query, body });
  });

  it('real money calls carry the idempotency key, openPlan too', async () => {
    const mock = mockApi({
      'POST /api/v1/plans/9/withdrawals': { body: {} },
      'POST /api/v1/plans': { body: {} },
    });
    await api.withdraw(9, { amount_agorot: 1, note: '' }, { idempotencyKey: key });
    await api.openPlan({ kid_id: 1, plan_type_id: 2, name: 'x' }, key);
    expect(mock.calls.map((c) => c.headers['idempotency-key'])).toEqual([key, key]);
  });
});
