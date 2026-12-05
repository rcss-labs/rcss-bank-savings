import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { DepositRequest, Plan, RequestOptions } from '@/lib/api';
import { apiError, type mockApi } from '@/test/mockApi';
import { renderScreen, TEST_KID } from '@/test/render';
import { bothSources, plan, request, summary } from './fixtures';
import { PlanRequests } from './index';

const OPTIONS = '/api/v1/plans/7/deposit-request-options';
const PENDING = '/api/v1/kids/2/deposit-requests?status=pending&plan_id=7';

type Setup = {
  plan?: Partial<Plan>;
  options?: Partial<RequestOptions>;
  pending?: DepositRequest[];
  lang?: 'en' | 'he';
  extra?: Parameters<typeof mockApi>[0];
};

function renderRequests(setup: Setup = {}) {
  return renderScreen(<PlanRequests plan={{ ...plan, ...setup.plan }} summary={summary} />, {
    me: TEST_KID,
    lang: setup.lang ?? 'en',
    api: {
      [`GET ${OPTIONS}`]: { body: { ...bothSources, ...setup.options } },
      [`GET ${PENDING}`]: { body: setup.pending ?? [] },
      ...setup.extra,
    },
  });
}

describe('PlanRequests', () => {
  it('offers Ask to deposit on a plan that can be asked for', async () => {
    renderRequests();
    const link = await screen.findByRole('link', { name: 'Ask to deposit' });
    expect(link).toHaveAttribute('href', '/plans/7/ask');
  });

  it.each(['plan_not_active', 'no_source'] as const)(
    'offers nothing on a matured plan or a rollover-only plan (%s)',
    async (reason) => {
      const { api } = renderRequests({ options: { can_ask: false, reason, sources: [], max_agorot: null } });
      await waitFor(() => expect(api.calls).toHaveLength(2));
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(screen.queryByRole('link', { name: 'Ask to deposit' })).toBeNull();
      expect(screen.queryByRole('heading')).toBeNull();
    },
  );

  it('hides the button when the feature is off but still lists waiting requests', async () => {
    renderRequests({
      options: { can_ask: false, reason: 'feature_disabled', sources: [], max_agorot: null },
      pending: [request({ amount_agorot: 2500 })],
    });
    expect(await screen.findByRole('heading', { name: 'Waiting for a parent' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Ask to deposit' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Cancel request' })).toBeInTheDocument();
  });

  it('lists pending requests with amount, source and note', async () => {
    renderRequests({
      pending: [
        request({ amount_agorot: 2000, source: 'pocket_money', note: 'For the lock' }),
        request({ amount_agorot: 1500, source: 'external', note: '', created_on: '2026-12-02' }),
      ],
    });
    const list = await screen.findByRole('list', { name: 'Deposit requests waiting for a parent' });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('20.00');
    expect(items[0]).toHaveTextContent('Pocket money');
    expect(items[0]).toHaveTextContent('For the lock');
    expect(items[1]).toHaveTextContent('15.00');
    expect(items[1]).toHaveTextContent('Gift money');
  });

  it('cancel asks first, then calls cancel and reloads', async () => {
    const waiting = request({ id: 41, amount_agorot: 2000 });
    let cancelled = false;
    const { api, user } = renderRequests({
      extra: {
        [`GET ${PENDING}`]: () => ({ body: cancelled ? [] : [waiting] }),
        'POST /api/v1/deposit-requests/41/cancel': () => {
          cancelled = true;
          return { body: { ...waiting, status: 'cancelled' } };
        },
      },
    });
    await user.click(await screen.findByRole('button', { name: 'Cancel request' }));
    const dialog = await screen.findByRole('dialog', { name: 'Cancel this request?' });
    expect(api.calls.some((call) => call.path.endsWith('/cancel'))).toBe(false);
    await user.click(within(dialog).getByRole('button', { name: 'Yes, cancel it' }));
    await waitFor(() => expect(api.calls.some((call) => call.path.endsWith('/41/cancel'))).toBe(true));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Waiting for a parent' })).toBeNull());
    expect(
      api.calls.filter((call) => call.method === 'GET' && call.query.startsWith('status=pending')),
    ).toHaveLength(2);
  });

  it('says a parent already answered when the request is no longer pending', async () => {
    const waiting = request({ id: 42 });
    let answered = false;
    const { user } = renderRequests({
      extra: {
        [`GET ${PENDING}`]: () => ({ body: answered ? [] : [waiting] }),
        'POST /api/v1/deposit-requests/42/cancel': () => {
          answered = true;
          return apiError(409, 'request_not_pending');
        },
      },
    });
    await user.click(await screen.findByRole('button', { name: 'Cancel request' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Yes, cancel it' }));
    expect(await screen.findByText('A parent has already answered this request.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel request' })).toBeNull();
  });

  it('a note is rendered as isolated user text', async () => {
    const note = 'לקנות lock לאופניים';
    renderRequests({ pending: [request({ note })] });
    const text = await screen.findByText(note);
    expect(text.closest('bdi')).toHaveAttribute('dir', 'auto');
  });

  it('speaks Hebrew', async () => {
    renderRequests({ lang: 'he', pending: [request()] });
    expect(await screen.findByRole('link', { name: 'לבקש הפקדה' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'מחכה להורה' })).toBeInTheDocument();
  });
});
