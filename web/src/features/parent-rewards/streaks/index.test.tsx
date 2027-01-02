import { screen, waitFor, within } from '@testing-library/react';
import type userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { StreakRule, User } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import { isolate } from '@/lib/i18n/isolate';
import { apiError, type MockApi } from '@/test/mockApi';
import { renderScreen, TEST_PARENT } from '@/test/render';
import { AMIT, bankSettings, NOA, YUVAL } from '../fixtures';
import StreakRules from './index';
import { streakRulesMessages } from './messages';

const noa: User = { ...NOA, min_saving_agorot: 1000 };
const amit: User = { ...AMIT, min_saving_agorot: 2500 };
const yuval: User = { ...YUVAL, min_saving_agorot: 5000 };

function rule(overrides: Pick<StreakRule, 'id' | 'name'> & Partial<StreakRule>): StreakRule {
  return {
    applies_to_all: true,
    kid_ids: [],
    amount_agorot: 3000,
    months: 3,
    bonus_agorot: 1000,
    repeats: true,
    active: true,
    counts_from: '2026-11-01',
    below_minimum_kid_ids: [],
    ...overrides,
  };
}

const steady = rule({ id: 1, name: 'Steady saver' });
const beginner = rule({
  id: 2,
  name: 'Beginner',
  amount_agorot: 2600,
  months: 2,
  bonus_agorot: 500,
  repeats: false,
  below_minimum_kid_ids: [AMIT.id],
});
const sprint = rule({
  id: 3,
  name: 'Summer sprint',
  applies_to_all: false,
  kid_ids: [NOA.id],
  amount_agorot: 6000,
  months: 2,
  bonus_agorot: 0,
  active: false,
});

type Overrides = Record<string, unknown>;

function setup(overrides: Overrides = {}): { api: MockApi; user: ReturnType<typeof userEvent.setup> } {
  return renderScreen(<StreakRules />, {
    path: '/parent/rewards?tab=streaks',
    lang: 'en',
    api: {
      'GET /api/v1/rewards/streak-rules': { body: [steady, beginner, sprint] },
      'GET /api/v1/users': { body: [TEST_PARENT, noa, amit, yuval] },
      'GET /api/v1/rewards/settings': { body: { bank: bankSettings, kids: [] } },
      'POST /api/v1/rewards/streak-rules': (request) => ({
        status: 201,
        body: { ...steady, id: 9, ...(request.body as object) },
      }),
      'PATCH /api/v1/rewards/streak-rules/1': (request) => ({
        body: { ...steady, ...(request.body as object) },
      }),
      'DELETE /api/v1/rewards/streak-rules/2': { status: 204 },
      ...overrides,
    },
  });
}

const callsTo = (api: MockApi, method: string, path: string) =>
  api.calls.filter((call) => call.method === method && call.path === path);
const table = () => screen.findByRole('table', { name: 'Streak rules' });
const rowOf = async (name: RegExp) => within(await table()).getByRole('row', { name });

async function openEdit(user: ReturnType<typeof userEvent.setup>, name: RegExp) {
  await user.click(within(await rowOf(name)).getByRole('button', { name: 'Edit' }));
  return screen.findByRole('dialog', { name: 'Edit streak rule' });
}

async function openNew(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'New streak rule' }));
  return screen.findByRole('dialog', { name: 'New streak rule' });
}

