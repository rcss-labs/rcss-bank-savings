import { screen, waitFor, within } from '@testing-library/react';
import type userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Achievement, StreakRule } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import { ICON_IDS } from '@/rewards';
import { apiError, type MockApi } from '@/test/mockApi';
import { renderScreen, TEST_PARENT } from '@/test/render';
import { AMIT, NOA, rewardSettings, YUVAL } from '../fixtures';
import ParentRewards from '../index';
import { achievementsMessages } from './messages';

type Overrides = Record<string, unknown>;

function achievement(overrides: Pick<Achievement, 'id' | 'name'> & Partial<Achievement>): Achievement {
  return {
    description: '',
    icon: 'star',
    kind: 'interest_total',
    threshold_agorot: 100,
    multiple_percent: null,
    target_count: null,
    streak_rule_id: null,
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

function setup(
  overrides: Overrides = {},
  { list = [interest, grandpa, surprise], bankAchievements = true } = {},
): { api: MockApi; user: ReturnType<typeof userEvent.setup> } {
  const settings = rewardSettings([
    { kid_id: NOA.id, monthly_bonus_limit_agorot: 5000 },
    { kid_id: AMIT.id, monthly_bonus_limit_agorot: 5000 },
    { kid_id: YUVAL.id, monthly_bonus_limit_agorot: 5000 },
  ]);
  return renderScreen(<ParentRewards />, {
    path: '/parent/rewards?tab=achievements',
    lang: 'en',
    viewport: 'desktop',
    api: {
      'GET /api/v1/rewards/achievements': { body: list },
      'GET /api/v1/rewards/awards': { body: [] },
      'GET /api/v1/users': { body: [TEST_PARENT, NOA, AMIT, YUVAL] },
      'GET /api/v1/rewards/settings': {
        body: { ...settings, bank: { ...settings.bank, achievements: bankAchievements } },
      },
      'GET /api/v1/rewards/icons': { body: [...ICON_IDS] },
      'GET /api/v1/rewards/streak-rules': { body: [steadySaver] },
      'POST /api/v1/rewards/achievements': { status: 201, body: achievement({ id: 9, name: 'New one' }) },
      ...overrides,
    },
  });
}

const achievementsTable = () => screen.findByRole('table', { name: 'Achievements' });
const rowNamed = (table: HTMLElement, name: RegExp) => within(table).getByRole('row', { name });

async function openNewDialog(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'New achievement' }));
  return screen.findByRole('dialog', { name: 'New achievement' });
}

const postsTo = (api: MockApi, path: string) =>
  api.calls.filter((call) => call.method === 'POST' && call.path === path);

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
    expect(within(surpriseRow).getByText('Hidden until earned')).toBeInTheDocument();
    expect(within(surpriseRow).getByText('Off')).toBeInTheDocument();
    const grandpaRow = rowNamed(table, /Helped Grandpa/);
    expect(within(grandpaRow).getByRole('button', { name: 'Award' })).toBeEnabled();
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
    ];
    for (const label of allParameterLabels) {
      if (shows.includes(label)) {
        expect(within(dialog).getByLabelText(label), label).toBeInTheDocument();
      } else {
        expect(within(dialog).queryByLabelText(label), label).not.toBeInTheDocument();
      }
    }
  });

  it('a multiple typed as 2 is sent as 200', async () => {
    const { api, user } = setup();
    const dialog = await openNewDialog(user);
    await user.type(within(dialog).getByLabelText('Name'), 'Doubled');
    await user.click(within(dialog).getByRole('radio', { name: 'A multiple of the money' }));
    await user.type(within(dialog).getByLabelText('Multiple of the deposit'), '2');
    await user.type(within(dialog).getByLabelText('Bonus (₪)'), '0');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(postsTo(api, '/api/v1/rewards/achievements')).toHaveLength(1));
    expect(postsTo(api, '/api/v1/rewards/achievements')[0]?.body).toMatchObject({
      name: 'Doubled',
      kind: 'balance_multiple',
      multiple_percent: 200,
      threshold_agorot: null,
      target_count: null,
      streak_rule_id: null,
      bonus_agorot: 0,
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

  it('award lists the kids and sends the chosen one', async () => {
    const { api, user } = setup({
      'POST /api/v1/rewards/achievements/2/grants': {
        status: 201,
        body: { id: 20, kid_id: AMIT.id, status: 'no_bonus' },
      },
    });
    const table = await achievementsTable();
    await user.click(within(rowNamed(table, /Helped Grandpa/)).getByRole('button', { name: 'Award' }));
    const dialog = await screen.findByRole('dialog', { name: /Who gets .*Helped Grandpa/ });

    const noaRow = within(dialog).getByText('Noa').closest('li');
    expect(noaRow).not.toBeNull();
    const yuvalRow = within(dialog).getByText('Yuval').closest('li');
    expect(within(yuvalRow as HTMLElement).queryByRole('button')).not.toBeInTheDocument();
    expect(within(yuvalRow as HTMLElement).getByText('Inactive, cannot be awarded.')).toBeInTheDocument();

    const amitRow = within(dialog).getByText('Amit').closest('li') as HTMLElement;
    await user.click(within(amitRow).getByRole('button', { name: 'Award' }));
    await waitFor(() => expect(postsTo(api, '/api/v1/rewards/achievements/2/grants')).toHaveLength(1));
    expect(postsTo(api, '/api/v1/rewards/achievements/2/grants')[0]?.body).toEqual({ kid_id: AMIT.id });
    expect(await within(dialog).findByText(/was awarded it/)).toBeInTheDocument();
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
    await user.type(within(dialog).getByLabelText('Bonus (₪)'), '0');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(postsTo(api, '/api/v1/rewards/achievements')).toHaveLength(1));

    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(postsTo(api, '/api/v1/rewards/achievements')).toHaveLength(2));
    const [first, second] = postsTo(api, '/api/v1/rewards/achievements').map(
      (call) => call.headers['idempotency-key'],
    );
    expect(first).toBeTruthy();
    expect(second).toBe(first);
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
    await waitFor(() =>
      expect(
        api.calls.some((call) => call.method === 'DELETE' && call.path === '/api/v1/rewards/achievements/2'),
      ).toBe(true),
    );
  });

  it('a refused edit that changes a locked condition explains why', async () => {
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

  it('with achievements off for the bank, Award is unavailable and the reason is shown', async () => {
    setup({}, { bankAchievements: false });
    expect(await screen.findByText('Achievements are switched off')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to Settings' })).toBeInTheDocument();
    const table = await achievementsTable();
    const row = rowNamed(table, /Helped Grandpa/);
    expect(within(row).getByRole('button', { name: 'Award' })).toBeDisabled();
    expect(
      within(row).getByText('Achievements are switched off for the bank, so nothing can be awarded.'),
    ).toBeInTheDocument();
  });

  it('a kid who already earned it is named when the award is refused', async () => {
    const { user } = setup({
      'POST /api/v1/rewards/achievements/2/grants': apiError(409, 'already_awarded'),
    });
    const table = await achievementsTable();
    await user.click(within(rowNamed(table, /Helped Grandpa/)).getByRole('button', { name: 'Award' }));
    const dialog = await screen.findByRole('dialog', { name: /Who gets .*Helped Grandpa/ });
    const noaRow = within(dialog).getByText('Noa').closest('li') as HTMLElement;
    await user.click(within(noaRow).getByRole('button', { name: 'Award' }));
    expect(await within(dialog).findByText(/has already earned this one/)).toBeInTheDocument();
  });
});
