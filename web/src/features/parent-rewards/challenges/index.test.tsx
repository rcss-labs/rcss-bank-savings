import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Challenge, ChallengeKind, Plan } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import { isolate } from '@/lib/i18n/isolate';
import { apiError, type MockApi } from '@/test/mockApi';
import { renderScreen, TEST_PARENT } from '@/test/render';
import { setViewport } from '@/test/viewport';
import { AMIT, award, bankSettings, NOA, plan, rewardSettings, YUVAL } from '../fixtures';
import Challenges from './index';
import { fullMonths } from './kinds';
import { challengesMessages } from './messages';

function challenge(overrides: Pick<Challenge, 'id' | 'name' | 'kind'> & Partial<Challenge>): Challenge {
  return {
    description: '',
    applies_to_all: true,
    kid_ids: [],
    starts_on: '2026-12-01',
    ends_on: '2099-12-31',
    amount_agorot: null,
    source: null,
    condition_plan_id: null,
    bonus_agorot: 0,
    bonus_plan_id: null,
    day_of_month: null,
    active: true,
    ...overrides,
  };
}

const bikeMoney = challenge({
  id: 1,
  name: 'Bike money',
  kind: 'deposit_total',
  applies_to_all: false,
  kid_ids: [NOA.id],
  amount_agorot: 10000,
  source: 'pocket_money',
  condition_plan_id: 5,
  bonus_agorot: 1500,
  bonus_plan_id: 5,
});
const handsOff = challenge({ id: 2, name: 'Hands off', kind: 'no_withdrawals' });
const tidyRoom = challenge({ id: 3, name: 'Tidy room', kind: 'parent_decides', bonus_agorot: 500 });
const saveFifty = challenge({
  id: 4,
  name: 'Save fifty',
  kind: 'deposit_total',
  applies_to_all: false,
  kid_ids: [NOA.id],
  amount_agorot: 5000,
  starts_on: '2020-01-01',
  ends_on: '2020-01-31',
  bonus_agorot: 1500,
});
const bikeGoal = challenge({
  id: 5,
  name: 'Bike goal',
  kind: 'goal_reached',
  applies_to_all: false,
  kid_ids: [NOA.id],
  condition_plan_id: 5,
  bonus_agorot: 2500,
  active: false,
});
const autumn = challenge({
  id: 6,
  name: 'Autumn balance',
  kind: 'balance_at_least',
  amount_agorot: 30000,
  starts_on: '2020-01-01',
  ends_on: '2020-02-01',
  bonus_agorot: 1000,
});
const oldChore = challenge({
  id: 7,
  name: 'Old chore',
  kind: 'parent_decides',
  starts_on: '2020-01-01',
  ends_on: '2020-02-01',
  bonus_agorot: 300,
});
const askMonthly = challenge({
  id: 8,
  name: 'Ask monthly',
  kind: 'requests_every_month',
  day_of_month: 22,
});
const allChallenges = [bikeMoney, handsOff, tidyRoom, saveFifty, bikeGoal, autumn, oldChore, askMonthly];

const bike: Plan = plan({ id: 5, kid_id: NOA.id, name: 'Bike', is_goal: true, goal_amount_agorot: 50000 });
const trip: Plan = plan({ id: 8, kid_id: NOA.id, name: 'Trip' });
const savings: Plan = plan({ id: 6, kid_id: AMIT.id, name: 'Savings' });

type Overrides = Record<string, unknown>;
type User = ReturnType<typeof userEvent.setup>;