describe('parent rewards streak rules tab', () => {
  it('parity: every message has a Hebrew and an English value, and only the right script', () => {
    const hebrew = /[֐-׿]/;
    const textOf = (message: { other: string } | string) =>
      typeof message === 'string' ? message : message.other;
    expect(Object.keys(streakRulesMessages.he).sort()).toEqual(Object.keys(streakRulesMessages.en).sort());
    for (const [key, message] of Object.entries(streakRulesMessages.he)) {
      expect(hebrew.test(textOf(message)), `he.${key}`).toBe(true);
    }
    for (const [key, message] of Object.entries(streakRulesMessages.en)) {
      expect(hebrew.test(textOf(message)), `en.${key}`).toBe(false);
    }
  });

  it('lists each rule with who it is for, its sentence, bonus and status', async () => {
    setup();
    const steadyRow = await rowOf(/Steady saver/);
    expect(within(steadyRow).getByText('All kids')).toBeInTheDocument();
    expect(
      within(steadyRow).getByText(`${formatMoney(3000, 'en')} a month for 3 months`),
    ).toBeInTheDocument();
    expect(within(steadyRow).getByText(formatMoney(1000, 'en'))).toBeInTheDocument();
    expect(within(steadyRow).getByText('Repeats')).toBeInTheDocument();
    expect(within(steadyRow).getByText('Active')).toBeInTheDocument();

    const sprintRow = await rowOf(/Summer sprint/);
    expect(within(sprintRow).getByText('Noa')).toBeInTheDocument();
    expect(within(sprintRow).getByText('No money')).toBeInTheDocument();
    expect(within(sprintRow).getByText('Off')).toBeInTheDocument();
  });

  it('the month marks are decoration and appear only up to 6 months', async () => {
    const six = rule({ id: 4, name: 'Half year', months: 6 });
    const seven = rule({ id: 5, name: 'Long haul', months: 7 });
    setup({ 'GET /api/v1/rewards/streak-rules': { body: [steady, six, seven] } });
    const marksIn = async (name: RegExp) => (await rowOf(name)).querySelectorAll('[aria-hidden="true"] li');
    expect(await marksIn(/Steady saver/)).toHaveLength(3);
    expect(await marksIn(/Half year/)).toHaveLength(6);
    expect(await marksIn(/Long haul/)).toHaveLength(0);
    // Decoration only: no list in the row, the sentence carries the months.
    expect(within(await rowOf(/Steady saver/)).queryByRole('list')).not.toBeInTheDocument();
  });

  it("flags a rule that is no longer above a kid's minimum", async () => {
    setup();
    const beginnerRow = await rowOf(/Beginner/);
    expect(
      within(beginnerRow).getByText(
        `No longer above ${isolate('Amit')}'s minimum. Months will not count for them`,
      ),
    ).toBeInTheDocument();
    expect(within(await rowOf(/Steady saver/)).queryByText(/No longer above/)).not.toBeInTheDocument();
  });

  it('warns that streaks are switched off for the whole bank', async () => {
    setup({
      'GET /api/v1/rewards/settings': { body: { bank: { ...bankSettings, streaks: false }, kids: [] } },
    });
    expect(await screen.findByText('Streaks are switched off')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to Settings' })).toHaveAttribute(
      'href',
      '/parent/rewards?tab=settings',
    );
  });

  it('states the lowest allowed amount and refuses a lower one at the field', async () => {
    const { api, user } = setup();
    const dialog = await openNew(user);
    const amount = within(dialog).getByRole('textbox', { name: 'Qualifying monthly amount' });
    // Yuval is inactive, so only Amit's 25.00 minimum (the highest of the active kids) counts.
    expect(amount).toHaveAccessibleDescription(
      `Must be more than ${formatMoney(2500, 'en')}, ${isolate('Amit')}'s monthly minimum.`,
    );

    await user.type(within(dialog).getByRole('textbox', { name: 'Name' }), 'Big saver');
    await user.type(amount, '25');
    await user.type(within(dialog).getByRole('textbox', { name: 'Months in a row' }), '3');
    await user.type(within(dialog).getByRole('textbox', { name: 'Bonus' }), '10');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    expect(amount).toBeInvalid();
    expect(within(dialog).getByRole('alert')).toHaveTextContent(/The amount must be more than/);
    expect(callsTo(api, 'POST', '/api/v1/rewards/streak-rules')).toHaveLength(0);
  });

  it('the lowest allowed amount follows the chosen kids', async () => {
    const { user } = setup();
    const dialog = await openNew(user);
    await user.click(within(dialog).getByRole('radio', { name: 'Chosen kids' }));
    await user.click(within(dialog).getByRole('checkbox', { name: 'Noa' }));
    expect(
      within(dialog).getByRole('textbox', { name: 'Qualifying monthly amount' }),
    ).toHaveAccessibleDescription(
      `Must be more than ${formatMoney(1000, 'en')}, ${isolate('Noa')}'s monthly minimum.`,
    );
    expect(within(dialog).queryByRole('checkbox', { name: /Yuval/ })).not.toBeInTheDocument();
  });

  it('streak_amount_too_low from the server is shown on the amount field naming the kid', async () => {
    const stale: User = { ...amit, min_saving_agorot: 0 };
    const { api, user } = setup({
      'GET /api/v1/users': { body: [TEST_PARENT, noa, stale, yuval] },
      'POST /api/v1/rewards/streak-rules': apiError(409, 'streak_amount_too_low'),
    });
    const dialog = await openNew(user);
    await user.type(within(dialog).getByRole('textbox', { name: 'Name' }), 'Big saver');
    const amount = within(dialog).getByRole('textbox', { name: 'Qualifying monthly amount' });
    await user.type(amount, '20');
    await user.type(within(dialog).getByRole('textbox', { name: 'Months in a row' }), '3');
    await user.type(within(dialog).getByRole('textbox', { name: 'Bonus' }), '10');
    // Amit's minimum was raised in the meantime; the screen asks the server again after the refusal.
    api.set('GET /api/v1/users', { body: [TEST_PARENT, noa, amit, yuval] });
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(amount).toBeInvalid());
    const refusal = within(dialog).getByRole('alert');
    expect(refusal).toHaveTextContent(/Amit/);
    expect(refusal).toHaveTextContent(formatMoney(2500, 'en'));
    expect(callsTo(api, 'POST', '/api/v1/rewards/streak-rules')).toHaveLength(1);
  });

  it('changing amount or months warns that progress restarts, and changing only the name does not', async () => {
    const { api, user } = setup();
    const dialog = await openEdit(user, /Steady saver/);
    const warning = "This restarts everyone's progress on this rule.";
    expect(within(dialog).queryByText(warning)).not.toBeInTheDocument();

    const name = within(dialog).getByRole('textbox', { name: 'Name' });
    await user.type(name, ' 2');
    expect(within(dialog).queryByText(warning)).not.toBeInTheDocument();

    const amount = within(dialog).getByRole('textbox', { name: 'Qualifying monthly amount' });
    await user.clear(amount);
    await user.type(amount, '35');
    expect(within(dialog).getByText(warning)).toBeInTheDocument();
    await user.clear(amount);
    await user.type(amount, '30.00');
    expect(within(dialog).queryByText(warning)).not.toBeInTheDocument();

    const months = within(dialog).getByRole('textbox', { name: 'Months in a row' });
    await user.clear(months);
    await user.type(months, '4');
    expect(within(dialog).getByText(warning)).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(callsTo(api, 'PATCH', '/api/v1/rewards/streak-rules/1')).toHaveLength(1));
    expect(callsTo(api, 'PATCH', '/api/v1/rewards/streak-rules/1')[0]?.body).toMatchObject({
      name: 'Steady saver 2',
      amount_agorot: 3000,
      months: 4,
    });
  });

  it('a flagged rule can be renamed or switched off without raising the amount', async () => {
    const flagged = rule({ id: 2, name: 'Beginner', amount_agorot: 2000, below_minimum_kid_ids: [AMIT.id] });
    const { api, user } = setup({
      'GET /api/v1/rewards/streak-rules': { body: [flagged] },
      'PATCH /api/v1/rewards/streak-rules/2': (request: { body: unknown }) => ({
        body: { ...flagged, ...(request.body as object) },
      }),
    });
    const dialog = await openEdit(user, /Beginner/);
    const name = within(dialog).getByRole('textbox', { name: 'Name' });
    await user.clear(name);
    await user.type(name, 'Beginner 2');
    await user.click(within(dialog).getByRole('checkbox', { name: 'Rule is active' }));
    expect(within(dialog).getByText("This restarts everyone's progress on this rule.")).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(callsTo(api, 'PATCH', '/api/v1/rewards/streak-rules/2')).toHaveLength(1));
    expect(callsTo(api, 'PATCH', '/api/v1/rewards/streak-rules/2')[0]?.body).toMatchObject({
      name: 'Beginner 2',
      amount_agorot: 2000,
      active: false,
    });
  });

  it('lists rules as cards on a 360 px phone', async () => {
    renderScreen(<StreakRules />, {
      path: '/parent/rewards?tab=streaks',
      lang: 'en',
      viewport: 'phone',
      api: {
        'GET /api/v1/rewards/streak-rules': { body: [steady, beginner] },
        'GET /api/v1/users': { body: [TEST_PARENT, noa, amit, yuval] },
        'GET /api/v1/rewards/settings': { body: { bank: bankSettings, kids: [] } },
      },
    });
    const list = await screen.findByRole('list', { name: 'Streak rules' });
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(within(list).getAllByRole('button', { name: 'Edit' })).toHaveLength(2);
  });

  it('sends applies_to_all or kid_ids, never both', async () => {
    const { api, user } = setup();
    const fill = async (dialog: HTMLElement, name: string) => {
      await user.type(within(dialog).getByRole('textbox', { name: 'Name' }), name);
      await user.type(within(dialog).getByRole('textbox', { name: 'Qualifying monthly amount' }), '30');
      await user.type(within(dialog).getByRole('textbox', { name: 'Months in a row' }), '3');
      await user.type(within(dialog).getByRole('textbox', { name: 'Bonus' }), '10');
    };

    let dialog = await openNew(user);
    await fill(dialog, 'For everyone');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(callsTo(api, 'POST', '/api/v1/rewards/streak-rules')).toHaveLength(1));
    expect(callsTo(api, 'POST', '/api/v1/rewards/streak-rules')[0]?.body).toEqual({
      name: 'For everyone',
      applies_to_all: true,
      kid_ids: [],
      amount_agorot: 3000,
      months: 3,
      bonus_agorot: 1000,
      repeats: false,
      active: true,
    });

    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'New streak rule' })).not.toBeInTheDocument(),
    );
    dialog = await openNew(user);
    await fill(dialog, 'Just Noa');
    await user.click(within(dialog).getByRole('radio', { name: 'Chosen kids' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText('Choose at least one kid.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('checkbox', { name: 'Noa' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(callsTo(api, 'POST', '/api/v1/rewards/streak-rules')).toHaveLength(2));
    expect(callsTo(api, 'POST', '/api/v1/rewards/streak-rules')[1]?.body).toMatchObject({
      applies_to_all: false,
      kid_ids: [NOA.id],
    });
  });

  it('a retry of the same create sends the same idempotency key', async () => {
    let attempts = 0;
    const { api, user } = setup({
      'POST /api/v1/rewards/streak-rules': () => {
        attempts += 1;
        return attempts === 1 ? 'network-error' : { status: 201, body: { ...steady, id: 9 } };
      },
    });
    const dialog = await openNew(user);
    await user.type(within(dialog).getByRole('textbox', { name: 'Name' }), 'Retry me');
    await user.type(within(dialog).getByRole('textbox', { name: 'Qualifying monthly amount' }), '30');
    await user.type(within(dialog).getByRole('textbox', { name: 'Months in a row' }), '3');
    await user.type(within(dialog).getByRole('textbox', { name: 'Bonus' }), '10');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(callsTo(api, 'POST', '/api/v1/rewards/streak-rules')).toHaveLength(1));

    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(callsTo(api, 'POST', '/api/v1/rewards/streak-rules')).toHaveLength(2));
    const [first, second] = callsTo(api, 'POST', '/api/v1/rewards/streak-rules').map(
      (call) => call.headers['idempotency-key'],
    );
    expect(first).toBeTruthy();
    expect(second).toBe(first);
  });

  it('changing the name between tries sends a new idempotency key', async () => {
    let attempts = 0;
    const { api, user } = setup({
      'POST /api/v1/rewards/streak-rules': () => {
        attempts += 1;
        return attempts === 1 ? 'network-error' : { status: 201, body: { ...steady, id: 9 } };
      },
    });
    const dialog = await openNew(user);
    const name = within(dialog).getByRole('textbox', { name: 'Name' });
    await user.type(name, 'Retry me');
    await user.type(within(dialog).getByRole('textbox', { name: 'Qualifying monthly amount' }), '30');
    await user.type(within(dialog).getByRole('textbox', { name: 'Months in a row' }), '3');
    await user.type(within(dialog).getByRole('textbox', { name: 'Bonus' }), '10');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(callsTo(api, 'POST', '/api/v1/rewards/streak-rules')).toHaveLength(1));

    await user.clear(name);
    await user.type(name, 'Retry me again');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(callsTo(api, 'POST', '/api/v1/rewards/streak-rules')).toHaveLength(2));
    const [first, second] = callsTo(api, 'POST', '/api/v1/rewards/streak-rules').map(
      (call) => call.headers['idempotency-key'],
    );
    expect(first).toBeTruthy();
    expect(second).toBeTruthy();
    expect(second).not.toBe(first);
  });

  it('delete asks first and says past awards are kept', async () => {
    const { api, user } = setup();
    await user.click(within(await rowOf(/Beginner/)).getByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog', { name: /Delete the rule .*Beginner/ });
    expect(
      within(dialog).getByText(/Streaks already completed and their bonuses are kept/),
    ).toBeInTheDocument();
    expect(callsTo(api, 'DELETE', '/api/v1/rewards/streak-rules/2')).toHaveLength(0);

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(callsTo(api, 'DELETE', '/api/v1/rewards/streak-rules/2')).toHaveLength(0);

    await user.click(within(await rowOf(/Beginner/)).getByRole('button', { name: 'Delete' }));
    await user.click(
      within(await screen.findByRole('dialog', { name: /Delete the rule .*Beginner/ })).getByRole('button', {
        name: 'Delete the rule',
      }),
    );
    await waitFor(() => expect(callsTo(api, 'DELETE', '/api/v1/rewards/streak-rules/2')).toHaveLength(1));
  });

  it('shows an empty state with the New button when there are no rules', async () => {
    setup({ 'GET /api/v1/rewards/streak-rules': { body: [] } });
    expect(await screen.findByText('No streak rules yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New streak rule' })).toBeInTheDocument();
  });
});
