import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { apiError } from '@/test/mockApi';
import { renderApp } from '@/test/render';
import { maturedPlanFixture, payoutResultFixture, summaryFixture, usersFixture } from './fixtures';
import { PayoutForm } from './PayoutForm';
import { renderMoneyForm, toReview } from './testHelpers';

const SLOW = { timeout: 3000 };
const AMOUNT_LABEL = 'Amount to pay out (₪)';

const renderForm = (options: Parameters<typeof renderMoneyForm>[1] = {}) =>
  renderMoneyForm(<PayoutForm />, {
    ...options,
    plan: { status: 'matured', ...options.plan },
    api: { 'POST /api/v1/plans/7/payouts': { body: payoutResultFixture }, ...options.api },
  });

describe('PayoutForm', () => {
  it.each([
    ['en', 'desktop'],
    ['en', 'phone'],
    ['he', 'desktop'],
    ['he', 'phone'],
  ] as const)('offers the same controls in %s at %s width', async (lang, viewport) => {
    renderForm({ lang, viewport });
    await screen.findByRole('button', { name: lang === 'en' ? 'Continue to review' : 'המשך לבדיקה' });
    expect(screen.getAllByRole('textbox')).toHaveLength(2); // amount and note
    expect(document.querySelector('input[type="date"]')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: lang === 'en' ? 'Continue to review' : 'המשך לבדיקה' }),
    ).toBeEnabled();
    expect(
      screen.queryByRole('button', { name: lang === 'en' ? 'Confirm payout' : 'אישור פדיון' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: lang === 'en' ? 'Cancel' : 'ביטול' })).toHaveAttribute(
      'href',
      '/parent/plans/7',
    );
    expect(
      screen.getByRole('heading', { level: 1, name: lang === 'en' ? 'Pay out a plan' : 'פדיון תוכנית' }),
    ).toBeInTheDocument();
  });

  it('defaults to the whole balance', async () => {
    const { api } = renderForm();
    expect(await screen.findByLabelText(AMOUNT_LABEL)).toHaveValue('1000.00');
    await waitFor(() => expect(api.calls.some((call) => call.method === 'POST')).toBe(true), SLOW);
    const dry = api.calls.find((call) => call.method === 'POST');
    expect(dry?.query).toBe('dry_run=true');
    expect(dry?.headers['idempotency-key']).toBeUndefined();
    expect(dry?.body).toEqual({ amount_agorot: 100000, note: '' });
  });

  it('shows tax, cash and new balance from the dry run', async () => {
    const { user } = renderForm();
    await toReview(user);
    const panel = (await screen.findByText('Cash to hand over', undefined, SLOW)).closest(
      'section',
    ) as HTMLElement;
    expect(within(panel).getByText('Paid out').closest('div')).toHaveTextContent('1,000.00');
    expect(within(panel).getByText('Tax').closest('div')).toHaveTextContent('25.00');
    expect(within(panel).getByText(/Charged on a profit part of/)).toHaveTextContent('100.00');
    expect(within(panel).getByText('New balance').closest('div')).toHaveTextContent('0.00');
    expect(within(panel).getByText('Cash to hand over').closest('div')).toHaveTextContent('975.00');
    expect(screen.getByRole('button', { name: 'Confirm payout' })).toBeEnabled();
  });

  it('leaves out the tax row on a tax-free plan', async () => {
    const { user } = renderForm({ plan: { tax_rate_bp: 0 } });
    await toReview(user);
    await screen.findByText('Cash to hand over', undefined, SLOW);
    expect(screen.queryByText('Tax')).not.toBeInTheDocument();
  });

  it('says the plan will close when the balance reaches zero', async () => {
    const { user } = renderForm();
    await toReview(user);
    expect(await screen.findByText('This closes the plan.', undefined, SLOW)).toBeInTheDocument();
  });

  it('does not say the plan closes for a partial payout', async () => {
    const { user } = renderForm({
      api: {
        'POST /api/v1/plans/7/payouts': {
          body: { ...payoutResultFixture, balance_after_agorot: 50000, plan_status_after: 'matured' },
        },
      },
    });
    const amount = await screen.findByLabelText(AMOUNT_LABEL);
    await user.clear(amount);
    await user.type(amount, '500');
    await toReview(user);
    const row = await screen.findByText('New balance', undefined, SLOW);
    await waitFor(() => expect(row.closest('div')).toHaveTextContent('500.00'), SLOW);
    expect(screen.queryByText('This closes the plan.')).not.toBeInTheDocument();
  });

  it('a plan that is not matured shows plan_not_active in words', async () => {
    const { user } = renderForm({
      plan: { status: 'active' },
      api: { 'POST /api/v1/plans/7/payouts': apiError(409, 'plan_not_active') },
    });
    const alert = await screen.findByRole('alert', undefined, SLOW);
    expect(alert).toHaveTextContent('Only a matured plan can be paid out');
    await user.click(screen.getByRole('button', { name: 'Continue to review' }));
    expect(screen.queryByRole('button', { name: 'Confirm payout' })).not.toBeInTheDocument();
  });

  it('refuses an amount above the balance at the field', async () => {
    const { user, api } = renderForm();
    const amount = await screen.findByLabelText(AMOUNT_LABEL);
    await user.clear(amount);
    await user.type(amount, '1000.01');
    expect(await screen.findByText(/more than the plan’s balance/)).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 450));
    expect(api.calls.some((call) => call.method === 'POST')).toBe(false);
  });

  it('sends the real request with a key and shows the receipt', async () => {
    const { user, api } = renderApp({
      path: '/parent/plans/7/pay-out',
      me: {
        id: 1,
        role: 'parent',
        username: 'dana',
        display_name: 'Dana',
        language: 'en',
        password_change_required: false,
      },
      lang: 'en',
      api: {
        'GET /api/v1/plans/7': { body: maturedPlanFixture },
        'GET /api/v1/plans/7/summary': { body: summaryFixture },
        'GET /api/v1/users': { body: usersFixture },
        'GET /api/v1/plans/7/entries': { body: [] },
        'GET /api/v1/plans/7/series': { body: { history: [], projection: [] } },
        'POST /api/v1/plans/7/payouts': { body: payoutResultFixture },
      },
    });
    await user.type(await screen.findByLabelText('Note (optional)'), 'Handed over');
    await toReview(user);
    const confirm = screen.getByRole('button', { name: 'Confirm payout' });
    await waitFor(() => expect(confirm).toBeEnabled(), SLOW);
    await user.click(confirm);
    expect(await screen.findByText(/Recorded a payout of/, undefined, SLOW)).toHaveTextContent('975.00');
    const real = api.calls.find((call) => call.method === 'POST' && call.query === '');
    expect(real?.body).toEqual({ amount_agorot: 100000, note: 'Handed over' });
    expect(real?.headers['idempotency-key']).toMatch(/^[0-9a-f-]{36}$/);
  });
});
