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
const bankSettings = {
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
  forecast_extra_agorot: 5000,
};
const kidSettings = {
  streaks: true,
  challenges: false,
  achievements: true,
  forecast: true,
  simulator: true,
  earnings: true,
  recap: true,
  requests: true,
  monthly_bonus_limit_agorot: 2000,
};
const streakRule = {
  name: 'Saver',
  applies_to_all: true,
  kid_ids: [],
  amount_agorot: 5000,
  months: 3,
  bonus_agorot: 1000,
  repeats: false,
};
const challenge = {
  name: 'Save 100',
  description: '',
  applies_to_all: true,
  kid_ids: [],
  starts_on: '2026-06-01',
  ends_on: '2026-06-30',
  kind: 'deposit_total' as const,
  amount_agorot: 10000,
  source: null,
  condition_plan_id: null,
  bonus_agorot: 500,
  bonus_plan_id: null,
};
const achievement = {
  name: 'Star saver',
  description: '',
  icon: 'star' as const,
  kind: 'parent_awarded' as const,
  threshold_agorot: null,
  multiple_percent: null,
  target_count: null,
  streak_rule_id: null,
  bonus_agorot: 0,
  hidden: false,
};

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
  [
    'setPlanEmblem',
    () => api.setPlanEmblem(7, 'rocket'),
    'PUT',
    '/api/v1/plans/7/emblem',
    '',
    { emblem: 'rocket' },
  ],
  [
    'setPlanEmblem(null)',
    () => api.setPlanEmblem(7, null),
    'PUT',
    '/api/v1/plans/7/emblem',
    '',
    { emblem: null },
  ],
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
  // Rewards
  ['getRewardSettings', () => api.getRewardSettings(), 'GET', '/api/v1/rewards/settings', '', undefined],
  [
    'saveBankRewardSettings',
    () => api.saveBankRewardSettings(bankSettings),
    'PUT',
    '/api/v1/rewards/settings',
    '',
    bankSettings,
  ],
  [
    'saveKidRewardSettings',
    () => api.saveKidRewardSettings(3, kidSettings),
    'PUT',
    '/api/v1/rewards/settings/kids/3',
    '',
    kidSettings,
  ],
  ['listStreakRules', () => api.listStreakRules(), 'GET', '/api/v1/rewards/streak-rules', '', undefined],
  [
    'createStreakRule',
    () => api.createStreakRule(streakRule, key),
    'POST',
    '/api/v1/rewards/streak-rules',
    '',
    streakRule,
  ],
  [
    'updateStreakRule',
    () => api.updateStreakRule(5, { active: false }),
    'PATCH',
    '/api/v1/rewards/streak-rules/5',
    '',
    { active: false },
  ],
  ['deleteStreakRule', () => api.deleteStreakRule(5), 'DELETE', '/api/v1/rewards/streak-rules/5', '', {}],
  ['listChallenges', () => api.listChallenges(), 'GET', '/api/v1/rewards/challenges', '', undefined],
  [
    'createChallenge',
    () => api.createChallenge(challenge, key),
    'POST',
    '/api/v1/rewards/challenges',
    '',
    challenge,
  ],
  [
    'updateChallenge',
    () => api.updateChallenge(6, { bonus_agorot: 500 }),
    'PATCH',
    '/api/v1/rewards/challenges/6',
    '',
    { bonus_agorot: 500 },
  ],
  ['deleteChallenge', () => api.deleteChallenge(6), 'DELETE', '/api/v1/rewards/challenges/6', '', {}],
  [
    'markChallengeCompleted',
    () => api.markChallengeCompleted(6, 3),
    'POST',
    '/api/v1/rewards/challenges/6/completions',
    '',
    { kid_id: 3 },
  ],
  ['listAchievements', () => api.listAchievements(), 'GET', '/api/v1/rewards/achievements', '', undefined],
  [
    'createAchievement',
    () => api.createAchievement(achievement),
    'POST',
    '/api/v1/rewards/achievements',
    '',
    achievement,
  ],
  [
    'updateAchievement',
    () => api.updateAchievement(7, { hidden: true }),
    'PATCH',
    '/api/v1/rewards/achievements/7',
    '',
    { hidden: true },
  ],
  ['deleteAchievement', () => api.deleteAchievement(7), 'DELETE', '/api/v1/rewards/achievements/7', '', {}],
  [
    'grantAchievement',
    () => api.grantAchievement(7, 3),
    'POST',
    '/api/v1/rewards/achievements/7/grants',
    '',
    { kid_id: 3 },
  ],
  ['listIcons', () => api.listIcons(), 'GET', '/api/v1/rewards/icons', '', undefined],
  ['listAwards', () => api.listAwards(), 'GET', '/api/v1/rewards/awards', '', undefined],
  [
    'listAwards(filter)',
    () => api.listAwards({ status: 'waiting', kidId: 3 }),
    'GET',
    '/api/v1/rewards/awards',
    'status=waiting&kid_id=3',
    undefined,
  ],
  ['approveAward', () => api.approveAward(8), 'POST', '/api/v1/rewards/awards/8/approve', '', {}],
  [
    'approveAward(planId)',
    () => api.approveAward(8, 9),
    'POST',
    '/api/v1/rewards/awards/8/approve',
    '',
    { plan_id: 9 },
  ],
  ['declineAward', () => api.declineAward(8), 'POST', '/api/v1/rewards/awards/8/decline', '', {}],
  [
    'recordBonus',
    () => api.recordBonus(9, { amount_agorot: 500, note: 'well done' }, { idempotencyKey: key }),
    'POST',
    '/api/v1/plans/9/bonuses',
    '',
    { amount_agorot: 500, note: 'well done' },
  ],
  [
    'recordBonus dry run',
    () => api.recordBonus(9, { amount_agorot: 500, note: 'well done' }, { dryRun: true }),
    'POST',
    '/api/v1/plans/9/bonuses',
    'dry_run=true',
    { amount_agorot: 500, note: 'well done' },
  ],
  ['getKidRewards', () => api.getKidRewards(3), 'GET', '/api/v1/kids/3/rewards', '', undefined],
  ['listRecaps', () => api.listRecaps(3), 'GET', '/api/v1/kids/3/recaps', '', undefined],
  [
    'markRecapSeen',
    () => api.markRecapSeen(3, '2026-06'),
    'POST',
    '/api/v1/kids/3/recaps/2026-06/seen',
    '',
    {},
  ],
  ['getForecast', () => api.getForecast(9), 'GET', '/api/v1/plans/9/forecast', '', undefined],
  [
    'getSimulation',
    () => api.getSimulation(9, 25000, 12),
    'GET',
    '/api/v1/plans/9/simulation',
    'monthly_deposit_agorot=25000&months=12',
    undefined,
  ],
  ['getEarnings', () => api.getEarnings(3), 'GET', '/api/v1/kids/3/earnings', '', undefined],
  [
    'createDepositRequest',
    () =>
      api.createDepositRequest(
        { plan_id: 9, amount_agorot: 2000, source: 'pocket_money', note: 'for the bike' },
        key,
      ),
    'POST',
    '/api/v1/deposit-requests',
    '',
    { plan_id: 9, amount_agorot: 2000, source: 'pocket_money', note: 'for the bike' },
  ],
  [
    'cancelDepositRequest',
    () => api.cancelDepositRequest(5),
    'POST',
    '/api/v1/deposit-requests/5/cancel',
    '',
    {},
  ],
  [
    'listKidDepositRequests',
    () => api.listKidDepositRequests(3),
    'GET',
    '/api/v1/kids/3/deposit-requests',
    '',
    undefined,
  ],
  [
    'listKidDepositRequests(filter)',
    () => api.listKidDepositRequests(3, { status: 'pending', planId: 9 }),
    'GET',
    '/api/v1/kids/3/deposit-requests',
    'status=pending&plan_id=9',
    undefined,
  ],
  ['listDepositRequests', () => api.listDepositRequests(), 'GET', '/api/v1/deposit-requests', '', undefined],
  [
    'listDepositRequests(filter)',
    () => api.listDepositRequests({ status: 'pending', kidId: 3, planId: 9 }),
    'GET',
    '/api/v1/deposit-requests',
    'status=pending&kid_id=3&plan_id=9',
    undefined,
  ],
  [
    'declineDepositRequest',
    () => api.declineDepositRequest(5, 'wrong amount'),
    'POST',
    '/api/v1/deposit-requests/5/decline',
    '',
    { reason: 'wrong amount' },
  ],
  [
    'getRequestOptions',
    () => api.getRequestOptions(9),
    'GET',
    '/api/v1/plans/9/deposit-request-options',
    '',
    undefined,
  ],
  ['getReminder', () => api.getReminder(3), 'GET', '/api/v1/kids/3/reminder', '', undefined],
];