function setup(overrides: Overrides = {}): { api: MockApi; user: User } {
  return renderScreen(<Challenges />, {
    path: '/parent/rewards?tab=challenges',
    lang: 'en',
    api: {
      'GET /api/v1/rewards/challenges': { body: allChallenges },
      'GET /api/v1/users': { body: [TEST_PARENT, NOA, AMIT, YUVAL] },
      'GET /api/v1/rewards/settings': {
        body: rewardSettings([
          { kid_id: NOA.id, monthly_bonus_limit_agorot: 5000 },
          { kid_id: AMIT.id, monthly_bonus_limit_agorot: 5000 },
        ]),
      },
      'GET /api/v1/plans': { body: [bike, trip, savings] },
      'GET /api/v1/rewards/awards': {
        body: [
          award({
            id: 30,
            kid_id: AMIT.id,
            source_kind: 'challenge',
            challenge_id: 3,
            earned_on: '2026-12-03',
          }),
        ],
      },
      'POST /api/v1/rewards/challenges': (request) => ({
        status: 201,
        body: { ...bikeMoney, id: 20, ...(request.body as object) },
      }),
      'PATCH /api/v1/rewards/challenges/1': (request) => ({
        body: { ...bikeMoney, ...(request.body as object) },
      }),
      'DELETE /api/v1/rewards/challenges/4': { status: 204 },
      'POST /api/v1/rewards/challenges/3/completions': (request) => ({
        status: 201,
        body: award({ id: 31, kid_id: (request.body as { kid_id: number }).kid_id, challenge_id: 3 }),
      }),
      ...overrides,
    },
  });
}

const callsTo = (api: MockApi, method: string, path: string) =>
  api.calls.filter((call) => call.method === method && call.path === path);
const table = () => screen.findByRole('table', { name: 'Challenges' });
const rowOf = async (name: RegExp) => within(await table()).getByRole('row', { name });

async function openNew(user: User) {
  await user.click(await screen.findByRole('button', { name: 'New challenge' }));
  return screen.findByRole('dialog', { name: 'New challenge' });
}

async function openEdit(user: User, name: RegExp) {
  await user.click(within(await rowOf(name)).getByRole('button', { name: 'Edit' }));
  return screen.findByRole('dialog', { name: 'Edit challenge' });
}

const pickKind = (user: User, dialog: HTMLElement, label: string) =>
  user.click(within(dialog).getByRole('radio', { name: label }));
const setDate = (dialog: HTMLElement, label: string, value: string) =>
  fireEvent.change(within(dialog).getByLabelText(label), { target: { value } });

async function fillAsk(user: User, dialog: HTMLElement, from: string, to: string, day: string) {
  await user.type(within(dialog).getByRole('textbox', { name: 'Name' }), 'Monthly ask');
  setDate(dialog, 'Starts on', from);
  setDate(dialog, 'Ends on', to);
  await user.type(within(dialog).getByRole('textbox', { name: 'Bonus' }), '10');
  const dayBox = within(dialog).getByRole('textbox', { name: 'On or before day' });
  await user.clear(dayBox);
  if (day !== '') await user.type(dayBox, day);
}

async function fillBasics(user: User, dialog: HTMLElement, name: string) {
  await user.type(within(dialog).getByRole('textbox', { name: 'Name' }), name);
  setDate(dialog, 'Starts on', '2099-01-01');
  setDate(dialog, 'Ends on', '2099-12-31');
  await user.type(within(dialog).getByRole('textbox', { name: 'Amount' }), '50');
  await user.type(within(dialog).getByRole('textbox', { name: 'Bonus' }), '10');
}

