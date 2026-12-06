import { readFileSync } from 'node:fs';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { KidRewardSettings } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import { renderScreen, TEST_PARENT } from '@/test/render';
import { AMIT, bankSettings, NOA, YUVAL } from '../fixtures';
import SettingsTab from './index';
import { settingsMessages } from './messages';

const kidSettings = (kidId: number, overrides: Partial<KidRewardSettings> = {}): KidRewardSettings => ({
  kid_id: kidId,
  monthly_bonus_limit_agorot: 5000,
  streaks: true,
  challenges: true,
  achievements: true,
  forecast: true,
  simulator: true,
  earnings: true,
  recap: true,
  requests: true,
  ...overrides,
});

function setup(options: { bank?: Partial<typeof bankSettings>; kids?: KidRewardSettings[] } = {}) {
  const kids = options.kids ?? [
    kidSettings(NOA.id, { challenges: false }),
    kidSettings(AMIT.id, { monthly_bonus_limit_agorot: 0 }),
    kidSettings(YUVAL.id),
  ];
  return renderScreen(<SettingsTab />, {
    path: '/parent/rewards?tab=settings',
    lang: 'en',
    api: {
      'GET /api/v1/rewards/settings': {
        body: { bank: { ...bankSettings, ...options.bank }, kids },
      },
      'GET /api/v1/users': { body: [TEST_PARENT, NOA, AMIT, YUVAL] },
      'PUT /api/v1/rewards/settings': (request) => ({ body: request.body }),
      'PUT /api/v1/rewards/settings/kids/2': (request) => ({
        body: { kid_id: NOA.id, ...(request.body as object) },
      }),
      'PUT /api/v1/rewards/settings/kids/3': (request) => ({
        body: { kid_id: AMIT.id, ...(request.body as object) },
      }),
    },
  });
}

const region = (name: string) => screen.findByRole('region', { name });
const puts = (api: { calls: { method: string; path: string; body: unknown }[] }) =>
  api.calls.filter((call) => call.method === 'PUT');

