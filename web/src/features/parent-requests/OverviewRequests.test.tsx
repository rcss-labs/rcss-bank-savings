import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Overview, OverviewKid } from '@/lib/api';
import type { Message } from '@/lib/i18n';
import { isolate } from '@/lib/i18n/isolate';
import { renderScreen } from '@/test/render';
import { olderRequest, pendingRequest, todayRequest } from './fixtures';
import { OverviewRequests } from './index';
import { parentRequestsMessages } from './messages';

const kid = (fields: Partial<OverviewKid>): OverviewKid => ({
  kid_id: 2,
  display_name: 'Noa',
  total_saved: 0,
  pocket_money_deposited: 0,
  hasnt_asked: false,
  min_saving: 0,
  shortfall: false,
  matured: [],
  awards_waiting: [],
  ...fields,
});

const textOf = (message: Message) =>
  typeof message === 'string' ? message : Object.values(message).join(' ');

const LIST = { name: 'Deposit requests waiting for approval, oldest first' };

const renderList = (
  requests: unknown[],
  overview: Overview = { kids: [kid({})] },
  lang: 'en' | 'he' = 'en',
) =>
  renderScreen(<OverviewRequests overview={overview} onChanged={() => {}} />, {
    lang,
    api: { 'GET /api/v1/deposit-requests': { body: requests } },
  });

describe('OverviewRequests', () => {
  it('focus lands on the heading after a decline', async () => {
    let list = [pendingRequest, olderRequest];
    const { user } = renderScreen(<OverviewRequests overview={{ kids: [kid({})] }} onChanged={() => {}} />, {
      lang: 'en',
      api: {
        'GET /api/v1/deposit-requests': () => ({ body: list }),
        'POST /api/v1/deposit-requests/11/decline': () => {
          list = [olderRequest];
          return { body: { ...pendingRequest, status: 'declined' } };
        },
      },
    });
    const buttons = await screen.findAllByRole('button', { name: /Decline the request of/ });
    await user.click(buttons[1] as HTMLElement);
    await user.click(await screen.findByRole('button', { name: 'Decline' }));
    const heading = await screen.findByRole('heading', { name: 'Requests waiting (1)' });
    await waitFor(() => expect(heading).toHaveFocus());
  });

  it('keeps the notice and focuses it when the last request is declined', async () => {
    let list = [pendingRequest];
    const { user } = renderScreen(<OverviewRequests overview={{ kids: [kid({})] }} onChanged={() => {}} />, {
      lang: 'en',
      api: {
        'GET /api/v1/deposit-requests': () => ({ body: list }),
        'POST /api/v1/deposit-requests/11/decline': () => {
          list = [];
          return { body: { ...pendingRequest, status: 'declined' } };
        },
      },
    });
    await user.click(await screen.findByRole('button', { name: /Decline the request of/ }));
    await user.click(await screen.findByRole('button', { name: 'Decline' }));
    const notice = await screen.findByText('The request is declined.');
    expect(screen.queryByRole('list', LIST)).not.toBeInTheDocument();
    await waitFor(() => expect(notice.closest('[tabindex]')).toHaveFocus());
  });

  it('parity: every message has a Hebrew and an English value, and only the right script', () => {
    const hebrew = /[֐-׿]/;
    expect(Object.keys(parentRequestsMessages.he).sort()).toEqual(
      Object.keys(parentRequestsMessages.en).sort(),
    );
    for (const [key, message] of Object.entries(parentRequestsMessages.he)) {
      expect(hebrew.test(textOf(message)), `he.${key}`).toBe(true);
    }
    for (const [key, message] of Object.entries(parentRequestsMessages.en)) {
      expect(hebrew.test(textOf(message)), `en.${key}`).toBe(false);
    }
  });

  it('lists waiting requests oldest first with kid, plan, amount, note and age', async () => {
    // The server lists newest first; the screen sorts oldest first.
    const { api } = renderList([todayRequest, pendingRequest, olderRequest]);
    const rows = within(await screen.findByRole('list', LIST)).getAllByRole('listitem');
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent('Amit');
    expect(rows[0]).toHaveTextContent('Trip');
    expect(rows[0]).toHaveTextContent('250.00');
    expect(rows[0]).toHaveTextContent('4 days ago');
    expect(rows[1]).toHaveTextContent('Noa');
    expect(rows[1]).toHaveTextContent('Saturday money');
    expect(rows[1]).toHaveTextContent('2 days ago');
    expect(rows[2]).toHaveTextContent('today');
    expect(within(rows[1] as HTMLElement).getByRole('link', { name: 'Bike' })).toHaveAttribute(
      'href',
      '/parent/plans/7',
    );
    expect(api.calls[0]?.query).toBe('status=pending');
  });

  it('marks each with the approve-by date and month', async () => {
    renderList([pendingRequest]);
    expect(
      await screen.findByText(`approve by the ${isolate('31')} so it counts for ${isolate('December')}`),
    ).toBeInTheDocument();
  });

  it('the heading carries the count', async () => {
    renderList([olderRequest, pendingRequest]);
    expect(await screen.findByRole('heading', { name: 'Requests waiting (2)' })).toBeInTheDocument();
  });

  it('gives each row Approve (a link) and Decline (a button)', async () => {
    renderList([pendingRequest]);
    expect(await screen.findByRole('link', { name: /Approve/ })).toHaveAttribute(
      'href',
      '/parent/requests/11/approve',
    );
    expect(screen.getByRole('button', { name: /Decline/ })).toBeInTheDocument();
  });

  it('renders nothing with none waiting', async () => {
    const { api } = renderList([]);
    await screen.findByText((_, element) => element === document.body);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(api.calls).toHaveLength(1);
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('lists the kids who have not asked', async () => {
    renderList([], {
      kids: [
        kid({ kid_id: 2, display_name: 'Noa', hasnt_asked: true }),
        kid({ kid_id: 3, display_name: 'Amit' }),
      ],
    });
    const section = (await screen.findByRole('heading', { name: "Hasn't asked yet this month" })).closest(
      'section',
    ) as HTMLElement;
    expect(within(section).getByText('Noa')).toBeInTheDocument();
    expect(within(section).queryByText('Amit')).not.toBeInTheDocument();
  });

  it("shows no hasn't-asked section when no kid has it", async () => {
    renderList([pendingRequest], { kids: [kid({})] });
    await screen.findByRole('list', LIST);
    expect(screen.queryByRole('heading', { name: "Hasn't asked yet this month" })).not.toBeInTheDocument();
  });

  it('notes and names are isolated user text', async () => {
    renderList([{ ...pendingRequest, note: 'שלום <b>x</b>', kid_name: 'דנה' }]);
    const note = await screen.findByText('שלום <b>x</b>');
    expect(note.closest('bdi')).toHaveAttribute('dir', 'auto');
    expect(screen.getByText('דנה').closest('bdi')).toHaveAttribute('dir', 'auto');
    expect(screen.getByText('Bike').closest('bdi')).toHaveAttribute('dir', 'auto');
  });
});
