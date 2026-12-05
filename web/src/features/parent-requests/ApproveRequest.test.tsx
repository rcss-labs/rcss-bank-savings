import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FlashProvider } from '@/app/flash';
import { RouteParamsContext } from '@/app/params';
import {
  depositResultFixture,
  planFixture,
  summaryFixture,
  usersFixture,
} from '@/features/money-forms/fixtures';
import { useLocation } from '@/lib/router';
import { apiError, type MockReply } from '@/test/mockApi';
import { renderScreen } from '@/test/render';
import { pendingRequest } from './fixtures';
import { ApproveRequest } from './index';

function Where() {
  return <output aria-label="where">{useLocation().pathname}</output>;
}

const SLOW = { timeout: 3000 };
const result = {
  ...depositResultFixture,
  balance_after_agorot: 104000,
  monthly_cap_remaining_agorot: 8000,
  total_cap_remaining_agorot: 115800,
};

const renderApprove = (
  options: { requests?: unknown[]; approve?: MockReply; path?: string; lang?: 'en' | 'he' } = {},
) =>
  renderScreen(
    <FlashProvider>
      <RouteParamsContext value={{ requestId: '11' }}>
        <ApproveRequest />
        <Where />
      </RouteParamsContext>
    </FlashProvider>,
    {
      lang: options.lang ?? 'en',
      path: options.path ?? '/parent/requests/11/approve',
      api: {
        'GET /api/v1/deposit-requests': { body: options.requests ?? [pendingRequest] },
        'GET /api/v1/plans/7': { body: planFixture },
        'GET /api/v1/plans/7/summary': { body: summaryFixture },
        'GET /api/v1/users': { body: usersFixture },
        'POST /api/v1/deposit-requests/11/approve': options.approve ?? { body: result },
      },
    },
  );

const posts = (api: ReturnType<typeof renderApprove>['api']) =>
  api.calls.filter((call) => call.method === 'POST');

describe('ApproveRequest', () => {
  it.each(['en', 'he'] as const)('has one confirm and no inputs in %s', async (lang) => {
    renderApprove({ lang });
    await screen.findByRole('heading', { level: 1 });
    await screen.findByRole('button', { name: lang === 'en' ? 'Approve' : 'אישור' });
    expect(screen.queryAllByRole('textbox')).toHaveLength(0);
  });

  it('shows the request and no editable field', async () => {
    renderApprove();
    expect(await screen.findByText('Saturday money')).toBeInTheDocument();
    const card = screen.getByText('Saturday money').closest('section') as HTMLElement;
    expect(card).toHaveTextContent('Noa');
    expect(card).toHaveTextContent('Bike');
    expect(card).toHaveTextContent('40.00');
    expect(card).toHaveTextContent('Pocket money');
    expect(card).toHaveTextContent('03/12/2026');
    expect(
      screen.getByText('You approve it exactly as asked. If something is wrong, decline it and say why.'),
    ).toBeInTheDocument();
    expect(screen.queryAllByRole('textbox')).toHaveLength(0);
    expect(screen.queryAllByRole('spinbutton')).toHaveLength(0);
  });

  it('previews the new balance and the cap left from the dry run', async () => {
    const { api } = renderApprove();
    const panel = (await screen.findByText('New balance', undefined, SLOW)).closest('section') as HTMLElement;
    expect(within(panel).getByText('New balance').closest('div')).toHaveTextContent('1,040.00');
    expect(within(panel).getByText('Monthly cap remaining').closest('div')).toHaveTextContent('80.00');
    expect(within(panel).getByText('Total cap remaining').closest('div')).toHaveTextContent('1,158.00');
    expect(posts(api)[0]?.query).toBe('dry_run=true');
  });

  it('confirm sends no amount, plan or source, with an Idempotency-Key', async () => {
    const { api, user } = renderApprove();
    const confirm = await screen.findByRole('button', { name: 'Approve' });
    await waitFor(() => expect(confirm).toBeEnabled(), SLOW);
    await user.click(confirm);
    await waitFor(() => expect(posts(api)).toHaveLength(2));
    await waitFor(() => expect(screen.getByLabelText('where')).toHaveTextContent('/parent'));
    const real = posts(api)[1];
    expect(real?.headers['idempotency-key']).toBeTruthy();
    expect(real?.query).toBe('');
    expect(real?.body === undefined || JSON.stringify(real.body) === '{}').toBe(true);
    expect(JSON.stringify(real?.body ?? {})).not.toMatch(/amount|plan|source/);
  });

  it('request_not_pending says it was already handled', async () => {
    renderApprove({ approve: apiError(409, 'request_not_pending') });
    expect(await screen.findByText(/already handled/i, undefined, SLOW)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to the overview' })).toHaveAttribute('href', '/parent');
  });

  it('says it was already handled when the request is not pending', async () => {
    renderApprove({ requests: [{ ...pendingRequest, status: 'declined' }] });
    expect(await screen.findByText(/already handled/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();
  });

  it('cap_exceeded keeps the request and offers Decline', async () => {
    renderApprove({ approve: apiError(409, 'cap_exceeded') });
    const decline = await screen.findByRole('button', { name: 'Decline' }, SLOW);
    expect(decline).toBeInTheDocument();
    expect(screen.getByText('Saturday money')).toBeInTheDocument();
    expect(screen.queryByText(/already handled/i)).not.toBeInTheDocument();
  });

  it('plan_not_active says the request expired', async () => {
    renderApprove({ approve: apiError(409, 'plan_not_active') });
    expect(
      await screen.findByText('This plan has ended, so the request has expired.', undefined, SLOW),
    ).toBeInTheDocument();
  });

  it('returns to the page it came from after approving', async () => {
    const { api, user } = renderApprove({ path: '/parent/requests/11/approve?back=%2Fparent%2Fplans%2F7' });
    const confirm = await screen.findByRole('button', { name: 'Approve' });
    await waitFor(() => expect(confirm).toBeEnabled(), SLOW);
    await user.click(confirm);
    await waitFor(() => expect(posts(api)).toHaveLength(2));
    await waitFor(() => expect(screen.getByLabelText('where')).toHaveTextContent('/parent/plans/7'));
  });
});
