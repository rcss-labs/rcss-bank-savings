import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Entry } from '@/lib/api';
import { apiError, type MockReply } from '@/test/mockApi';
import { renderApp } from '@/test/render';
import {
  depositResultFixture,
  maturedPlanFixture,
  planFixture,
  summaryFixture,
  usersFixture,
} from './fixtures';
import { ReversalForm } from './ReversalForm';
import { renderMoneyForm, toReview } from './testHelpers';

const SLOW = { timeout: 3000 };
const base: Entry = { ...depositResultFixture.entry };

const entryOf = (fields: Partial<Entry>): Entry => ({ ...base, ...fields });
const deposit = entryOf({ id: 9, amount_agorot: 4000, effective_date: '2026-12-02', note: 'Saturday' });
const reversalOf = (original: Entry, fields: Partial<Entry> = {}): Entry =>
  entryOf({
    id: 0,
    plan_id: original.plan_id,
    kind: 'reversal',
    amount_agorot: -original.amount_agorot,
    source: null,
    effective_date: original.effective_date,
    reverses_entry_id: original.id,
    note: '',
    ...fields,
  });

const withdrawal = entryOf({
  id: 9,
  kind: 'withdrawal',
  amount_agorot: -43750,
  source: null,
  group_id: 'g',
  effective_date: '2026-12-02',
});
const penalty = entryOf({
  id: 10,
  kind: 'penalty',
  amount_agorot: -5000,
  source: null,
  group_id: 'g',
  effective_date: '2026-12-02',
});
const tax = entryOf({
  id: 11,
  kind: 'tax',
  amount_agorot: -1250,
  source: null,
  group_id: 'g',
  effective_date: '2026-12-02',
});

const renderForm = (options: Parameters<typeof renderMoneyForm>[1] & { entries?: Entry[] } = {}) => {
  const { entries, ...rest } = options;
  return renderMoneyForm(<ReversalForm />, {
    ...rest,
    params: { entryId: '9' },
    api: {
      'GET /api/v1/plans/7/entries': { body: entries ?? [deposit] },
      'POST /api/v1/entries/9/reversal': { body: [reversalOf(deposit)] },
      ...rest.api,
    },
  });
};

