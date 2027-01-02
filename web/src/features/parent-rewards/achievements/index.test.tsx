import { screen, waitFor, within } from '@testing-library/react';
import type userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Achievement, StreakRule } from '@/lib/api';
import { formatDate, formatMoney } from '@/lib/format';
import { ICON_IDS } from '@/rewards';
import { apiError, type MockApi } from '@/test/mockApi';
import { renderScreen, TEST_PARENT } from '@/test/render';
import { AMIT, award, NOA, rewardSettings, YUVAL } from '../fixtures';
import ParentRewards from '../index';
import { achievementsMessages } from './messages';

type Overrides = Record<string, unknown>;
type UserEvent = ReturnType<typeof userEvent.setup>;

function achievement(overrides: Pick<Achievement, 'id' | 'name'> & Partial<Achievement>): Achievement {
  return {
    description: '',
    icon: 'star',
    kind: 'interest_total',
    threshold_agorot: 100,
    multiple_percent: null,
    target_count: null,
    streak_rule_id: null,
    day_of_month: null,
    bonus_agorot: 0,
    hidden: false,
    active: true,
    ...overrides,
  };
}

const interest = achievement({ id: 1, name: 'First interest', threshold_agorot: 100 });
const grandpa = achievement({
  id: 2,
  name: 'Helped Grandpa',
  kind: 'parent_awarded',
  threshold_agorot: null,
  bonus_agorot: 2000,
});
const surprise = achievement({
  id: 3,
  name: 'Birthday surprise',
  kind: 'parent_awarded',
  threshold_agorot: null,
  bonus_agorot: 5000,
  hidden: true,
  active: false,
});
const steadySaver: StreakRule = {
  id: 7,
  name: 'Steady saver',
  applies_to_all: true,
  kid_ids: [],
  amount_agorot: 3000,
  months: 3,
  bonus_agorot: 1000,
  repeats: true,
  active: true,
  counts_from: '2026-01-01',
  below_minimum_kid_ids: [],
};

const ICON_NAMES_EN = [
  'Sprout',
  'Coins',
  'Piggy bank',
  'Rocket',
  'Flag',
  'Target',
  'Flame',
  'Trophy',
  'Star',
  'Medal',
  'Gem',
  'Mountain',
  'Calendar',
  'Lock',
  'Gift',
  'Crown',
];

type SetupOptions = {
  lang?: 'en' | 'he';
  list?: Achievement[];
  awards?: ReturnType<typeof award>[];
  bankAchievements?: boolean;
  kidsWithAchievementsOff?: number[];
};

function settingsBody({ bankAchievements = true, kidsWithAchievementsOff = [] }: SetupOptions) {
  const settings = rewardSettings([
    { kid_id: NOA.id, monthly_bonus_limit_agorot: 5000 },
    { kid_id: AMIT.id, monthly_bonus_limit_agorot: 5000 },
    { kid_id: YUVAL.id, monthly_bonus_limit_agorot: 5000 },
  ]);
  return {
    ...settings,
    bank: { ...settings.bank, achievements: bankAchievements },
    kids: settings.kids.map((kid) =>
      kidsWithAchievementsOff.includes(kid.kid_id) ? { ...kid, achievements: false } : kid,
    ),
  };
}

function setup(overrides: Overrides = {}, options: SetupOptions = {}): { api: MockApi; user: UserEvent } {
  return renderScreen(<ParentRewards />, {
    path: '/parent/rewards?tab=achievements',
    lang: options.lang ?? 'en',
    viewport: 'desktop',
    api: {
      'GET /api/v1/rewards/achievements': { body: options.list ?? [interest, grandpa, surprise] },
      'GET /api/v1/rewards/awards': { body: options.awards ?? [] },
      'GET /api/v1/users': { body: [TEST_PARENT, NOA, AMIT, YUVAL] },
      'GET /api/v1/rewards/settings': { body: settingsBody(options) },
      'GET /api/v1/rewards/icons': { body: [...ICON_IDS] },
      'GET /api/v1/rewards/streak-rules': { body: [steadySaver] },
      'POST /api/v1/rewards/achievements': { status: 201, body: achievement({ id: 9, name: 'New one' }) },
      'PATCH /api/v1/rewards/achievements/1': { body: interest },
      ...overrides,
    },
  });
}

