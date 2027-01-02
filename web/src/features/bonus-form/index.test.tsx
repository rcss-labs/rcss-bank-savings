import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { planFixture, summaryFixture } from '@/features/money-forms/fixtures';
import { renderMoneyForm, toReview } from '@/features/money-forms/testHelpers';
import type { ManualBonusResult } from '@/lib/api';
import { apiError } from '@/test/mockApi';
import { renderApp, TEST_PARENT } from '@/test/render';
import BonusForm from './index';

const SLOW = { timeout: 3000 };
const URL = 'POST /api/v1/plans/7/bonuses';

const bonusResult: ManualBonusResult = {
  entry: {
    id: 0,
    plan_id: 7,
    kind: 'bonus',
    amount_agorot: 2000,
    source: null,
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
  award: {
    id: 0,
    kid_id: 2,
    source: 'manual',
    title: 'Bonus',
    bonus_agorot: 2000,
    status: 'paid',
    waiting_reason: null,
  } as unknown as ManualBonusResult['award'],
  balance_after_agorot: 102000,
};

const renderForm = (options: Parameters<typeof renderMoneyForm>[1] = {}) =>
  renderMoneyForm(<BonusForm />, { ...options, api: { [URL]: { body: bonusResult }, ...options.api } });

describe('BonusForm', () => {
  it.each([
    ['en', 'desktop'],
    ['en', 'phone'],
    ['he', 'desktop'],
    ['he', 'phone'],
  ] as const)('offers the same controls in %s at %s width', async (lang, viewport) => {
    renderForm({ lang, viewport });
    const en = lang === 'en';
    await screen.findByRole('heading', { level: 1, name: en ? 'Record a bonus' : 'רישום בונוס' });
    expect(await screen.findAllByRole('textbox')).toHaveLength(2); // amount and note
    expect(screen.getByRole('button', { name: en ? 'Continue to review' : 'המשך לבדיקה' })).toBeEnabled();
    expect(
      screen.queryByRole('button', { name: en ? 'Confirm bonus' : 'אישור הבונוס' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: en ? 'Cancel' : 'ביטול' })).toHaveAttribute(
      'href',
      '/parent/plans/7',
    );
    expect(
      screen.getByText(en ? /The kid sees this on the entry/ : /הילד רואה את ההערה/),
    ).toBeInTheDocument();
  });

  it('previews the new balance from the dry run', async () => {
    const { user, api } = renderForm();
    await user.type(await screen.findByLabelText('Amount (₪)'), '20');
    await toReview(user);
    const panel = (await screen.findByText('New balance', undefined, SLOW)).closest('section') as HTMLElement;
    await waitFor(() => expect(within(panel).getByText(/1,020\.00/)).toBeInTheDocument(), SLOW);
    const posts = api.calls.filter((call) => call.method === 'POST');
    expect(posts.every((call) => call.query === 'dry_run=true')).toBe(true);
    expect(posts.every((call) => call.headers['idempotency-key'] === undefined)).toBe(true);
  });

  it('Review shows the figures of the amount as it is now, not an earlier one', async () => {
    const { user } = renderForm();
    const amount = await screen.findByLabelText('Amount (₪)');
    await user.type(amount, '20');
    await toReview(user);
    await user.click(screen.getByRole('button', { name: 'Back to details' }));
    await user.clear(screen.getByLabelText('Amount (₪)'));
    await user.type(screen.getByLabelText('Amount (₪)'), '25');
    await user.click(screen.getByRole('button', { name: 'Continue to review' }));
    // Not there until the dry run for the new amount has answered.
    expect(screen.queryByRole('button', { name: 'Confirm bonus' })).not.toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Confirm bonus' }, SLOW)).toBeEnabled();
  });

  it('sends amount and note with an Idempotency-Key and shows the receipt', async () => {
    const { user, api } = renderApp({
      path: '/parent/plans/7/bonus',
      me: TEST_PARENT,
      lang: 'en',
      api: {
        'GET /api/v1/plans/7': { body: planFixture },
        'GET /api/v1/plans/7/summary': { body: summaryFixture },
        'GET /api/v1/users': { body: [] },
        'GET /api/v1/plans/7/entries': { body: [] },
        'GET /api/v1/plans/7/series': { body: { history: [], projection: [] } },
        [URL]: { body: bonusResult },
      },
    });
    await user.type(await screen.findByLabelText('Amount (₪)'), '20.50');
    await user.type(screen.getByLabelText('Note (optional)'), 'Thanks');
    await toReview(user);
    const confirm = screen.getByRole('button', { name: 'Confirm bonus' });
    await waitFor(() => expect(confirm).toBeEnabled(), SLOW);
    await user.click(confirm);
    expect(await screen.findByText('Recorded a bonus of ₪20.00.', undefined, SLOW)).toBeInTheDocument();
    const real = api.calls.find((call) => call.method === 'POST' && call.query === '');
    expect(real?.body).toEqual({ amount_agorot: 2050, note: 'Thanks' });
    expect(real?.headers['idempotency-key']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('explains that a bonus is profit and is taxed', async () => {
    renderForm();
    const notice = (await screen.findByText(/A bonus is money from the bank/)).closest('div') as HTMLElement;
    expect(notice).toHaveTextContent('counts as profit');
    expect(notice).toHaveTextContent('taxed when taken out');
    expect(notice).toHaveTextContent('monthly minimum, streaks, challenges or deposit limits');
    expect(notice).toHaveTextContent('counts toward the monthly bonus limit of ⁨Noa⁩');
  });

  it('refuses zero at the field', async () => {
    const { user, api } = renderForm();
    await user.type(await screen.findByLabelText('Amount (₪)'), '0');
    expect(await screen.findByText('The amount must be more than zero')).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 450));
    expect(api.calls.some((call) => call.method === 'POST')).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Continue to review' }));
    expect(screen.queryByRole('button', { name: 'Confirm bonus' })).not.toBeInTheDocument();
  });

  it('plan_not_active is explained', async () => {
    const { user } = renderForm({ api: { [URL]: apiError(409, 'plan_not_active') } });
    await user.type(await screen.findByLabelText('Amount (₪)'), '20');
    const alert = await screen.findByRole('alert', undefined, SLOW);
    expect(alert).toHaveTextContent('A bonus can be recorded only on an active plan.');
    await user.click(screen.getByRole('button', { name: 'Continue to review' }));
    expect(screen.queryByRole('button', { name: 'Confirm bonus' })).not.toBeInTheDocument();
  });

  it('shows invalid_input from the preview in words', async () => {
    const { user } = renderForm({ api: { [URL]: apiError(400, 'invalid_input') } });
    await user.type(await screen.findByLabelText('Amount (₪)'), '20');
    expect(await screen.findByRole('alert', undefined, SLOW)).toHaveTextContent(
      'Some of the details are not valid. Please check and try again.',
    );
  });

  it('shows the bonus row signed in the preview', async () => {
    const { user } = renderForm();
    await user.type(await screen.findByLabelText('Amount (₪)'), '20');
    await toReview(user);
    const panel = (await screen.findByText('Bonus', { selector: 'dt' }, SLOW)).closest(
      'section',
    ) as HTMLElement;
    expect(panel).toHaveTextContent(/\+\s*₪?20\.00|\+.*20\.00/);
  });

  it('shows the translated reason when the request is still in progress', async () => {
    const { user } = renderForm({
      api: {
        [URL]: (request: { query: string }) =>
          request.query ? { body: bonusResult } : apiError(409, 'request_in_progress'),
      },
    });
    await user.type(await screen.findByLabelText('Amount (₪)'), '20');
    await toReview(user);
    const confirm = screen.getByRole('button', { name: 'Confirm bonus' });
    await waitFor(() => expect(confirm).toBeEnabled(), SLOW);
    await user.click(confirm);
    expect(await screen.findByRole('alert')).toHaveTextContent('entries list');
  });

  it('after a network failure on confirm, tells the parent to check the entries list', async () => {
    const { user } = renderForm({
      api: {
        [URL]: (request: { query: string }) => (request.query ? { body: bonusResult } : 'network-error'),
      },
    });
    await user.type(await screen.findByLabelText('Amount (₪)'), '20');
    await toReview(user);
    const confirm = screen.getByRole('button', { name: 'Confirm bonus' });
    await waitFor(() => expect(confirm).toBeEnabled(), SLOW);
    await user.click(confirm);
    expect(await screen.findByRole('alert')).toHaveTextContent('check the plan’s entries list');
  });
});
