import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FlashProvider, useFlash } from '@/app/flash';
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

function FlashProbe() {
  return <output aria-label="flash">{useFlash().flash?.message ?? ''}</output>;
}

const SLOW = { timeout: 3000 };
const result = {
  ...depositResultFixture,
  balance_after_agorot: 104000,
  monthly_cap_remaining_agorot: 8000,
  total_cap_remaining_agorot: 115800,
};

const renderApprove = (
  options: {
    requests?: unknown[];
    approve?: MockReply;
    decline?: MockReply;
    path?: string;
    lang?: 'en' | 'he';
    plan?: object;
  } = {},
) =>
  renderScreen(
    <FlashProvider>
      <RouteParamsContext value={{ requestId: '11' }}>
        <ApproveRequest />
        <Where />
        <FlashProbe />
      </RouteParamsContext>
    </FlashProvider>,
    {
      lang: options.lang ?? 'en',
      path: options.path ?? '/parent/requests/11/approve',
      api: {
        'GET /api/v1/deposit-requests': { body: options.requests ?? [pendingRequest] },
        'GET /api/v1/plans/7': { body: options.plan ?? planFixture },
        'GET /api/v1/plans/7/summary': { body: summaryFixture },
        'GET /api/v1/users': { body: usersFixture },
        'POST /api/v1/deposit-requests/11/decline': options.decline ?? {
          body: { ...pendingRequest, status: 'declined' },
        },
        'POST /api/v1/deposit-requests/11/approve': options.approve ?? { body: result },
      },
    },
  );

const posts = (api: ReturnType<typeof renderApprove>['api']) =>
  api.calls.filter((call) => call.method === 'POST');

describe('ApproveRequest', () => {
  it('names the real target on the back link', async () => {
    renderApprove();
    expect(await screen.findByRole('link', { name: 'Back to the overview' })).toHaveAttribute(
      'href',
      '/parent',
    );
  });

  it('names the plan when the parent came from it', async () => {
    renderApprove({ path: '/parent/requests/11/approve?back=%2Fparent%2Fplans%2F7' });
    expect(await screen.findByRole('link', { name: 'Back to the plan' })).toHaveAttribute(
      'href',
      '/parent/plans/7',
    );
  });

  it('ignores a back target that only starts like the parent area', async () => {
    renderApprove({ path: '/parent/requests/11/approve?back=%2Fparentx' });
    expect(await screen.findByRole('link', { name: 'Back to the overview' })).toHaveAttribute(
      'href',
      '/parent',
    );
  });

  it('declining an already handled request says so, not that it was declined', async () => {
    const { user } = renderApprove({
      approve: apiError(409, 'cap_exceeded'),
      decline: apiError(409, 'request_not_pending'),
    });
    await user.click(await screen.findByRole('button', { name: 'Decline' }, SLOW));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Decline' }));
    await waitFor(() =>
      expect(screen.getByLabelText('flash')).toHaveTextContent('This request was already handled.'),
    );
    expect(screen.getByLabelText('flash')).not.toHaveTextContent('declined');
  });

  it.each(['en', 'he'] as const)('has one confirm and no inputs in %s', async (lang) => {
    renderApprove({ lang });
    await screen.findByRole('heading', { level: 1 });
    await screen.findByRole('button', { name: lang === 'en' ? 'Approve' : 'אישור הבקשה' });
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

  it('draws the stamp chosen for the plan', async () => {
    renderApprove({ plan: { ...planFixture, emblem: 'rocket' } });
    await screen.findByRole('button', { name: 'Approve' }, SLOW);
    expect(document.querySelector('svg[data-emblem="rocket"]')).toBeInTheDocument();
  });

  it('names the plan and the kid under the title', async () => {
    renderApprove();
    await screen.findByRole('button', { name: 'Approve' }, SLOW);
    expect(document.querySelector('[data-page] [data-surface="brand"]')).toHaveTextContent(
      /Into .?Bike.?, .?Noa/,
    );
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
    const real = posts(api)[1];
    expect(real?.headers['idempotency-key']).toBeTruthy();
    expect(real?.query).toBe('');
    expect(real?.body === undefined || JSON.stringify(real.body) === '{}').toBe(true);
    expect(JSON.stringify(real?.body ?? {})).not.toMatch(/amount|plan|source/);
  });

  it('request_not_pending says it was already handled', async () => {
    renderApprove({ approve: apiError(409, 'request_not_pending') });
    expect(await screen.findByText(/already handled/i, undefined, SLOW)).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Back to the overview' }).at(-1)).toHaveAttribute(
      'href',
      '/parent',
    );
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

  it('shows a receipt whose way out is the page it came from', async () => {
    const { api, user } = renderApprove({ path: '/parent/requests/11/approve?back=%2Fparent%2Fplans%2F7' });
    const confirm = await screen.findByRole('button', { name: 'Approve' });
    await waitFor(() => expect(confirm).toBeEnabled(), SLOW);
    await user.click(confirm);
    const heading = await screen.findByRole('heading', { name: 'Request approved, deposit recorded' });
    const receipt = heading.closest('section') as HTMLElement;
    expect(receipt).toHaveTextContent('Saturday money');
    expect(receipt).toHaveTextContent('1,040.00');
    expect(receipt).toHaveTextContent('Recording it does not move any cash');
    expect(screen.getByRole('link', { name: 'Back to the plan' })).toHaveAttribute('href', '/parent/plans/7');
    expect(screen.getByLabelText('where')).toHaveTextContent('/parent/requests/11/approve');
    expect(posts(api)).toHaveLength(2);
  });
});