describe('endpoints', () => {
  it.each(cases)('%s sends the right request', async (_name, call, method, path, query, body) => {
    const mock = mockApi({ [`${method} ${path}`]: { body: {} } });
    await call();
    expect(mock.calls).toHaveLength(1);
    expect(mock.calls[0]).toMatchObject({ method, path, query, body });
  });

  it('createAchievement and grantAchievement send the key only when given', async () => {
    const mock = mockApi({
      'POST /api/v1/rewards/achievements': { body: {} },
      'POST /api/v1/rewards/achievements/7/grants': { body: {} },
    });
    await api.createAchievement(achievement, key);
    await api.createAchievement(achievement);
    await api.grantAchievement(7, 3, key);
    await api.grantAchievement(7, 3);
    expect(mock.calls.map((c) => c.headers['idempotency-key'])).toEqual([key, undefined, key, undefined]);
  });

  it('getSimulation sends both numbers as query values', async () => {
    const mock = mockApi({ 'GET /api/v1/plans/9/simulation': { body: {} } });
    await api.getSimulation(9, 0, 6);
    expect(mock.calls[0]?.query).toBe('monthly_deposit_agorot=0&months=6');
  });

  it('recordBonus sends the key on a real call and none on a dry run', async () => {
    const mock = mockApi({ 'POST /api/v1/plans/9/bonuses': { body: {} } });
    await api.recordBonus(9, { amount_agorot: 1, note: '' }, { idempotencyKey: key });
    await api.recordBonus(9, { amount_agorot: 1, note: '' }, { dryRun: true });
    expect(mock.calls.map((c) => c.headers['idempotency-key'])).toEqual([key, undefined]);
    expect(mock.calls.map((c) => c.query)).toEqual(['', 'dry_run=true']);
  });

  it('approveDepositRequest sends a dry run without a key, and the key otherwise, never an amount', async () => {
    const mock = mockApi({ 'POST /api/v1/deposit-requests/5/approve': { body: {} } });
    await api.approveDepositRequest(5, { dryRun: true });
    await api.approveDepositRequest(5, { idempotencyKey: key });
    expect(mock.calls.map((c) => c.headers['idempotency-key'])).toEqual([undefined, key]);
    expect(mock.calls.map((c) => c.query)).toEqual(['dry_run=true', '']);
    expect(mock.calls.map((c) => c.body)).toEqual([{}, {}]);
  });

  it('createDepositRequest sends the key', async () => {
    const mock = mockApi({ 'POST /api/v1/deposit-requests': { body: {} } });
    await api.createDepositRequest({ plan_id: 9, amount_agorot: 1, source: 'external', note: '' }, key);
    expect(mock.calls[0]?.headers['idempotency-key']).toBe(key);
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
