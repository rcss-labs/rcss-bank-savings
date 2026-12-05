import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { DepositRequest, Lang } from '@/lib/api';
import { type Message, translate } from '@/lib/i18n';
import { renderScreen, TEST_KID } from '@/test/render';
import { request } from './fixtures';
import { MyRequests } from './index';
import { kidRequestsMessages } from './messages';

const LIST = '/api/v1/kids/2/deposit-requests';

const renderMine = (
  requests: DepositRequest[],
  lang: Lang = 'en',
  viewport: 'phone' | 'desktop' = 'desktop',
) =>
  renderScreen(<MyRequests />, {
    me: TEST_KID,
    lang,
    viewport,
    api: { [`GET ${LIST}`]: { body: requests } },
  });

const messageText = (message: Message) =>
  typeof message === 'string' ? message : Object.values(message).join(' ');
const t = (lang: Lang, key: keyof typeof kidRequestsMessages.en) => translate(kidRequestsMessages, lang, key);

describe('MyRequests', () => {
  it('parity: every message has a Hebrew and an English value, and only the right script', () => {
    const hebrew = /[֐-׿]/;
    expect(Object.keys(kidRequestsMessages.he).sort()).toEqual(Object.keys(kidRequestsMessages.en).sort());
    for (const [key, message] of Object.entries(kidRequestsMessages.he)) {
      expect(hebrew.test(messageText(message)), `he.${key}`).toBe(true);
    }
    for (const [key, message] of Object.entries(kidRequestsMessages.en)) {
      expect(hebrew.test(messageText(message)), `en.${key}`).toBe(false);
    }
  });

  describe.each([
    ['en', 'desktop'],
    ['he', 'phone'],
  ] as const)('in %s at %s', (lang, viewport) => {
    it.each([
      ['pending', {}, 'status_pending'],
      ['deposited', {}, 'status_deposited'],
      ['deposited and reversed', { deposit_reversed: true }, 'status_reversed'],
      ['declined', {}, 'status_declined'],
      ['cancelled', {}, 'status_cancelled'],
      ['expired', {}, 'status_expired'],
    ] as const)('shows each status in words: %s', async (name, extra, key) => {
      const status = name.startsWith('deposited') ? 'deposited' : name;
      renderMine([request({ status: status as DepositRequest['status'], ...extra })], lang, viewport);
      expect(await screen.findByRole('heading', { name: t(lang, 'my_heading') })).toBeInTheDocument();
      expect(await screen.findByText(t(lang, key))).toBeInTheDocument();
    });
  });

  it('shows the decline reason', async () => {
    renderMine([request({ status: 'declined', decline_reason: 'Not this month' })]);
    expect(await screen.findByText('Declined')).toBeInTheDocument();
    expect(screen.getByText('Not this month')).toBeInTheDocument();
  });

  it('lists date, plan, amount and source, newest first, and cancels only waiting rows', async () => {
    renderMine([
      request({
        id: 1,
        created_at: '2026-11-01T09:00:00Z',
        created_on: '2026-11-01',
        status: 'deposited',
        amount_agorot: 5000,
      }),
      request({
        id: 2,
        created_at: '2026-12-03T09:00:00Z',
        created_on: '2026-12-03',
        amount_agorot: 2000,
        source: 'external',
      }),
    ]);
    const table = await screen.findByRole('table');
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows[0]).toHaveTextContent('20.00');
    expect(rows[0]).toHaveTextContent('Gift money');
    expect(rows[0]).toHaveTextContent('Bike');
    expect(rows[1]).toHaveTextContent('50.00');
    expect(
      within(rows[0] as HTMLElement).getByRole('button', { name: 'Cancel request' }),
    ).toBeInTheDocument();
    expect(within(rows[1] as HTMLElement).queryByRole('button')).toBeNull();
  });

  it('renders nothing with no requests', async () => {
    const { api } = renderMine([]);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(api.calls).toHaveLength(1);
    expect(screen.queryByRole('heading')).toBeNull();
  });

  it("another kid's data is never requested", async () => {
    const { api } = renderMine([request()]);
    await screen.findByRole('heading', { name: 'My requests' });
    for (const call of api.calls) expect(call.path).toBe(LIST);
  });
});
