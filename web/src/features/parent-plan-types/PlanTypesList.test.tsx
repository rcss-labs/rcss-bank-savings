import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { PlanType } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import { isolate } from '@/lib/i18n/isolate';
import { apiError } from '@/test/mockApi';
import { renderApp, TEST_PARENT } from '@/test/render';
import { planTypesMessages } from './messages';

const hebrew = /[֐-׿]/;
const texts = (message: string | { one: string; two?: string; other: string }) =>
  typeof message === 'string' ? [message] : Object.values(message);

const goalSaver: PlanType = {
  id: 1,
  name: 'Goal saver',
  description: '',
  offered: true,
  accepts_pocket_money: true,
  accepts_external: true,
  accepts_rollover: false,
  bonus_rate_bp: 7959,
  bonus_months: 12,
  base_rate_bp: 400,
  term_months: 12,
  monthly_cap_agorot: 20000,
  total_cap_agorot: 150000,
  withdrawal_rule: 'penalty',
  penalty_months: 2,
  tax_rate_bp: 1000,
  is_goal: true,
};
const longTerm: PlanType = {
  ...goalSaver,
  id: 2,
  name: 'Long-term saver',
  offered: false,
  bonus_rate_bp: 0,
  bonus_months: 0,
  base_rate_bp: 450,
  term_months: 24,
  monthly_cap_agorot: null,
  total_cap_agorot: null,
  withdrawal_rule: 'locked',
  penalty_months: 0,
  tax_rate_bp: 0,
  is_goal: false,
};

function renderList(types: PlanType[] = [goalSaver, longTerm], viewport: 'phone' | 'desktop' = 'desktop') {
  return renderApp({
    path: '/parent/plan-types',
    me: TEST_PARENT,
    lang: 'en',
    viewport,
    api: { 'GET /api/v1/plan-types': { body: types } },
  });
}

const squash = (text: string | null | undefined) => (text ?? '').replace(/[\s⁨⁩‎‏]+/g, ' ');
const pageText = () => squash(document.body.textContent);
const loaded = () => screen.findByText('Goal saver');
const typeItems = () =>
  within(screen.getByRole('list', { name: 'Plan types' })).getAllByRole('listitem') as HTMLElement[];

describe('plan types list messages', () => {
  it('has the same keys in both languages, Hebrew only in Hebrew', () => {
    expect(Object.keys(planTypesMessages.he).sort()).toEqual(Object.keys(planTypesMessages.en).sort());
    for (const message of Object.values(planTypesMessages.en)) {
      for (const text of texts(message)) expect(hebrew.test(text)).toBe(false);
    }
    for (const message of Object.values(planTypesMessages.he)) {
      for (const text of texts(message)) {
        if (/[A-Za-z֐-׿]/.test(text.replace(/\{\w+\}/g, ''))) expect(hebrew.test(text)).toBe(true);
      }
    }
  });
});

describe.each(['phone', 'desktop'] as const)('plan types list (%s)', (viewport) => {
  it("describes each type's rates, term, caps, rule and tax", async () => {
    renderList([goalSaver, longTerm], viewport);
    await loaded();
    const text = pageText();
    for (const expected of [
      'Goal saver',
      '79.59% for 12 months, then 4%',
      '12 months',
      `Monthly ${formatMoney(20000, 'en')}`,
      `Total ${formatMoney(150000, 'en')}`,
      'Penalty: 2 months of interest',
      'Tax of 10% on profit',
      'Goal',
      'Long-term saver',
      '4.5%',
      '24 months',
      'Monthly: no cap',
      'Total: no cap',
      'Locked',
      'No tax',
      'Long-term',
    ]) {
      expect(text, expected).toContain(expected);
    }
    // Without bonus months the rate is one plain figure, not "0% for 0 months".
    expect(text).not.toContain('for 0 months');
    expect(screen.getByRole('link', { name: 'New plan type' })).toHaveAttribute(
      'href',
      '/parent/plan-types/new',
    );
    expect(screen.getByRole('link', { name: `Edit: ${isolate('Goal saver')}` })).toHaveAttribute(
      'href',
      '/parent/plan-types/1',
    );
  });
});