describe('ReversalForm', () => {
  it.each([
    ['en', 'desktop'],
    ['en', 'phone'],
    ['he', 'desktop'],
    ['he', 'phone'],
  ] as const)('offers the same controls in %s at %s width', async (lang, viewport) => {
    renderForm({ lang, viewport });
    await screen.findByLabelText(lang === 'en' ? 'Reason (optional)' : 'סיבה (לא חובה)');
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    expect(
      screen.getByRole('button', { name: lang === 'en' ? 'Continue to review' : 'המשך לבדיקה' }),
    ).toBeEnabled();
    expect(
      screen.queryByRole('button', { name: lang === 'en' ? 'Confirm reversal' : 'אישור ביטול' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: lang === 'en' ? 'Cancel' : 'ביטול' })).toHaveAttribute(
      'href',
      '/parent/plans/7',
    );
    expect(
      screen.getByRole('heading', { level: 1, name: lang === 'en' ? 'Reverse an entry' : 'ביטול רשומה' }),
    ).toBeInTheDocument();
  });

  it('shows the entry and previews the reversal on arrival', async () => {
    const { user, api } = renderForm();
    const card = (await screen.findByText('The entry to reverse')).closest('section') as HTMLElement;
    expect(within(card).getByText('Deposit')).toBeInTheDocument();
    expect(within(card).getByText(/40\.00/)).toBeInTheDocument();
    expect(within(card).getByText(/02\/12\/2026/)).toBeInTheDocument();
    expect(within(card).getByText(/Saturday/)).toBeInTheDocument();
    await toReview(user);
    const panel = (await screen.findByText('Deposit cancelled', undefined, SLOW)).closest(
      'section',
    ) as HTMLElement;
    expect(within(panel).getByText('Deposit cancelled').closest('div')).toHaveTextContent(/[-−]\s*₪?40\.00/);
    expect(within(panel).getByText('New balance').closest('div')).toHaveTextContent('960.00');
    expect(within(panel).getByText(/Interest already credited is not recalculated/)).toBeInTheDocument();
    const dry = api.calls.filter((call) => call.method === 'POST');
    expect(dry).toHaveLength(1); // going to Review asks nothing new
    expect(dry[0]?.query).toBe('dry_run=true');
    expect(dry[0]?.headers['idempotency-key']).toBeUndefined();
    expect(dry[0]?.body).toEqual({ note: '' });
    expect(screen.getByRole('button', { name: 'Confirm reversal' })).toBeEnabled();
  });

  it('lists the linked penalty and tax reversals for a withdrawal', async () => {
    const { user } = renderForm({
      entries: [withdrawal, penalty, tax],
      api: {
        'POST /api/v1/entries/9/reversal': {
          body: [reversalOf(withdrawal), reversalOf(penalty), reversalOf(tax)],
        },
      },
    });
    await toReview(user);
    const panel = (await screen.findByText('Withdrawal cancelled', undefined, SLOW)).closest(
      'section',
    ) as HTMLElement;
    expect(within(panel).getByText('Withdrawal cancelled').closest('div')).toHaveTextContent(
      /\+\s*₪?437\.50/,
    );
    expect(within(panel).getByText('Penalty cancelled').closest('div')).toHaveTextContent(/\+\s*₪?50\.00/);
    expect(within(panel).getByText('Tax cancelled').closest('div')).toHaveTextContent(/\+\s*₪?12\.50/);
    expect(within(panel).getAllByText(/02\/12\/2026/).length).toBeGreaterThanOrEqual(3);
    expect(within(panel).getByText('New balance').closest('div')).toHaveTextContent('1,500.00');
  });

  it('names the other plan for a rollover', async () => {
    const payout = entryOf({
      id: 9,
      kind: 'payout',
      amount_agorot: -39156,
      source: null,
      group_id: 'g',
      effective_date: '2026-12-02',
    });
    const arrived = entryOf({ id: 12, plan_id: 8, amount_agorot: 39156, source: 'rollover', group_id: 'g' });
    const { user } = renderForm({
      plan: maturedPlanFixture,
      entries: [payout],
      api: {
        'GET /api/v1/plans/8': { body: { ...planFixture, id: 8, name: 'Summer' } },
        'POST /api/v1/entries/9/reversal': { body: [reversalOf(payout), reversalOf(arrived)] },
      },
    });
    await toReview(user);
    const row = await screen.findByText('Deposit in \u2068Summer\u2069 cancelled', undefined, SLOW);
    expect(row.closest('div')).toHaveTextContent(/[-−]\s*₪?391\.56/);
    expect(screen.getByText('Payout cancelled').closest('div')).toHaveTextContent(/\+\s*₪?391\.56/);
  });

  it('falls back to a generic label when the other plan’s name is unknown', async () => {
    const payout = entryOf({ id: 9, kind: 'payout', amount_agorot: -39156, source: null, group_id: 'g' });
    const arrived = entryOf({ id: 12, plan_id: 8, amount_agorot: 39156, source: 'rollover', group_id: 'g' });
    const { user } = renderForm({
      plan: maturedPlanFixture,
      entries: [payout],
      api: {
        'GET /api/v1/plans/8': apiError(404, 'not_found'),
        'POST /api/v1/entries/9/reversal': { body: [reversalOf(payout), reversalOf(arrived)] },
      },
    });
    await toReview(user);
    expect(
      await screen.findByText('Deposit in the other plan cancelled', undefined, SLOW),
    ).toBeInTheDocument();
  });

  it('says to reverse the payout when a rollover deposit is not reversible on its own', async () => {
    const arrived = entryOf({ id: 9, amount_agorot: 39156, source: 'rollover' });
    renderForm({
      entries: [arrived],
      api: { 'POST /api/v1/entries/9/reversal': apiError(409, 'not_reversible') },
    });
    expect(await screen.findByRole('alert', undefined, SLOW)).toHaveTextContent(
      'Reverse the payout it came from',
    );
  });

  it.each([
    ['already_reversed', 409, 'This action has already been reversed.'],
    ['not_reversible', 409, 'This action cannot be reversed.'],
    ['negative_balance', 409, 'has already been used'],
  ] as const)('%s is explained in words', async (code, status, text) => {
    const { user } = renderForm({ api: { 'POST /api/v1/entries/9/reversal': apiError(status, code) } });
    expect(await screen.findByRole('alert', undefined, SLOW)).toHaveTextContent(text);
    await user.click(screen.getByRole('button', { name: 'Continue to review' }));
    expect(screen.queryByRole('button', { name: 'Confirm reversal' })).not.toBeInTheDocument();
  });

  it('says so when the entry does not belong to the plan', async () => {
    renderForm({ entries: [] });
    expect(await screen.findByRole('heading', { level: 1, name: "We can't find that" })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
  });

  it('confirm records the reversal and shows the receipt', async () => {
    const { user, api } = renderApp({
      path: '/parent/plans/7/entries/9/reverse',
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
        'GET /api/v1/plans/7/entries': { body: [deposit] },
        'GET /api/v1/plans/7/series': { body: { history: [], projection: [] } },
        'GET /api/v1/users': { body: usersFixture },
        'POST /api/v1/entries/9/reversal': { body: [reversalOf(deposit)] },
      },
    });
    await user.type(await screen.findByLabelText('Reason (optional)'), 'Entered twice');
    await toReview(user);
    const confirm = screen.getByRole('button', { name: 'Confirm reversal' });
    await waitFor(() => expect(confirm).toBeEnabled(), SLOW);
    await user.click(confirm);
    expect(await screen.findByText('The entry was reversed.', undefined, SLOW)).toBeInTheDocument();
    const real = api.calls.find((call) => call.method === 'POST' && call.query === '');
    expect(real?.body).toEqual({ note: 'Entered twice' });
    expect(real?.headers['idempotency-key']).toMatch(/^[0-9a-f-]{36}$/);
    expect(screen.queryByLabelText('Reason (optional)')).not.toBeInTheDocument();
  });

  /** The summary as the page loaded it, then whatever the read after the commit gets. */
  function renderWithLaterSummary(later: MockReply) {
    let reads = 0;
    return renderForm({
      api: { 'GET /api/v1/plans/7/summary': () => (reads++ === 0 ? { body: summaryFixture } : later) },
    });
  }

  async function confirmReversal(user: ReturnType<typeof renderForm>['user']) {
    await toReview(user);
    await user.click(screen.getByRole('button', { name: 'Confirm reversal' }));
    const heading = await screen.findByRole('heading', { level: 2, name: 'Entry reversed' }, SLOW);
    return heading.closest('section') as HTMLElement;
  }

  it('states the balance read after the commit, not the one from page load plus the reversal', async () => {
    // Another parent deposited 500.00 while this one was reading.
    const { user } = renderWithLaterSummary({ body: { ...summaryFixture, balance_agorot: 146000 } });
    const receipt = await confirmReversal(user);
    expect(within(receipt).getByText('New balance').closest('div')).toHaveTextContent('1,460.00');
    expect(screen.getByText('Balance after').closest('div')).toHaveTextContent('1,460.00');
  });

  it('leaves the balance out, without looking failed or sending again, when that read fails', async () => {
    const { user, api } = renderWithLaterSummary(apiError(500, 'internal'));
    const receipt = await confirmReversal(user);
    expect(receipt).toHaveTextContent('The entry was reversed.');
    expect(screen.queryByText('New balance')).not.toBeInTheDocument();
    expect(within(screen.getByRole('complementary')).queryByText(/Balance|₪/)).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(api.calls.filter((call) => call.method === 'POST' && call.query === '')).toHaveLength(1);
  });
});
