import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { apiError } from '@/test/mockApi';
import { renderApp } from '@/test/render';
import { planFixture, summaryFixture, takeOutResultFixture, usersFixture } from './fixtures';
import { renderMoneyForm, toReview } from './testHelpers';
import { WithdrawalForm } from './WithdrawalForm';

const SLOW = { timeout: 3000 };
const AMOUNT_LABEL = 'Amount to take out of the plan (₪)';

const renderForm = (options: Parameters<typeof renderMoneyForm>[1] = {}) =>
  renderMoneyForm(<WithdrawalForm />, {
    ...options,
    api: { 'POST /api/v1/plans/7/withdrawals': { body: takeOutResultFixture }, ...options.api },
  });

describe('WithdrawalForm', () => {
  it.each([
    ['en', 'desktop'],
    ['en', 'phone'],
    ['he', 'desktop'],
    ['he', 'phone'],
  ] as const)('offers the same controls in %s at %s width', async (lang, viewport) => {
    renderForm({ lang, viewport });
    await screen.findByRole('button', { name: lang === 'en' ? 'Whole balance' : 'כל היתרה' });
    expect(screen.getAllByRole('textbox')).toHaveLength(2); // amount and note
    expect(document.querySelector('input[type="date"]')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: lang === 'en' ? 'Continue to review' : 'המשך לבדיקה' }),
    ).toBeEnabled();
    expect(
      screen.queryByRole('button', { name: lang === 'en' ? 'Confirm withdrawal' : 'אישור משיכה' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: lang === 'en' ? 'Cancel' : 'ביטול' })).toHaveAttribute(
      'href',
      '/parent/plans/7',
    );
    expect(
      screen.getByRole('heading', { level: 1, name: lang === 'en' ? 'Withdrawal' : 'משיכה' }),
    ).toBeInTheDocument();
  });

  it('says the entry is recorded today instead of asking for a date', async () => {
    renderForm();
    expect(await screen.findByText('Will be recorded today, 04/12/2026')).toBeInTheDocument();
  });

  it('shows penalty, tax, cash and new balance from the dry run', async () => {
    const { user, api } = renderForm();
    await user.type(await screen.findByLabelText(AMOUNT_LABEL), '500');
    await toReview(user);
    const panel = (await screen.findByText('Cash to hand over', undefined, SLOW)).closest(
      'section',
    ) as HTMLElement;
    expect(within(panel).getByText('Taken out of the plan').closest('div')).toHaveTextContent('500.00');
    expect(within(panel).getByText('Penalty').closest('div')).toHaveTextContent('50.00');
    expect(within(panel).getByText('Interest the plan forfeits for leaving early')).toBeInTheDocument();
    expect(within(panel).getByText('Tax').closest('div')).toHaveTextContent('12.50');
    expect(within(panel).getByText(/Charged on a profit part of/)).toHaveTextContent('50.00');
    expect(within(panel).getByText('New balance').closest('div')).toHaveTextContent('500.00');
    expect(within(panel).getByText('Cash to hand over').closest('div')).toHaveTextContent('437.50');
    const dry = api.calls.filter((call) => call.method === 'POST');
    expect(dry.every((call) => call.query === 'dry_run=true' && !call.headers['idempotency-key'])).toBe(true);
    expect(dry[0]?.body).toEqual({ amount_agorot: 50000, note: '' });
  });

  it('omits the penalty row on a free plan and the tax row on a tax-free plan', async () => {
    const { user } = renderForm({ plan: { withdrawal_rule: 'free', tax_rate_bp: 0 } });
    await user.type(await screen.findByLabelText(AMOUNT_LABEL), '500');
    await toReview(user);
    await screen.findByText('Cash to hand over', undefined, SLOW);
    expect(screen.queryByText('Penalty')).not.toBeInTheDocument();
    expect(screen.queryByText('Tax')).not.toBeInTheDocument();
  });

  it('refuses an amount above the balance at the field', async () => {
    const { user, api } = renderForm();
    await user.type(await screen.findByLabelText(AMOUNT_LABEL), '1000.01');
    expect(await screen.findByText(/more than the plan’s balance/)).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 450));
    expect(api.calls.some((call) => call.method === 'POST')).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Continue to review' }));
    expect(screen.queryByRole('button', { name: 'Confirm withdrawal' })).not.toBeInTheDocument();
  });

  it('refuses zero at the field', async () => {
    const { user } = renderForm();
    await user.type(await screen.findByLabelText(AMOUNT_LABEL), '0');
    expect(await screen.findByText('The amount must be more than zero')).toBeInTheDocument();
  });

  it('the whole-balance button fills the balance', async () => {
    const { user } = renderForm();
    await user.click(await screen.findByRole('button', { name: 'Whole balance' }));
    expect(screen.getByLabelText(AMOUNT_LABEL)).toHaveValue('1000.00');
    await toReview(user);
    await waitFor(
      () => expect(screen.getByRole('button', { name: 'Confirm withdrawal' })).toBeEnabled(),
      SLOW,
    );
  });

  it('a locked plan shows plan_locked in words', async () => {
    const { user } = renderForm({
      api: { 'POST /api/v1/plans/7/withdrawals': apiError(409, 'plan_locked') },
    });
    await user.type(await screen.findByLabelText(AMOUNT_LABEL), '500');
    expect(await screen.findByRole('alert', undefined, SLOW)).toHaveTextContent('locked');
    await user.click(screen.getByRole('button', { name: 'Continue to review' }));
    expect(screen.queryByRole('button', { name: 'Confirm withdrawal' })).not.toBeInTheDocument();
  });

  it('sends the amount in agorot and the note with an Idempotency-Key', async () => {
    const { user, api } = renderForm();
    await user.type(await screen.findByLabelText(AMOUNT_LABEL), '500');
    await user.type(screen.getByLabelText('Note (optional)'), 'Helmet');
    await toReview(user);
    const confirm = screen.getByRole('button', { name: 'Confirm withdrawal' });
    await waitFor(() => expect(confirm).toBeEnabled(), SLOW);
    await user.click(confirm);
    await waitFor(() =>
      expect(api.calls.some((call) => call.method === 'POST' && call.query === '')).toBe(true),
    );
    const real = api.calls.find((call) => call.method === 'POST' && call.query === '');
    expect(real?.body).toEqual({ amount_agorot: 50000, note: 'Helmet' });
    expect(real?.headers['idempotency-key']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('shows what was recorded and offers the way back to the plan', async () => {
    const { user } = renderApp({
      path: '/parent/plans/7/withdraw',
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
        'GET /api/v1/plans/7': { body: planFixture },
        'GET /api/v1/plans/7/summary': { body: summaryFixture },
        'GET /api/v1/users': { body: usersFixture },
        'GET /api/v1/plans/7/entries': { body: [] },
        'GET /api/v1/plans/7/series': { body: { history: [], projection: [] } },
        'POST /api/v1/plans/7/withdrawals': { body: takeOutResultFixture },
      },
    });
    await user.type(await screen.findByLabelText(AMOUNT_LABEL), '500');
    await toReview(user);
    const confirm = screen.getByRole('button', { name: 'Confirm withdrawal' });
    await waitFor(() => expect(confirm).toBeEnabled(), SLOW);
    await user.click(confirm);
    expect(
      await screen.findByText(/Recorded a withdrawal of .*500\.00.*437\.50/, undefined, SLOW),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to the plan' })).toHaveAttribute('href', '/parent/plans/7');
    expect(screen.queryByLabelText(AMOUNT_LABEL)).not.toBeInTheDocument();
  });

  it('has the confirm bar in the document at phone width, the bar last in the form', async () => {
    renderForm({ viewport: 'phone' });
    const confirm = await screen.findByRole('button', { name: 'Continue to review' });
    const form = confirm.closest('form') as HTMLFormElement;
    expect(form.lastElementChild).toBe(confirm.parentElement);
  });
});