describe('plan types list', () => {
  it('shows the bonus rate as the main figure while a type has bonus months', async () => {
    renderList();
    await loaded();
    const figures = typeItems().map((item) => item.querySelector('[data-figure]')?.textContent);
    expect(figures).toEqual(['79.59%', '4.5%']);
  });

  it('shows the description', async () => {
    renderList([{ ...goalSaver, description: 'For the big things' }, longTerm]);
    await loaded();
    const [first, second] = typeItems();
    expect(within(first as HTMLElement).getByText('For the big things')).toBeInTheDocument();
    expect(second?.querySelector('p')).toBeNull();
  });

  it('marks types that are not offered', async () => {
    renderList();
    await loaded();
    expect(screen.getAllByText('Offered')).toHaveLength(1);
    expect(screen.getAllByText('Not offered')).toHaveLength(1);
    expect(
      screen.getByRole('button', { name: `Stop offering: ${isolate('Goal saver')}` }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: `Offer again: ${isolate('Long-term saver')}` }),
    ).toBeInTheDocument();
  });

  it('stop offering asks first and then sends offered: false', async () => {
    const { api, user } = renderList();
    api.set('PATCH /api/v1/plan-types/1', { body: { ...goalSaver, offered: false } });
    await loaded();

    await user.click(screen.getByRole('button', { name: `Stop offering: ${isolate('Goal saver')}` }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/Plans that are already open are not affected/)).toBeInTheDocument();
    expect(api.calls.filter((call) => call.method === 'PATCH')).toHaveLength(0);

    // The list is read again after the change.
    api.set('GET /api/v1/plan-types', { body: [{ ...goalSaver, offered: false }, longTerm] });
    await user.click(within(dialog).getByRole('button', { name: 'Stop offering' }));

    await waitFor(() => expect(screen.getAllByText('Not offered')).toHaveLength(2));
    const patches = api.calls.filter((call) => call.method === 'PATCH');
    expect(patches).toHaveLength(1);
    expect(patches[0]?.path).toBe('/api/v1/plan-types/1');
    expect(patches[0]?.body).toEqual({ offered: false });
  });

  it('cancelling the confirmation sends nothing', async () => {
    const { api, user } = renderList();
    await loaded();
    await user.click(screen.getByRole('button', { name: `Stop offering: ${isolate('Goal saver')}` }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    expect(api.calls.filter((call) => call.method === 'PATCH')).toHaveLength(0);
  });

  it('offer again sends offered: true', async () => {
    const { api, user } = renderList();
    api.set('PATCH /api/v1/plan-types/2', { body: { ...longTerm, offered: true } });
    await loaded();
    await user.click(screen.getByRole('button', { name: `Offer again: ${isolate('Long-term saver')}` }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/not affected/)).toBeInTheDocument();
    api.set('GET /api/v1/plan-types', { body: [goalSaver, { ...longTerm, offered: true }] });
    await user.click(within(dialog).getByRole('button', { name: 'Offer again' }));
    await waitFor(() => expect(screen.getAllByText('Offered')).toHaveLength(2));
    expect(api.calls.find((call) => call.method === 'PATCH')?.body).toEqual({ offered: true });
  });

  it('shows the server error inside the confirmation and keeps it open', async () => {
    const { api, user } = renderList();
    api.set('PATCH /api/v1/plan-types/1', apiError(500, 'internal'));
    await loaded();
    await user.click(screen.getByRole('button', { name: `Stop offering: ${isolate('Goal saver')}` }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Stop offering' }));
    expect(await within(dialog).findByRole('alert')).toBeInTheDocument();
  });

  it('offers a first plan type when there are none', async () => {
    renderList([]);
    expect(await screen.findByText('There are no plan types yet')).toBeInTheDocument();
  });
});