const achievementsTable = () => screen.findByRole('table', { name: 'Achievements' });
const rowNamed = (table: HTMLElement, name: RegExp) => within(table).getByRole('row', { name });
const kidGroup = (dialog: HTMLElement, name: string) => within(dialog).getByRole('group', { name });

async function openNewDialog(user: UserEvent) {
  await user.click(await screen.findByRole('button', { name: 'New achievement' }));
  return screen.findByRole('dialog', { name: 'New achievement' });
}

const callsTo = (api: MockApi, method: string, path: string) =>
  api.calls.filter((call) => call.method === method && call.path === path);

describe('parent rewards achievements tab', () => {
  it('parity: every message has a Hebrew and an English value, and only the right script', () => {
    const hebrew = /[֐-׿]/;
    const textOf = (message: { other: string } | string) =>
      typeof message === 'string' ? message : message.other;
    expect(Object.keys(achievementsMessages.he).sort()).toEqual(Object.keys(achievementsMessages.en).sort());
    for (const [key, message] of Object.entries(achievementsMessages.he)) {
      expect(hebrew.test(textOf(message)), `he.${key}`).toBe(true);
    }
    for (const [key, message] of Object.entries(achievementsMessages.en)) {
      expect(hebrew.test(textOf(message)), `en.${key}`).toBe(false);
    }
  });

  it('lists each achievement with its state: a hidden one is tagged, an off one says Off', async () => {
    setup();
    const table = await achievementsTable();
    const surpriseRow = rowNamed(table, /Birthday surprise/);
    expect(within(surpriseRow).getByText('Hidden')).toBeInTheDocument();
    expect(within(surpriseRow).getByText('Off')).toBeInTheDocument();
    const grandpaRow = rowNamed(table, /Helped Grandpa/);
    expect(within(grandpaRow).getByRole('button', { name: 'Award' })).toBeEnabled();
  });

  it('shows the description under the name', async () => {
    setup(
      {},
      { list: [achievement({ id: 1, name: 'First interest', description: 'Kept money for a year' })] },
    );
    const table = await achievementsTable();
    expect(within(rowNamed(table, /First interest/)).getByText('Kept money for a year')).toBeInTheDocument();
  });

  it('the picker offers every icon from the API with a name each', async () => {
    const { user } = setup();
    const dialog = await openNewDialog(user);
    const picker = within(dialog).getByRole('radiogroup', { name: 'Icon' });
    expect(within(picker).getAllByRole('radio')).toHaveLength(ICON_IDS.length);
    for (const name of ICON_NAMES_EN) {
      expect(within(picker).getByRole('radio', { name })).toBeInTheDocument();
    }
  });

  it.each([
    { kind: 'A multiple of the money', shows: ['Multiple of the deposit'] },
    { kind: 'Interest in total', shows: ['Amount of interest (₪)'] },
    { kind: 'Plans held to the end', shows: ['Number of plans'] },
    { kind: 'Goals reached', shows: ['Number of goals'] },
    { kind: 'Challenges completed', shows: ['Number of challenges'] },
    { kind: 'A streak completed', shows: ['Streak rule', 'How many times the rule is completed'] },
    { kind: 'Awarded by a parent', shows: [] as string[] },
    { kind: 'A number of deposit requests approved', shows: ['Number of requests approved'] },
    {
      kind: 'Asked on time in a number of different months',
      shows: ['Number of different months', 'On or before day'],
    },
  ])('kind "$kind" shows only its own parameter', async ({ kind, shows }) => {
    const { user } = setup();
    const dialog = await openNewDialog(user);
    await user.click(within(dialog).getByRole('radio', { name: kind }));
    const allParameterLabels = [
      'Amount of interest (₪)',
      'Multiple of the deposit',
      'Number of plans',
      'Number of goals',
      'Number of challenges',
      'Streak rule',
      'How many times the rule is completed',
      'Number of requests approved',
      'Number of different months',
      'On or before day',
    ];
    for (const label of allParameterLabels) {
      if (shows.includes(label)) {
        expect(within(dialog).getByLabelText(label), label).toBeInTheDocument();
      } else {
        expect(within(dialog).queryByLabelText(label), label).not.toBeInTheDocument();
      }
    }
  });

  it.each([
    {
      kind: 'Interest in total',
      fill: async (user: UserEvent, dialog: HTMLElement) =>
        user.type(within(dialog).getByLabelText('Amount of interest (₪)'), '1.50'),
      expected: { kind: 'interest_total', threshold_agorot: 150 },
    },
    {
      kind: 'A multiple of the money',
      fill: async (user: UserEvent, dialog: HTMLElement) =>
        user.type(within(dialog).getByLabelText('Multiple of the deposit'), '2'),
      expected: { kind: 'balance_multiple', multiple_percent: 200 },
    },
    {
      kind: 'Plans held to the end',
      fill: async (user: UserEvent, dialog: HTMLElement) =>
        user.type(within(dialog).getByLabelText('Number of plans'), '3'),
      expected: { kind: 'plans_held_to_end', target_count: 3 },
    },
    {
      kind: 'Goals reached',
      fill: async (user: UserEvent, dialog: HTMLElement) =>
        user.type(within(dialog).getByLabelText('Number of goals'), '2'),
      expected: { kind: 'goals_reached', target_count: 2 },
    },
    {
      kind: 'Challenges completed',
      fill: async (user: UserEvent, dialog: HTMLElement) =>
        user.type(within(dialog).getByLabelText('Number of challenges'), '4'),
      expected: { kind: 'challenges_completed', target_count: 4 },
    },
    {
      kind: 'A streak completed',
      fill: async (user: UserEvent, dialog: HTMLElement) => {
        await user.selectOptions(within(dialog).getByLabelText('Streak rule'), '7');
        await user.type(within(dialog).getByLabelText('How many times the rule is completed'), '3');
      },
      expected: { kind: 'streak_completed', streak_rule_id: 7, target_count: 3 },
    },
    {
      kind: 'Awarded by a parent',
      fill: async () => undefined,
      expected: { kind: 'parent_awarded' },
    },
  ])('the request body for "$kind" carries only its own parameter', async ({ kind, fill, expected }) => {
    const { api, user } = setup();
    const dialog = await openNewDialog(user);
    await user.type(within(dialog).getByLabelText('Name'), 'Saver');
    await user.click(within(dialog).getByRole('radio', { name: kind }));
    await fill(user, dialog);
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(callsTo(api, 'POST', '/api/v1/rewards/achievements')).toHaveLength(1));
    expect(callsTo(api, 'POST', '/api/v1/rewards/achievements')[0]?.body).toEqual({
      name: 'Saver',
      description: '',
      icon: 'star',
      threshold_agorot: null,
      multiple_percent: null,
      target_count: null,
      streak_rule_id: null,
      bonus_agorot: 0,
      hidden: false,
      active: true,
      day_of_month: null,
      ...expected,
    });
  });

  it('requests_on_time sends target_count and day_of_month', async () => {
    const { api, user } = setup();
    const dialog = await openNewDialog(user);
    await user.type(within(dialog).getByLabelText('Name'), 'Steady asker');
    await user.click(
      within(dialog).getByRole('radio', {
        name: 'Asked on time in a number of different months',
      }),
    );
    await user.type(within(dialog).getByLabelText('Number of different months'), '3');
    await user.type(within(dialog).getByLabelText('On or before day'), '20');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(callsTo(api, 'POST', '/api/v1/rewards/achievements')).toHaveLength(1));
    const body = callsTo(api, 'POST', '/api/v1/rewards/achievements')[0]?.body as Record<string, unknown>;
    expect(body).toMatchObject({
      kind: 'requests_on_time',
      target_count: 3,
      day_of_month: 20,
    });
  });

  it('requests_deposited sends day_of_month null', async () => {
    const { api, user } = setup();
    const dialog = await openNewDialog(user);
    await user.type(within(dialog).getByLabelText('Name'), 'Requester');
    await user.click(
      within(dialog).getByRole('radio', {
        name: 'A number of deposit requests approved',
      }),
    );
    await user.type(within(dialog).getByLabelText('Number of requests approved'), '5');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(callsTo(api, 'POST', '/api/v1/rewards/achievements')).toHaveLength(1));
    expect(callsTo(api, 'POST', '/api/v1/rewards/achievements')[0]?.body).toMatchObject({
      kind: 'requests_deposited',
      target_count: 5,
      day_of_month: null,
    });
  });

  it('refuses day 0 and 29 at the field', async () => {
    const { api, user } = setup();
    const dialog = await openNewDialog(user);
    await user.type(within(dialog).getByLabelText('Name'), 'Steady asker');
    await user.click(
      within(dialog).getByRole('radio', {
        name: 'Asked on time in a number of different months',
      }),
    );
    await user.type(within(dialog).getByLabelText('Number of different months'), '3');
    const day = within(dialog).getByLabelText('On or before day');

    for (const typed of ['0', '29']) {
      await user.clear(day);
      await user.type(day, typed);
      await user.click(within(dialog).getByRole('button', { name: 'Save' }));
      expect(await within(dialog).findByText('A day from 1 to 28.')).toBeInTheDocument();
    }
    expect(callsTo(api, 'POST', '/api/v1/rewards/achievements')).toHaveLength(0);
  });

  it('the condition is described in words for the two new kinds', async () => {
    const list = [
      achievement({
        id: 12,
        name: 'Deposits once',
        kind: 'requests_deposited',
        threshold_agorot: null,
        target_count: 1,
      }),
      achievement({
        id: 13,
        name: 'Deposits many',
        kind: 'requests_deposited',
        threshold_agorot: null,
        target_count: 3,
      }),
      achievement({
        id: 14,
        name: 'On time once',
        kind: 'requests_on_time',
        threshold_agorot: null,
        target_count: 1,
        day_of_month: 15,
      }),
      achievement({
        id: 15,
        name: 'On time often',
        kind: 'requests_on_time',
        threshold_agorot: null,
        target_count: 3,
        day_of_month: 20,
      }),
    ];
    setup({}, { list });
    const table = await achievementsTable();
    expect(
      within(rowNamed(table, /Deposits once/)).getByText('1 deposit request approved'),
    ).toBeInTheDocument();
    expect(
      within(rowNamed(table, /Deposits many/)).getByText('3 deposit requests approved'),
    ).toBeInTheDocument();
    expect(
      within(rowNamed(table, /On time once/)).getByText('Asked by day 15 of the month in 1 month'),
    ).toBeInTheDocument();
    expect(
      within(rowNamed(table, /On time often/)).getByText(
        'Asked by day 20 of the month in 3 different months',
      ),
    ).toBeInTheDocument();
  });

  it('the condition of the two new kinds is described in Hebrew too', async () => {
    const list = [
      achievement({
        id: 12,
        name: 'Deposits many',
        kind: 'requests_deposited',
        threshold_agorot: null,
        target_count: 3,
      }),
      achievement({
        id: 15,
        name: 'On time often',
        kind: 'requests_on_time',
        threshold_agorot: null,
        target_count: 3,
        day_of_month: 20,
      }),
    ];
    setup({}, { lang: 'he', list });
    const table = await screen.findByRole('table', { name: 'הישגים' });
    expect(within(rowNamed(table, /Deposits many/)).getByText('3 בקשות הפקדה אושרו')).toBeInTheDocument();
    expect(
      within(rowNamed(table, /On time often/)).getByText('הוגשה בקשה עד יום 20 בחודש, ב־3 חודשים שונים'),
    ).toBeInTheDocument();
  });

  it('editing a starter On time ×3 loads 3 and 20', async () => {
    const starter = achievement({
      id: 11,
      name: 'On time ×3',
      kind: 'requests_on_time',
      threshold_agorot: null,
      target_count: 3,
      day_of_month: 20,
    });
    const { api, user } = setup(
      { 'PATCH /api/v1/rewards/achievements/11': { body: starter } },
      { list: [starter] },
    );
    const table = await achievementsTable();
    await user.click(
      within(rowNamed(table, /On time ×3/)).getByRole('button', {
        name: 'Edit',
      }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: 'Edit achievement',
    });
    expect(
      within(dialog).getByRole('radio', {
        name: 'Asked on time in a number of different months',
      }),
    ).toBeChecked();
    expect(within(dialog).getByLabelText('Number of different months')).toHaveValue('3');
    expect(within(dialog).getByLabelText('On or before day')).toHaveValue('20');

    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(callsTo(api, 'PATCH', '/api/v1/rewards/achievements/11')).toHaveLength(1));
    expect(callsTo(api, 'PATCH', '/api/v1/rewards/achievements/11')[0]?.body).toMatchObject({
      kind: 'requests_on_time',
      target_count: 3,
      day_of_month: 20,
    });
  });

  it('switching to requests_deposited after typing a day sends day_of_month null', async () => {
    const { api, user } = setup();
    const dialog = await openNewDialog(user);
    await user.type(within(dialog).getByLabelText('Name'), 'Switcher');
    await user.click(
      within(dialog).getByRole('radio', { name: 'Asked on time in a number of different months' }),
    );
    await user.type(within(dialog).getByLabelText('Number of different months'), '3');
    await user.type(within(dialog).getByLabelText('On or before day'), '20');
    await user.click(within(dialog).getByRole('radio', { name: 'A number of deposit requests approved' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(callsTo(api, 'POST', '/api/v1/rewards/achievements')).toHaveLength(1));
    expect(callsTo(api, 'POST', '/api/v1/rewards/achievements')[0]?.body).toMatchObject({
      kind: 'requests_deposited',
      target_count: 3,
      day_of_month: null,
    });
  });

  it('the condition is described in words for each kind', async () => {
    const list = [
      interest,
      achievement({
        id: 4,
        name: 'Doubled money',
        kind: 'balance_multiple',
        threshold_agorot: null,
        multiple_percent: 200,
      }),
      achievement({
        id: 5,
        name: 'One plan',
        kind: 'plans_held_to_end',
        threshold_agorot: null,
        target_count: 1,
      }),
      achievement({
        id: 6,
        name: 'Three goals',
        kind: 'goals_reached',
        threshold_agorot: null,
        target_count: 3,
      }),
      achievement({
        id: 8,
        name: 'Rule three times',
        kind: 'streak_completed',
        threshold_agorot: null,
        target_count: 3,
        streak_rule_id: 7,
      }),
      achievement({
        id: 10,
        name: 'Two challenges',
        kind: 'challenges_completed',
        threshold_agorot: null,
        target_count: 2,
      }),
      grandpa,
    ];
    setup({}, { list });
    const table = await achievementsTable();
    const sentences: [RegExp, RegExp][] = [
      [
        /First interest/,
        new RegExp(`${formatMoney(100, 'en').replace(/[.₪]/g, '\\$&')} of interest in total`),
      ],
      [/Doubled money/, /A plan's balance reaches 2 times what was deposited/],
      [/One plan/, /1 plan held to the end with no early withdrawal/],
      [/Three goals/, /3 goals reached/],
      [/Rule three times/, /Streak rule .*Steady saver.* completed 3 times/],
      [/Two challenges/, /2 challenges completed/],
      [/Helped Grandpa/, /Awarded by a parent/],
    ];
    for (const [rowName, sentence] of sentences) {
      expect(within(rowNamed(table, rowName)).getByText(sentence)).toBeInTheDocument();
    }
  });

  it('the preview follows the form', async () => {
    const { user } = setup();
    const dialog = await openNewDialog(user);
    await user.type(within(dialog).getByLabelText('Name'), 'Garden helper');
    expect(within(dialog).getByText('Garden helper')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('radio', { name: 'A multiple of the money' }));
    await user.type(within(dialog).getByLabelText('Multiple of the deposit'), '2.5');
    expect(within(dialog).getByText(/of 250%/)).toBeInTheDocument();
  });

  it('award lists the kids and sends the chosen one, then reloads the list', async () => {
    const { api, user } = setup({
      'POST /api/v1/rewards/achievements/2/grants': {
        status: 201,
        body: award({ id: 20, kid_id: AMIT.id, achievement_id: 2, source_kind: 'achievement' }),
      },
    });
    const table = await achievementsTable();
    await user.click(within(rowNamed(table, /Helped Grandpa/)).getByRole('button', { name: 'Award' }));
    const dialog = await screen.findByRole('dialog', { name: /Who gets .*Helped Grandpa/ });

    const yuval = kidGroup(dialog, 'Yuval');
    expect(within(yuval).queryByRole('button')).not.toBeInTheDocument();
    expect(within(yuval).getByText('Inactive, cannot be awarded.')).toBeInTheDocument();

    const loadsBefore = callsTo(api, 'GET', '/api/v1/rewards/awards').length;
    await user.click(within(kidGroup(dialog, 'Amit')).getByRole('button', { name: 'Award' }));
    await waitFor(() =>
      expect(callsTo(api, 'POST', '/api/v1/rewards/achievements/2/grants')).toHaveLength(1),
    );
    expect(callsTo(api, 'POST', '/api/v1/rewards/achievements/2/grants')[0]?.body).toEqual({
      kid_id: AMIT.id,
    });
    expect(await within(dialog).findByText(/was awarded it/)).toBeInTheDocument();
    await waitFor(() =>
      expect(callsTo(api, 'GET', '/api/v1/rewards/awards').length).toBeGreaterThan(loadsBefore),
    );
  });

  it('a kid who already earned it shows Earned with the date and no button', async () => {
    const earned = award({
      id: 30,
      kid_id: NOA.id,
      achievement_id: 2,
      source_kind: 'achievement',
      earned_on: '2026-11-18',
      status: 'no_bonus',
    });
    const { user } = setup({}, { awards: [earned] });
    const table = await achievementsTable();
    await user.click(within(rowNamed(table, /Helped Grandpa/)).getByRole('button', { name: 'Award' }));
    const dialog = await screen.findByRole('dialog', { name: /Who gets .*Helped Grandpa/ });
    const noa = kidGroup(dialog, 'Noa');
    expect(within(noa).getByText(`Earned ${formatDate('2026-11-18', 'en')}`)).toBeInTheDocument();
    expect(within(noa).queryByRole('button')).not.toBeInTheDocument();
  });

  it('a kid with achievements switched off has no button and says why', async () => {
    const { user } = setup({}, { kidsWithAchievementsOff: [AMIT.id] });
    const table = await achievementsTable();
    await user.click(within(rowNamed(table, /Helped Grandpa/)).getByRole('button', { name: 'Award' }));
    const dialog = await screen.findByRole('dialog', { name: /Who gets .*Helped Grandpa/ });
    const amit = kidGroup(dialog, 'Amit');
    expect(within(amit).queryByRole('button')).not.toBeInTheDocument();
    expect(within(amit).getByText('Achievements are switched off for this kid.')).toBeInTheDocument();
  });

  it('a grant refused because the feature is off shows the reason', async () => {
    const { user } = setup({
      'POST /api/v1/rewards/achievements/2/grants': apiError(409, 'feature_disabled'),
    });
    const table = await achievementsTable();
    await user.click(within(rowNamed(table, /Helped Grandpa/)).getByRole('button', { name: 'Award' }));
    const dialog = await screen.findByRole('dialog', { name: /Who gets .*Helped Grandpa/ });
    await user.click(within(kidGroup(dialog, 'Amit')).getByRole('button', { name: 'Award' }));
    expect(await within(dialog).findByText('This feature is switched off right now.')).toBeInTheDocument();
  });

  it('a grant refused with a conflict says the kid or achievement was switched off and reloads', async () => {
    const { api, user } = setup({
      'POST /api/v1/rewards/achievements/2/grants': apiError(409, 'conflict'),
    });
    const table = await achievementsTable();
    await user.click(within(rowNamed(table, /Helped Grandpa/)).getByRole('button', { name: 'Award' }));
    const dialog = await screen.findByRole('dialog', { name: /Who gets .*Helped Grandpa/ });
    const loadsBefore = callsTo(api, 'GET', '/api/v1/rewards/awards').length;
    await user.click(within(kidGroup(dialog, 'Amit')).getByRole('button', { name: 'Award' }));
    expect(
      await within(dialog).findByText('The kid or the achievement was switched off. The list was reloaded.'),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(callsTo(api, 'GET', '/api/v1/rewards/awards').length).toBeGreaterThan(loadsBefore),
    );
  });

  it('the hidden option says what it does', async () => {
    const { user } = setup();
    const dialog = await openNewDialog(user);
    const hidden = within(dialog).getByRole('checkbox', { name: 'Hidden until earned' });
    expect(hidden).toHaveAccessibleDescription('Kids do not see this one until they earn it.');
    expect(hidden).not.toBeChecked();
    await user.click(hidden);
    expect(hidden).toBeChecked();
  });

  it('the parent-awarded kind says nothing is measured', async () => {
    const { user } = setup();
    const dialog = await openNewDialog(user);
    await user.click(within(dialog).getByRole('radio', { name: 'Awarded by a parent' }));
    expect(within(dialog).getByText('Nothing is measured. A parent awards it to a kid.')).toBeInTheDocument();
  });

  it('the bonus starts at 0', async () => {
    const { user } = setup();
    const dialog = await openNewDialog(user);
    expect(within(dialog).getByLabelText('Bonus (₪)')).toHaveValue('0.00');
  });

  it('a retry of the same create sends the same idempotency key', async () => {
    let attempts = 0;
    const { api, user } = setup({
      'POST /api/v1/rewards/achievements': () => {
        attempts += 1;
        return attempts === 1
          ? 'network-error'
          : { status: 201, body: achievement({ id: 9, name: 'Saver' }) };
      },
    });
    const dialog = await openNewDialog(user);
    await user.type(within(dialog).getByLabelText('Name'), 'Saver');
    await user.click(within(dialog).getByRole('radio', { name: 'Interest in total' }));
    await user.type(within(dialog).getByLabelText('Amount of interest (₪)'), '1');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(callsTo(api, 'POST', '/api/v1/rewards/achievements')).toHaveLength(1));

    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(callsTo(api, 'POST', '/api/v1/rewards/achievements')).toHaveLength(2));
    const [first, second] = callsTo(api, 'POST', '/api/v1/rewards/achievements').map(
      (call) => call.headers['idempotency-key'],
    );
    expect(first).toBeTruthy();
    expect(second).toBe(first);
  });

  it('a failed validation moves focus to the first invalid field', async () => {
    const { user } = setup();
    const dialog = await openNewDialog(user);
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(within(dialog).getByLabelText('Name')).toHaveFocus();
  });

  it('a streak rule that was deleted stays visible as a choice', async () => {
    const { user } = setup(
      {},
      {
        list: [
          achievement({
            id: 8,
            name: 'Old rule',
            kind: 'streak_completed',
            threshold_agorot: null,
            target_count: 2,
            streak_rule_id: 99,
          }),
        ],
      },
    );
    const table = await achievementsTable();
    await user.click(within(rowNamed(table, /Old rule/)).getByRole('button', { name: 'Edit' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit achievement' });
    expect(within(dialog).getByLabelText('Streak rule')).toHaveDisplayValue('(deleted rule)');
  });

  it('a locked condition is shown when the edit opens and its kind and parameter cannot change', async () => {
    const { user } = setup(
      {},
      { awards: [award({ id: 40, kid_id: NOA.id, achievement_id: 1, source_kind: 'achievement' })] },
    );
    const table = await achievementsTable();
    await user.click(within(rowNamed(table, /First interest/)).getByRole('button', { name: 'Edit' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit achievement' });
    expect(within(dialog).getByText(/condition is fixed once a kid has earned it/)).toBeInTheDocument();
    expect(within(dialog).getByRole('radio', { name: 'Goals reached' })).toBeDisabled();
    expect(within(dialog).getByLabelText('Amount of interest (₪)')).toBeDisabled();
    expect(within(dialog).getByLabelText('Name')).toBeEnabled();
  });

  it('an edit sends the full achievement as a PATCH', async () => {
    const { api, user } = setup();
    const table = await achievementsTable();
    await user.click(within(rowNamed(table, /First interest/)).getByRole('button', { name: 'Edit' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit achievement' });
    const name = within(dialog).getByLabelText('Name');
    await user.clear(name);
    await user.type(name, 'Renamed');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(callsTo(api, 'PATCH', '/api/v1/rewards/achievements/1')).toHaveLength(1));
    expect(callsTo(api, 'PATCH', '/api/v1/rewards/achievements/1')[0]?.body).toEqual({
      name: 'Renamed',
      description: '',
      icon: 'star',
      kind: 'interest_total',
      threshold_agorot: 100,
      multiple_percent: null,
      target_count: null,
      streak_rule_id: null,
      day_of_month: null,
      bonus_agorot: 0,
      hidden: false,
      active: true,
    });
  });

  it('delete says that kids keep what they already earned', async () => {
    const { api, user } = setup({ 'DELETE /api/v1/rewards/achievements/2': { status: 204 } });
    const table = await achievementsTable();
    await user.click(within(rowNamed(table, /Helped Grandpa/)).getByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog', { name: /Delete the achievement .*Helped Grandpa/ });
    expect(
      within(dialog).getByText('Kids who already earned it keep it and still see it.'),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Delete the achievement' }));
    await waitFor(() => expect(callsTo(api, 'DELETE', '/api/v1/rewards/achievements/2')).toHaveLength(1));
  });

  it('a refused edit explains the fixed condition when the server refuses it', async () => {
    const { user } = setup({
      'PATCH /api/v1/rewards/achievements/1': apiError(409, 'conflict'),
    });
    const table = await achievementsTable();
    await user.click(within(rowNamed(table, /First interest/)).getByRole('button', { name: 'Edit' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit achievement' });
    await user.click(within(dialog).getByRole('radio', { name: 'Goals reached' }));
    await user.type(within(dialog).getByLabelText('Number of goals'), '2');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(
      await within(dialog).findByText(/condition is fixed once a kid has earned it/),
    ).toBeInTheDocument();
  });

  it('with achievements off for the bank, Award is unavailable and the short reason is shown', async () => {
    setup({}, { bankAchievements: false });
    expect(await screen.findByText('Achievements are switched off')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to Settings' })).toBeInTheDocument();
    const table = await achievementsTable();
    const row = rowNamed(table, /Helped Grandpa/);
    expect(within(row).getByRole('button', { name: 'Award' })).toBeDisabled();
    expect(within(row).getByText('Off for the bank')).toBeInTheDocument();
  });

  it('a kid who already earned it is named when the award is refused as already_awarded', async () => {
    const { user } = setup({
      'POST /api/v1/rewards/achievements/2/grants': apiError(409, 'already_awarded'),
    });
    const table = await achievementsTable();
    await user.click(within(rowNamed(table, /Helped Grandpa/)).getByRole('button', { name: 'Award' }));
    const dialog = await screen.findByRole('dialog', { name: /Who gets .*Helped Grandpa/ });
    await user.click(within(kidGroup(dialog, 'Noa')).getByRole('button', { name: 'Award' }));
    expect(await within(dialog).findByText(/has already earned this one/)).toBeInTheDocument();
  });
});