describe('parent rewards settings', () => {
  it('parity: every message has a Hebrew and an English value, and only the right script', () => {
    const hebrew = /[֐-׿]/;
    const textOf = (message: { other: string } | string) =>
      typeof message === 'string' ? message : message.other;
    expect(Object.keys(settingsMessages.he).sort()).toEqual(Object.keys(settingsMessages.en).sort());
    for (const [key, message] of Object.entries(settingsMessages.he)) {
      expect(hebrew.test(textOf(message)), `he.${key}`).toBe(true);
    }
    for (const [key, message] of Object.entries(settingsMessages.en)) {
      expect(hebrew.test(textOf(message)), `en.${key}`).toBe(false);
    }
  });

  it('loads bank and per-kid values', async () => {
    setup();
    const bank = await region('Whole bank');
    expect(within(bank).getByRole('switch', { name: 'Streaks' })).toBeChecked();
    expect(within(bank).getByRole('textbox', { name: 'Default monthly bonus limit (₪)' })).toHaveValue(
      formatMoney(5000, 'en').replace('₪', '').trim(),
    );
    const noa = await region('Noa');
    expect(within(noa).getByRole('switch', { name: 'Challenges' })).not.toBeChecked();
    expect(within(noa).getByRole('switch', { name: 'Streaks' })).toBeChecked();
    expect(within(noa).getByRole('textbox', { name: 'Monthly bonus limit (₪)' })).toHaveValue('50.00');
  });

  it('saves only the card that changed', async () => {
    const { api, user } = setup();
    const noa = await region('Noa');
    const limit = within(noa).getByRole('textbox', { name: 'Monthly bonus limit (₪)' });
    await user.clear(limit);
    await user.type(limit, '60');
    await user.click(within(noa).getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(puts(api)).toHaveLength(1));
    expect(puts(api)[0]?.path).toBe('/api/v1/rewards/settings/kids/2');
    expect(puts(api)[0]?.body).toMatchObject({ monthly_bonus_limit_agorot: 6000, challenges: false });
    expect(await within(noa).findByText(/settings were saved/)).toBeInTheDocument();
  });

  it('a feature off for the bank is disabled per kid with the reason', async () => {
    setup({ bank: { streaks: false }, kids: [kidSettings(NOA.id, { streaks: true }), kidSettings(AMIT.id)] });
    const noa = await region('Noa');
    const streaks = within(noa).getByRole('switch', { name: 'Streaks' });
    expect(streaks).not.toBeChecked();
    expect(streaks).toBeDisabled();
    expect(within(noa).getByText('Off for the whole bank')).toBeInTheDocument();
  });

  it('shows eight switches, deposit requests last', async () => {
    setup();
    const bank = await region('Whole bank');
    expect(within(bank).getAllByRole('switch')).toHaveLength(8);
    const last = within(bank).getAllByRole('switch')[7] as HTMLElement;
    expect(last).toHaveAccessibleName('Deposit requests and reminders');
    expect(within(bank).getByText(/kids cannot ask/)).toBeInTheDocument();
  });

  it('saving the bank card sends requests', async () => {
    const { api, user } = setup();
    const bank = await region('Whole bank');
    await user.click(within(bank).getByRole('switch', { name: 'Deposit requests and reminders' }));
    await user.click(within(bank).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(puts(api)).toHaveLength(1));
    expect(puts(api)[0]?.path).toBe('/api/v1/rewards/settings');
    expect(puts(api)[0]?.body).toMatchObject({ requests: false, reminder_start_day: 15 });
  });

  it('saving a kid card sends requests', async () => {
    const { api, user } = setup();
    const noa = await region('Noa');
    await user.click(within(noa).getByRole('switch', { name: 'Deposit requests and reminders' }));
    await user.click(within(noa).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(puts(api)).toHaveLength(1));
    expect(puts(api)[0]?.body).toMatchObject({ requests: false });
  });

  it('requests off for the bank is disabled per kid with the reason', async () => {
    setup({ bank: { requests: false }, kids: [kidSettings(NOA.id), kidSettings(AMIT.id)] });
    const noa = await region('Noa');
    const requests = within(noa).getByRole('switch', { name: 'Deposit requests and reminders' });
    expect(requests).not.toBeChecked();
    expect(requests).toBeDisabled();
    expect(within(noa).getByText('Off for the whole bank')).toBeInTheDocument();
  });

  it('loads the start day from the bank settings', async () => {
    setup();
    const bank = await region('Whole bank');
    expect(within(bank).getByRole('textbox', { name: 'Reminder starts on day' })).toHaveValue('15');
    expect(
      within(bank).getByText('From this day of the month, kids see the reminder to ask.'),
    ).toBeInTheDocument();
  });

  it('saves the start day with the bank card', async () => {
    const { api, user } = setup();
    const bank = await region('Whole bank');
    const startDay = within(bank).getByRole('textbox', { name: 'Reminder starts on day' });
    await user.clear(startDay);
    await user.type(startDay, '20');
    await user.click(within(bank).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(puts(api)).toHaveLength(1));
    expect(puts(api)[0]?.path).toBe('/api/v1/rewards/settings');
    expect(puts(api)[0]?.body).toMatchObject({ reminder_start_day: 20 });
  });

  it.each([
    ['0', '0'],
    ['29', '29'],
    ['2.5', '2.5'],
    ['empty', ''],
  ])('refuses the start day %s at the field', async (_label, entered) => {
    const { api, user } = setup();
    const bank = await region('Whole bank');
    const startDay = within(bank).getByRole('textbox', { name: 'Reminder starts on day' });
    await user.clear(startDay);
    if (entered) await user.type(startDay, entered);
    await user.click(within(bank).getByRole('button', { name: 'Save' }));

    expect(within(bank).getByText('Enter a number from 1 to 28.')).toBeInTheDocument();
    expect(puts(api)).toHaveLength(0);
  });

  it('the kid cards have no start day', async () => {
    setup();
    const noa = await region('Noa');
    expect(within(noa).queryByRole('textbox', { name: 'Reminder starts on day' })).not.toBeInTheDocument();
  });

  it('a limit of 0 is explained', async () => {
    setup();
    const amit = await region('Amit');
    expect(within(amit).getByText('A limit of 0: every bonus waits for your approval.')).toBeInTheDocument();
  });

  it('refuses a window outside 1–12 and an extra of 0 at the field', async () => {
    const { api, user } = setup();
    const bank = await region('Whole bank');
    const window = within(bank).getByRole('textbox', { name: 'Forecast: months averaged' });
    const extra = within(bank).getByRole('textbox', { name: 'Forecast: the "little more" amount (₪)' });
    await user.clear(window);
    await user.type(window, '13');
    await user.clear(extra);
    await user.type(extra, '0');
    await user.click(within(bank).getByRole('button', { name: 'Save' }));

    expect(within(bank).getByText('Enter a number from 1 to 12.')).toBeInTheDocument();
    expect(within(bank).getByText('The amount must be above 0.')).toBeInTheDocument();
    expect(puts(api)).toHaveLength(0);
  });

  it('a kid without a settings row shows the bank default and all switches on', async () => {
    setup({ kids: [kidSettings(NOA.id)] });
    const amit = await region('Amit');
    expect(within(amit).getByRole('textbox', { name: 'Monthly bonus limit (₪)' })).toHaveValue('50.00');
    expect(within(amit).getByRole('switch', { name: 'Challenges' })).toBeChecked();
  });

  it('saving a kid card without a row leaves nothing unsaved', async () => {
    const { user } = setup({ kids: [kidSettings(NOA.id)] });
    const amit = await region('Amit');
    const limit = within(amit).getByRole('textbox', { name: 'Monthly bonus limit (₪)' });
    await user.clear(limit);
    await user.type(limit, '70');
    await user.click(within(amit).getByRole('button', { name: 'Save' }));
    expect(await within(amit).findByText(/settings were saved/)).toBeInTheDocument();
    expect(within(amit).getByText('Nothing to save')).toBeInTheDocument();
  });

  it('after the bank default is saved, a kid card without a row shows it and an edited card keeps its edit', async () => {
    let bankDefault = 5000;
    const { user } = renderScreen(<SettingsTab />, {
      path: '/parent/rewards?tab=settings',
      lang: 'en',
      api: {
        'GET /api/v1/rewards/settings': () => ({
          body: {
            bank: { ...bankSettings, default_monthly_bonus_limit_agorot: bankDefault },
            kids: [kidSettings(NOA.id)],
          },
        }),
        'GET /api/v1/users': { body: [TEST_PARENT, NOA, AMIT] },
        'PUT /api/v1/rewards/settings': (request) => {
          bankDefault = (request.body as { default_monthly_bonus_limit_agorot: number })
            .default_monthly_bonus_limit_agorot;
          return { body: request.body };
        },
      },
    });
    const noa = await region('Noa');
    const noaLimit = within(noa).getByRole('textbox', { name: 'Monthly bonus limit (₪)' });
    await user.clear(noaLimit);
    await user.type(noaLimit, '60');

    const bank = await region('Whole bank');
    const defaultLimit = within(bank).getByRole('textbox', { name: 'Default monthly bonus limit (₪)' });
    await user.clear(defaultLimit);
    await user.type(defaultLimit, '80');
    await user.click(within(bank).getByRole('button', { name: 'Save' }));

    expect(await within(bank).findByText('The whole bank settings were saved.')).toBeInTheDocument();
    const amit = await region('Amit');
    await waitFor(() =>
      expect(within(amit).getByRole('textbox', { name: 'Monthly bonus limit (₪)' })).toHaveValue('80.00'),
    );
    expect(within(noa).getByRole('textbox', { name: 'Monthly bonus limit (₪)' })).toHaveValue('60');
  });

  it('an inactive kid has no switches and says why', async () => {
    setup();
    const yuval = await region('Yuval');
    expect(within(yuval).queryAllByRole('switch')).toHaveLength(0);
    expect(
      within(yuval).getByText(/This account is inactive, so every reward section is off/),
    ).toBeInTheDocument();
  });
});

describe('switch stylesheet', () => {
  const css = readFileSync(`${import.meta.dirname}/Settings.module.css`, 'utf8');

  it('draws the switch at the minimum touch size', () => {
    const switchRule = /\.switch\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(switchRule).toMatch(/(^|[\s;{])inline-size:\s*var\(--target-min\)/);
    expect(switchRule).toMatch(/(^|[\s;{])block-size:\s*var\(--target-min\)/);
  });

  it('keeps the switch state visible in forced-colors mode', () => {
    const forced = /@media\s*\(forced-colors:\s*active\)\s*\{([\s\S]*)\}\s*$/.exec(css)?.[1] ?? '';
    expect(forced).toMatch(/forced-color-adjust:\s*none/);
    expect(forced).toMatch(/Highlight\b/);
    expect(forced).toMatch(/HighlightText/);
  });
});
