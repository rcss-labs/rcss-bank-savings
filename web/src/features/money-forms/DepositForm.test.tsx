import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { apiError } from '@/test/mockApi';
import { renderApp } from '@/test/render';
import { DepositForm } from './DepositForm';
import { depositResultFixture, planFixture, summaryFixture, usersFixture } from './fixtures';
import { renderMoneyForm, toReview } from './testHelpers';

const PATH = '/parent/plans/7/deposit';
const SLOW = { timeout: 3000 };

const routes = () => ({
  'GET /api/v1/plans/7': { body: planFixture },
  'GET /api/v1/plans/7/summary': { body: summaryFixture },
  'GET /api/v1/users': { body: usersFixture },
  'GET /api/v1/plans/7/entries': { body: [] },
  'GET /api/v1/plans/7/series': { body: { history: [], projection: [] } },
  'POST /api/v1/plans/7/deposits': { body: depositResultFixture },
});

const renderForm = (options: Parameters<typeof renderMoneyForm>[1] = {}) =>
  renderMoneyForm(<DepositForm />, {
    ...options,
    api: { 'POST /api/v1/plans/7/deposits': { body: depositResultFixture }, ...options.api },
  });

describe('DepositForm', () => {
  it.each([
    ['en', 'desktop'],
    ['en', 'phone'],
    ['he', 'desktop'],
    ['he', 'phone'],
  ] as const)('offers the same controls in %s at %s width', async (lang, viewport) => {
    renderForm({ lang, viewport });
    await screen.findByRole('radiogroup');
    expect(screen.getAllByRole('textbox')).toHaveLength(2); // amount and note
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    expect(document.querySelector('input[type="date"]')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: lang === 'en' ? 'Continue to review' : 'המשך לבדיקה' }),
    ).toBeEnabled();
    expect(
      screen.queryByRole('button', { name: lang === 'en' ? 'Confirm deposit' : 'אישור הפקדה' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: lang === 'en' ? 'Cancel' : 'ביטול' })).toHaveAttribute(
      'href',
      '/parent/plans/7',
    );
    expect(
      screen.getByRole('heading', { level: 1, name: lang === 'en' ? 'Deposit' : 'הפקדה' }),
    ).toBeInTheDocument();
  });

  it('shows the plan stamp and, for a goal, its goal track in the plan colour', async () => {
    renderForm({ plan: { is_goal: true, goal_name: 'Ride to the sea', goal_amount_agorot: 200000 } });
    await screen.findByRole('radiogroup');
    // Once in the band, not again beside the plan.
    const stamp = 'svg[viewBox="0 0 60 72"]';
    expect(document.querySelector(`[data-surface="brand"] ${stamp}`)).toBeInTheDocument();
    expect(document.querySelector(`aside ${stamp}`)).not.toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('data-emblem', 'bike');
  });

  it('draws the stamp chosen for the plan', async () => {
    renderForm({ plan: { emblem: 'rocket' } });
    await screen.findByRole('radiogroup');
    expect(document.querySelector('svg[data-emblem="rocket"]')).toBeInTheDocument();
  });

  it('shows the not-found page, without a retry, when the plan does not exist', async () => {
    renderForm({ api: { 'GET /api/v1/plans/7': apiError(404, 'not_found') } });
    expect(await screen.findByRole('heading', { level: 1, name: "We can't find that" })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
  });

  it('offers only the sources the plan accepts', async () => {
    renderForm({ plan: { accepts_external: false } });
    const group = await screen.findByRole('radiogroup', { name: 'Source' });
    expect(within(group).getAllByRole('radio')).toHaveLength(1);
    expect(within(group).getByRole('radio', { name: /Pocket money/ })).toBeChecked();
  });

  it('shows a notice instead of the form for a plan that accepts only rollovers', async () => {
    renderForm({ plan: { accepts_pocket_money: false, accepts_external: false, accepts_rollover: true } });
    expect(await screen.findByText('Deposits are not possible in this plan')).toBeInTheDocument();
    expect(screen.queryByLabelText('Amount (₪)')).not.toBeInTheDocument();
  });

  it('limits the date to the open window', async () => {
    renderForm();
    const date = await screen.findByLabelText('Effective date');
    expect(date).toHaveAttribute('min', '2026-12-01');
    expect(date).toHaveAttribute('max', '2026-12-04');
    expect(date).toHaveValue('2026-12-04');
  });

  it('shows the new balance and caps left from the dry run', async () => {
    const { user, api } = renderForm();
    await user.click(await screen.findByRole('radio', { name: /Pocket money/ }));
    await user.type(screen.getByLabelText('Amount (₪)'), '40');
    await toReview(user);
    const panel = (await screen.findByText('New balance', undefined, SLOW)).closest('section') as HTMLElement;
    await waitFor(() => expect(within(panel).getByText(/1,040\.00/)).toBeInTheDocument(), SLOW);
    expect(within(panel).getByText('Monthly cap remaining')).toBeInTheDocument();
    expect(within(panel).getByText(/80\.00/)).toBeInTheDocument();
    expect(within(panel).getByText(/1,158\.00/)).toBeInTheDocument();
    const dry = api.calls.filter((call) => call.method === 'POST');
    expect(dry.every((call) => call.query === 'dry_run=true')).toBe(true);
    expect(dry.every((call) => call.headers['idempotency-key'] === undefined)).toBe(true);
    expect(screen.getByRole('button', { name: 'Confirm deposit' })).toBeEnabled();
  });

  it('hides cap rows for a plan without caps', async () => {
    const { user } = renderForm({
      plan: { monthly_cap_agorot: null, total_cap_agorot: null },
      api: {
        'POST /api/v1/plans/7/deposits': {
          body: {
            ...depositResultFixture,
            monthly_cap_remaining_agorot: null,
            total_cap_remaining_agorot: null,
          },
        },
      },
    });
    await user.click(await screen.findByRole('radio', { name: /Pocket money/ }));
    await user.type(screen.getByLabelText('Amount (₪)'), '40');
    await toReview(user);
    await screen.findByRole('region', { name: 'What will happen' });
    expect(screen.queryByText('Monthly cap remaining')).not.toBeInTheDocument();
    expect(screen.queryByText('Total cap remaining')).not.toBeInTheDocument();
  });

  it('shows cap_exceeded from the preview in words and does not go on to review', async () => {
    const { user } = renderForm({ api: { 'POST /api/v1/plans/7/deposits': apiError(409, 'cap_exceeded') } });
    await user.click(await screen.findByRole('radio', { name: /Pocket money/ }));
    await user.type(screen.getByLabelText('Amount (₪)'), '900');
    const alert = await screen.findByRole('alert', undefined, SLOW);
    expect(alert).toHaveTextContent('The deposit is more than this plan allows.');
    await user.click(screen.getByRole('button', { name: 'Continue to review' }));
    expect(screen.queryByRole('button', { name: 'Confirm deposit' })).not.toBeInTheDocument();
  });

  it('refuses zero and unparseable amounts at the field', async () => {
    const { user, api } = renderForm();
    await screen.findByRole('radiogroup');
    const amount = screen.getByLabelText('Amount (₪)');
    await user.type(amount, '0');
    expect(await screen.findByText('The amount must be more than zero')).toBeInTheDocument();
    await user.clear(amount);
    await user.type(amount, '12abc');
    expect(await screen.findByText('Enter an amount, for example 12.50')).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 450));
    expect(api.calls.some((call) => call.method === 'POST')).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Continue to review' }));
    expect(screen.queryByRole('button', { name: 'Confirm deposit' })).not.toBeInTheDocument();
  });

  it('shows the translated reason when the request is still in progress', async () => {
    const { user } = renderForm({
      api: {
        'POST /api/v1/plans/7/deposits': (request: { query: string }) =>
          request.query ? { body: depositResultFixture } : apiError(409, 'request_in_progress'),
      },
    });
    await user.click(await screen.findByRole('radio', { name: /Pocket money/ }));
    await user.type(screen.getByLabelText('Amount (₪)'), '40');
    await toReview(user);
    const confirm = screen.getByRole('button', { name: 'Confirm deposit' });
    await waitFor(() => expect(confirm).toBeEnabled(), SLOW);
    await user.click(confirm);
    expect(await screen.findByRole('alert')).toHaveTextContent('entries list');
  });

  it('sends amount in agorot, source, date and note', async () => {
    const { user, api } = renderForm();
    await user.click(await screen.findByRole('radio', { name: /Other/ }));
    await user.type(screen.getByLabelText('Amount (₪)'), '40.50');
    await user.type(screen.getByLabelText('Note (optional)'), 'Saturday');
    await toReview(user);
    const confirm = screen.getByRole('button', { name: 'Confirm deposit' });
    await waitFor(() => expect(confirm).toBeEnabled(), SLOW);
    await user.click(confirm);
    await waitFor(() =>
      expect(api.calls.some((call) => call.method === 'POST' && call.query === '')).toBe(true),
    );
    const real = api.calls.find((call) => call.method === 'POST' && call.query === '');
    expect(real?.body).toEqual({
      amount_agorot: 4050,
      source: 'external',
      effective_date: '2026-12-04',
      note: 'Saturday',
    });
    expect(real?.headers['idempotency-key']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('shows a receipt with the recorded sentence and leads back to the plan', async () => {
    const { user } = renderApp({
      path: PATH,
      me: {
        id: 1,
        role: 'parent',
        username: 'dana',
        display_name: 'Dana',
        language: 'en',
        password_change_required: false,
      },
      lang: 'en',
      api: routes(),
    });
    await user.click(await screen.findByRole('radio', { name: /Pocket money/ }));
    await user.type(screen.getByLabelText('Amount (₪)'), '40');
    await toReview(user);
    const confirm = screen.getByRole('button', { name: 'Confirm deposit' });
    await waitFor(() => expect(confirm).toBeEnabled(), SLOW);
    await user.click(confirm);
    expect(await screen.findByText('Recorded a deposit of ₪40.00.', undefined, SLOW)).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Back to the plan' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Bike' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Amount (₪)')).not.toBeInTheDocument();
  });

  it('has the confirm bar in the document at phone width, the bar last in the form', async () => {
    renderForm({ viewport: 'phone' });
    await screen.findByRole('radiogroup');
    const confirm = screen.getByRole('button', { name: 'Continue to review' });
    const form = confirm.closest('form') as HTMLFormElement;
    expect(form.lastElementChild).toBe(confirm.parentElement);
    expect(form.lastElementChild).toContainElement(screen.getByRole('link', { name: 'Cancel' }));
  });

  it('names the plan, the kid and the balance under the title', async () => {
    renderForm();
    await screen.findByRole('radiogroup');
    const facts = screen.getByRole('complementary');
    expect(facts).toHaveTextContent('Bike');
    expect(facts).toHaveTextContent('Noa');
    expect(within(facts).getByText('Balance').closest('p')).toHaveTextContent('1,000.00');
  });

  it('a preview that could not arrive gets a neutral title and a Retry that asks again', async () => {
    let calls = 0;
    const { user } = renderForm({
      api: {
        'POST /api/v1/plans/7/deposits': () =>
          ++calls === 1 ? 'network-error' : { body: depositResultFixture },
      },
    });
    await user.click(await screen.findByRole('radio', { name: /Pocket money/ }));
    await user.type(screen.getByLabelText('Amount (₪)'), '40');
    const alert = await screen.findByRole('alert', undefined, SLOW);
    expect(alert).toHaveTextContent('The preview could not be shown right now');
    expect(alert).not.toHaveTextContent('cannot be recorded');
    expect(screen.getByRole('alert')).toBeInTheDocument(); // one announcement only
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await toReview(user);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Confirm deposit' })).toBeEnabled(), SLOW);
  });

  it('after a network failure on confirm, tells the parent to check the entries list', async () => {
    const { user } = renderForm({
      api: {
        'POST /api/v1/plans/7/deposits': (request: { query: string }) =>
          request.query ? { body: depositResultFixture } : 'network-error',
      },
    });
    await user.click(await screen.findByRole('radio', { name: /Pocket money/ }));
    await user.type(screen.getByLabelText('Amount (₪)'), '40');
    await toReview(user);
    const confirm = screen.getByRole('button', { name: 'Confirm deposit' });
    await waitFor(() => expect(confirm).toBeEnabled(), SLOW);
    await user.click(confirm);
    expect(await screen.findByRole('alert')).toHaveTextContent('check the plan’s entries list');
  });
});