describe('parent rewards challenges tab', () => {
  // The table needs about 1160px; narrower, its Edit and Delete would sit off the side of a scroll box.
  it('stacks the challenges as a list until the table fits', async () => {
    setup();
    await screen.findByText('Bike money');
    act(() => setViewport(1100));
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Challenges' })).toBeInTheDocument();
    act(() => setViewport(1200));
    expect(screen.getByRole('table', { name: 'Challenges' })).toBeInTheDocument();
  });

  it('counts the end date as a day left, just like the kid view', async () => {
    vi.setSystemTime(new Date('2027-02-27T10:00:00Z'));
    try {
      setup({
        'GET /api/v1/rewards/challenges': {
          body: [
            { ...bikeMoney, ends_on: '2027-02-28' },
            { ...handsOff, ends_on: '2027-02-27' },
          ],
        },
      });
      expect(await rowOf(/Bike money/)).toHaveTextContent('Running, 2 days left');
      expect(await rowOf(/Hands off/)).toHaveTextContent('Running, last day');
    } finally {
      vi.useRealTimers();
    }
  });

  it('parity: every message has a Hebrew and an English value, and only the right script', () => {
    const hebrew = /[֐-׿]/;
    const textOf = (message: { other: string } | string) =>
      typeof message === 'string' ? message : message.other;
    expect(Object.keys(challengesMessages.he).sort()).toEqual(Object.keys(challengesMessages.en).sort());
    for (const [key, message] of Object.entries(challengesMessages.he)) {
      expect(hebrew.test(textOf(message)), `he.${key}`).toBe(true);
    }
    for (const [key, message] of Object.entries(challengesMessages.en)) {
      expect(hebrew.test(textOf(message)), `en.${key}`).toBe(false);
    }
  });

  it('the condition is described in words for each kind', async () => {
    setup();
    const money = (agorot: number) => formatMoney(agorot, 'en');
    const expected: [RegExp, string][] = [
      [/Bike money/, `Deposit at least ${money(10000)} of pocket money into ${isolate('Bike')}`],
      [/Hands off/, 'No early withdrawal during the period'],
      [/Tidy room/, 'A parent decides'],
      [/Save fifty/, `Deposit at least ${money(5000)}`],
      [/Bike goal/, `Reach the goal of ${isolate('Bike')} by the end date`],
      [/Autumn balance/, `Hold a balance of at least ${money(30000)} on the end date`],
      [/Ask monthly/, 'Ask for a deposit by day 22 of each month'],
    ];
    for (const [name, sentence] of expected) {
      expect(within(await rowOf(name)).getByText(sentence)).toBeInTheDocument();
    }
  });

  it('the condition is described in Hebrew too', () => {
    expect(String(challengesMessages.he.cond_requests_every_month).replace('{day}', '22')).toBe(
      'לבקש הפקדה עד יום 22 בכל חודש',
    );
  });

  it('lists who, the dates with the status, and the bonus in words', async () => {
    setup();
    const bikeRow = await rowOf(/Bike money/);
    expect(within(bikeRow).getByText('Noa')).toBeInTheDocument();
    expect(within(bikeRow).getByText(/Running, \d+ days? left/)).toBeInTheDocument();
    expect(within(bikeRow).getByText(formatMoney(1500, 'en'))).toBeInTheDocument();
    expect(within(bikeRow).getByText(`into ${isolate('Bike')}`)).toBeInTheDocument();

    const handsRow = await rowOf(/Hands off/);
    expect(within(handsRow).getByText('All kids')).toBeInTheDocument();
    expect(within(handsRow).getByText('No money, just the challenge')).toBeInTheDocument();
    expect(within(await rowOf(/Save fifty/)).getByText('Ended')).toBeInTheDocument();
    expect(within(await rowOf(/Bike goal/)).getByText('Off')).toBeInTheDocument();
  });

  const FIELDS: [
    ChallengeKind,
    string,
    { amount: boolean; source: boolean; plan: string | null; day?: boolean },
  ][] = [
    ['deposit_total', 'Deposit an amount', { amount: true, source: true, plan: 'Into the plan' }],
    ['no_withdrawals', 'No early withdrawal', { amount: false, source: false, plan: 'From the plan' }],
    ['goal_reached', "Reach a plan's goal", { amount: false, source: false, plan: 'Plan with a goal' }],
    ['balance_at_least', 'Hold a balance', { amount: true, source: false, plan: 'Balance in the plan' }],
    ['parent_decides', 'A parent decides', { amount: false, source: false, plan: null }],
    [
      'requests_every_month',
      'Ask on time every month',
      { amount: false, source: false, plan: null, day: true },
    ],
  ];
  it.each(FIELDS)('each kind shows only its own fields: %s', async (_kind, label, expected) => {
    const { user } = setup();
    const dialog = await openNew(user);
    await pickKind(user, dialog, label);
    const has = (role: 'textbox' | 'combobox', name: string) =>
      within(dialog).queryByRole(role, { name }) !== null;
    expect(has('textbox', 'Amount')).toBe(expected.amount);
    expect(has('combobox', 'Deposit source')).toBe(expected.source);
    expect(has('textbox', 'On or before day')).toBe(expected.day === true);
    for (const planLabel of ['Into the plan', 'From the plan', 'Plan with a goal', 'Balance in the plan']) {
      expect(has('combobox', planLabel), planLabel).toBe(planLabel === expected.plan);
    }
  });

  it.each([
    ['2026-07-01', '2026-08-31', ['2026-07-01', '2026-08-01']],
    ['2026-07-15', '2026-09-10', ['2026-08-01']],
    ['2026-07-02', '2026-07-31', []],
    ['2027-02-01', '2027-02-28', ['2027-02-01']],
    ['2028-02-01', '2028-02-28', []],
    ['2026-11-01', '2027-01-31', ['2026-11-01', '2026-12-01', '2027-01-01']],
  ])('fullMonths %s..%s', (from, to, expected) => {
    expect(fullMonths(from, to)).toEqual(expected);
  });

  async function openAskMonthly(user: User) {
    const dialog = await openNew(user);
    await pickKind(user, dialog, 'Ask on time every month');
    return dialog;
  }
  const saveButton = (dialog: HTMLElement) => within(dialog).getByRole('button', { name: 'Save' });
  const post = (api: MockApi) => callsTo(api, 'POST', '/api/v1/rewards/challenges');

  it('lists the months that count', async () => {
    const { user } = setup();
    const dialog = await openAskMonthly(user);
    expect(
      within(dialog).getByText(
        'In every full calendar month of the period, a request made by the day below and deposited in that month.',
      ),
    ).toBeInTheDocument();
    setDate(dialog, 'Starts on', '2099-07-15');
    setDate(dialog, 'Ends on', '2099-09-10');
    expect(within(dialog).getByText('Counts: August 2099')).toBeInTheDocument();
    setDate(dialog, 'Starts on', '2099-07-01');
    setDate(dialog, 'Ends on', '2099-08-31');
    expect(within(dialog).getByText('Counts: July 2099, August 2099')).toBeInTheDocument();
  });

  it('refuses a period with no full month at the field and sends nothing', async () => {
    const { api, user } = setup();
    const dialog = await openAskMonthly(user);
    await fillAsk(user, dialog, '2099-07-02', '2099-07-31', '15');
    await user.click(saveButton(dialog));
    expect(
      within(dialog).getByText('Pick dates that include at least one full calendar month'),
    ).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Ends on')).toBeInvalid();
    expect(post(api)).toHaveLength(0);
  });

  it.each(['0', '29', ''])('refuses day %j', async (day) => {
    const { api, user } = setup();
    const dialog = await openAskMonthly(user);
    await fillAsk(user, dialog, '2099-07-01', '2099-08-31', day);
    await user.click(saveButton(dialog));
    expect(within(dialog).getByText('Enter a day from 1 to 28.')).toBeInTheDocument();
    expect(post(api)).toHaveLength(0);
  });

  it('sends day_of_month and no amount, source or plan', async () => {
    const { api, user } = setup();
    const dialog = await openAskMonthly(user);
    await fillAsk(user, dialog, '2099-07-01', '2099-08-31', '22');
    await user.click(saveButton(dialog));
    await waitFor(() => expect(post(api)).toHaveLength(1));
    expect(post(api)[0]?.body).toMatchObject({
      kind: 'requests_every_month',
      day_of_month: 22,
      amount_agorot: null,
      source: null,
      condition_plan_id: null,
    });
  });

  it("the server's invalid_input for the period is shown on the dates", async () => {
    const { user } = setup({
      'POST /api/v1/rewards/challenges': apiError(400, 'invalid_input', {
        message: 'the period must include at least one full calendar month',
      }),
    });
    const dialog = await openAskMonthly(user);
    await fillAsk(user, dialog, '2099-07-01', '2099-08-31', '22');
    await user.click(saveButton(dialog));
    await waitFor(() =>
      expect(
        within(dialog).getByText('Pick dates that include at least one full calendar month'),
      ).toBeInTheDocument(),
    );
    expect(within(dialog).getByLabelText('Ends on')).toBeInvalid();
    setDate(dialog, 'Ends on', '2099-09-30');
    expect(within(dialog).queryByText('Pick dates that include at least one full calendar month')).toBeNull();
  });

  it('another invalid_input for this kind shows the generic notice, not the dates error', async () => {
    const { user } = setup({
      'POST /api/v1/rewards/challenges': apiError(400, 'invalid_input', { message: 'kid is not active' }),
    });
    const dialog = await openAskMonthly(user);
    await fillAsk(user, dialog, '2099-07-01', '2099-08-31', '22');
    await user.click(saveButton(dialog));
    expect(
      await within(dialog).findByText('Some of the details are not valid. Please check and try again.'),
    ).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Ends on')).toBeValid();
  });

  it('choosing a plan limits the challenge to its kid', async () => {
    const { api, user } = setup();
    const dialog = await openNew(user);
    await user.selectOptions(await within(dialog).findByRole('combobox', { name: 'Into the plan' }), '5');
    expect(within(dialog).getByRole('radio', { name: 'Chosen kids' })).toBeChecked();
    expect(within(dialog).getByRole('checkbox', { name: 'Noa' })).toBeChecked();
    expect(within(dialog).getByRole('checkbox', { name: 'Amit' })).not.toBeChecked();

    await fillBasics(user, dialog, 'Bike push');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(callsTo(api, 'POST', '/api/v1/rewards/challenges')).toHaveLength(1));
    expect(callsTo(api, 'POST', '/api/v1/rewards/challenges')[0]?.body).toMatchObject({
      applies_to_all: false,
      kid_ids: [NOA.id],
      condition_plan_id: 5,
    });
  });

  it("moving the challenge to another kid drops a plan that is not that kid's", async () => {
    const { user } = setup();
    const dialog = await openNew(user);
    const planSelect = await within(dialog).findByRole('combobox', { name: 'Into the plan' });
    await user.selectOptions(planSelect, '5');
    await user.click(within(dialog).getByRole('checkbox', { name: 'Noa' }));
    await user.click(within(dialog).getByRole('checkbox', { name: 'Amit' }));
    expect(planSelect).toHaveValue('');
  });

  it('end before start is refused at the field', async () => {
    const { api, user } = setup();
    const dialog = await openNew(user);
    await fillBasics(user, dialog, 'Backwards');
    setDate(dialog, 'Starts on', '2099-06-10');
    setDate(dialog, 'Ends on', '2099-06-01');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    const ends = within(dialog).getByLabelText('Ends on');
    expect(ends).toBeInvalid();
    expect(within(dialog).getByText('The end cannot be before the start.')).toBeInTheDocument();
    expect(callsTo(api, 'POST', '/api/v1/rewards/challenges')).toHaveLength(0);

    setDate(dialog, 'Starts on', '2020-01-01');
    setDate(dialog, 'Ends on', '2020-01-31');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(within(dialog).getByText('The end cannot be in the past.')).toBeInTheDocument();
    expect(callsTo(api, 'POST', '/api/v1/rewards/challenges')).toHaveLength(0);
  });

  it('a zero bonus is allowed and described', async () => {
    const { api, user } = setup();
    const dialog = await openNew(user);
    expect(within(dialog).getByText('0 is allowed: no money, just the challenge.')).toBeInTheDocument();
    await fillBasics(user, dialog, 'Just for fun');
    const bonus = within(dialog).getByRole('textbox', { name: 'Bonus' });
    await user.clear(bonus);
    await user.type(bonus, '0');
    expect(
      within(dialog).queryByRole('combobox', { name: 'Plan the bonus goes into' }),
    ).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(callsTo(api, 'POST', '/api/v1/rewards/challenges')).toHaveLength(1));
    expect(callsTo(api, 'POST', '/api/v1/rewards/challenges')[0]?.body).toMatchObject({
      name: 'Just for fun',
      kind: 'deposit_total',
      amount_agorot: 5000,
      source: null,
      condition_plan_id: null,
      bonus_agorot: 0,
      bonus_plan_id: null,
      applies_to_all: true,
      kid_ids: [],
      active: true,
    });
  });

  it('mark done lists the kids and sends the chosen one', async () => {
    const { api, user } = setup();
    await user.click(within(await rowOf(/Tidy room/)).getByRole('button', { name: 'Mark done' }));
    const dialog = await screen.findByRole('dialog', { name: /Who completed .*Tidy room/ });
    expect(within(dialog).getByText(/The .* bonus follows the usual rules/)).toBeInTheDocument();
    expect(await within(dialog).findByText('Done 03/12/2026')).toBeInTheDocument();
    expect(
      within(dialog).queryByRole('button', { name: `Mark done for ${isolate('Amit')}` }),
    ).not.toBeInTheDocument();
    expect(within(dialog).getByText('Inactive, cannot be marked')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /Yuval/ })).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: `Mark done for ${isolate('Noa')}` }));
    await waitFor(() =>
      expect(callsTo(api, 'POST', '/api/v1/rewards/challenges/3/completions')).toHaveLength(1),
    );
    expect(callsTo(api, 'POST', '/api/v1/rewards/challenges/3/completions')[0]?.body).toEqual({
      kid_id: NOA.id,
    });
    expect(await within(dialog).findByText(/was marked done for/)).toBeInTheDocument();
  });

  it('already_awarded is explained', async () => {
    const { user } = setup({
      'POST /api/v1/rewards/challenges/3/completions': apiError(409, 'already_awarded'),
    });
    await user.click(within(await rowOf(/Tidy room/)).getByRole('button', { name: 'Mark done' }));
    const dialog = await screen.findByRole('dialog', { name: /Who completed/ });
    await user.click(await within(dialog).findByRole('button', { name: `Mark done for ${isolate('Noa')}` }));
    expect(
      await within(dialog).findByText(`This challenge is already marked done for ${isolate('Noa')}.`),
    ).toBeInTheDocument();
  });

  it('a refusal because the feature is off is explained', async () => {
    const { user } = setup({
      'POST /api/v1/rewards/challenges/3/completions': apiError(409, 'feature_disabled'),
    });
    await user.click(within(await rowOf(/Tidy room/)).getByRole('button', { name: 'Mark done' }));
    const dialog = await screen.findByRole('dialog', { name: /Who completed/ });
    await user.click(await within(dialog).findByRole('button', { name: `Mark done for ${isolate('Noa')}` }));
    expect(await within(dialog).findByText('This feature is switched off right now.')).toBeInTheDocument();
  });

  it('a conflict on mark done says why it cannot be marked', async () => {
    const { user } = setup({ 'POST /api/v1/rewards/challenges/3/completions': apiError(409, 'conflict') });
    await user.click(within(await rowOf(/Tidy room/)).getByRole('button', { name: 'Mark done' }));
    const dialog = await screen.findByRole('dialog', { name: /Who completed/ });
    await user.click(await within(dialog).findByRole('button', { name: `Mark done for ${isolate('Noa')}` }));
    expect(
      await within(dialog).findByText(/cannot be marked done for .*Noa.* right now/),
    ).toBeInTheDocument();
  });

  it('mark done is unavailable, with the reason, when challenges are off for the bank', async () => {
    setup({
      'GET /api/v1/rewards/settings': {
        body: { bank: { ...bankSettings, challenges: false }, kids: [] },
      },
    });
    expect(await screen.findByText('Challenges are switched off')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to Settings' })).toHaveAttribute(
      'href',
      '/parent/rewards?tab=settings',
    );
    const row = await rowOf(/Tidy room/);
    const button = within(row).getByRole('button', { name: 'Mark done' });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription('Unavailable: challenges are switched off');
  });

  it('mark done is unavailable for an inactive challenge, but an ended one can still be marked', async () => {
    const off = { ...tidyRoom, active: false };
    const { user } = setup({ 'GET /api/v1/rewards/challenges': { body: [off, oldChore] } });
    const offButton = within(await rowOf(/Tidy room/)).getByRole('button', { name: 'Mark done' });
    expect(offButton).toBeDisabled();
    expect(offButton).toHaveAccessibleDescription('Unavailable: the challenge is off');

    await user.click(within(await rowOf(/Old chore/)).getByRole('button', { name: 'Mark done' }));
    const dialog = await screen.findByRole('dialog', { name: /Who completed .*Old chore/ });
    expect(
      within(dialog).getByText('This challenge has ended. It can still be marked done.'),
    ).toBeInTheDocument();
  });

  it('the locked-terms conflict is explained', async () => {
    const { api, user } = setup({ 'PATCH /api/v1/rewards/challenges/1': apiError(409, 'conflict') });
    const dialog = await openEdit(user, /Bike money/);
    const name = within(dialog).getByRole('textbox', { name: 'Name' });
    await user.clear(name);
    await user.type(name, 'Bike money 2');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    expect(
      await within(dialog).findByText(
        'Its terms are fixed once a kid has completed it. You can still change the name, description and bonus.',
      ),
    ).toBeInTheDocument();
    expect(callsTo(api, 'PATCH', '/api/v1/rewards/challenges/1')[0]?.body).toMatchObject({
      name: 'Bike money 2',
      kind: 'deposit_total',
      amount_agorot: 10000,
      source: 'pocket_money',
      condition_plan_id: 5,
      bonus_plan_id: 5,
      applies_to_all: false,
      kid_ids: [NOA.id],
    });
  });

  it('setting the bonus to 0 keeps the stored bonus plan so the terms are not changed', async () => {
    const { api, user } = setup();
    const dialog = await openEdit(user, /Bike money/);
    const bonus = within(dialog).getByRole('textbox', { name: 'Bonus' });
    await user.clear(bonus);
    await user.type(bonus, '0');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(callsTo(api, 'PATCH', '/api/v1/rewards/challenges/1')).toHaveLength(1));
    expect(callsTo(api, 'PATCH', '/api/v1/rewards/challenges/1')[0]?.body).toMatchObject({
      bonus_agorot: 0,
      bonus_plan_id: 5,
    });
  });

  it("setting the bonus to 0 after changing the kids drops the stored bonus plan, which is another kid's", async () => {
    const { api, user } = setup();
    const dialog = await openEdit(user, /Bike money/);
    await user.click(within(dialog).getByRole('checkbox', { name: 'Noa' }));
    await user.click(within(dialog).getByRole('checkbox', { name: 'Amit' }));
    const bonus = within(dialog).getByRole('textbox', { name: 'Bonus' });
    await user.clear(bonus);
    await user.type(bonus, '0');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(callsTo(api, 'PATCH', '/api/v1/rewards/challenges/1')).toHaveLength(1));
    expect(callsTo(api, 'PATCH', '/api/v1/rewards/challenges/1')[0]?.body).toMatchObject({
      bonus_agorot: 0,
      bonus_plan_id: null,
      kid_ids: [AMIT.id],
    });
  });

  it('switching to a kind that cannot use the chosen plan clears it', async () => {
    const { user } = setup();
    const dialog = await openNew(user);
    const planSelect = await within(dialog).findByRole('combobox', { name: 'Into the plan' });
    await user.selectOptions(planSelect, '8');
    await pickKind(user, dialog, "Reach a plan's goal");
    expect(within(dialog).getByRole('combobox', { name: 'Plan with a goal' })).toHaveValue('');
  });

  it('delete asks first and says what kids earned is kept', async () => {
    const { api, user } = setup();
    await user.click(within(await rowOf(/Save fifty/)).getByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog', { name: /Delete the challenge .*Save fifty/ });
    expect(
      within(dialog).getByText(/Kids who already completed it still see it and its bonus/),
    ).toBeInTheDocument();
    expect(callsTo(api, 'DELETE', '/api/v1/rewards/challenges/4')).toHaveLength(0);
    await user.click(within(dialog).getByRole('button', { name: 'Delete the challenge' }));
    await waitFor(() => expect(callsTo(api, 'DELETE', '/api/v1/rewards/challenges/4')).toHaveLength(1));
  });
});
