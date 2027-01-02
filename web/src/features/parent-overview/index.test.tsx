import { act, screen, waitFor, within } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { clearSlots, registerSlot } from '@/app/slots';
import { planFixture } from '@/features/money-forms/fixtures';
import { todayIso } from '@/features/parent-rewards/challenges/kinds';
import type { Overview } from '@/lib/api';
import type { Message } from '@/lib/i18n';
import { apiError } from '@/test/mockApi';
import { renderScreen, TEST_PARENT } from '@/test/render';
import ParentOverview from '.';
import { overviewMessages } from './messages';

const overview: Overview = {
  kids: [
    {
      kid_id: 1,
      display_name: 'Noa',
      total_saved: 41260,
      pocket_money_deposited: 4000,
      hasnt_asked: false,
      min_saving: 2000,
      shortfall: false,
      matured: [],
      awards_waiting: [],
    },
    {
      kid_id: 2,
      display_name: 'Amit',
      total_saved: 130310,
      pocket_money_deposited: 1000,
      hasnt_asked: false,
      min_saving: 2000,
      shortfall: true,
      matured: [{ plan_id: 7, name: 'Trip to Eilat', balance: 65900, matures_on: '2026-12-03' }],
      awards_waiting: [],
    },
  ],
};

const figures = {
  owed_now: 171570,
  owed_now_after_tax: 170000,
  at_maturity_no_deposits: 180000,
  at_maturity_no_deposits_after_tax: 178000,
  at_maturity_with_deposits: 250000,
  at_maturity_with_deposits_after_tax: 240000,
  no_monthly_cap: false,
};
const liability = {
  plans: [{ plan_id: 7, kid_id: 2, kid_name: 'Amit', name: 'Trip to Eilat', ...figures, owed_now: 65900 }],
  totals: figures,
  bonuses: {},
};
const plans = [
  { ...planFixture, id: 7, kid_id: 2, name: 'Trip to Eilat', status: 'matured', matures_on: '2026-12-03' },
  { ...planFixture, id: 8, kid_id: 2, name: 'Old plan', status: 'closed' },
];

const renderOverview = (value: Overview, api: Parameters<typeof renderScreen>[1] = {}) =>
  renderScreen(<ParentOverview />, {
    path: '/parent',
    me: TEST_PARENT,
    lang: 'en',
    api: {
      'GET /api/v1/overview': { body: value },
      'GET /api/v1/plans': { body: plans },
      'GET /api/v1/liability': { body: liability },
      'GET /api/v1/plans/7/series': { body: { history: [], projection: [] } },
      ...api.api,
    },
  });

const kidRow = async (name: string) => {
  const list = await screen.findByRole('list', { name: 'Kids and their savings' });
  return within(list).getByRole('link', { name }).closest('li') as HTMLElement;
};

const textOf = (message: Message) => (typeof message === 'string' ? message : message.other);

afterEach(clearSlots);

describe('parent overview', () => {
  it('parity: every message has a Hebrew and an English value, and only the right script', () => {
    const hebrew = /[֐-׿]/;
    expect(Object.keys(overviewMessages.he).sort()).toEqual(Object.keys(overviewMessages.en).sort());
    for (const [key, message] of Object.entries(overviewMessages.he)) {
      expect(hebrew.test(textOf(message)), `he.${key}`).toBe(true);
    }
    for (const [key, message] of Object.entries(overviewMessages.en)) {
      expect(hebrew.test(textOf(message)), `en.${key}`).toBe(false);
    }
  });

  it('keeps the body mounted while the overview reloads', async () => {
    let mounts = 0;
    let reload: () => void = () => {};
    registerSlot('parent-overview-requests', ({ onChanged }) => {
      reload = onChanged;
      useEffect(() => {
        mounts += 1;
      }, []);
      return null;
    });
    renderOverview(overview);
    await kidRow('Noa');
    await waitFor(() => expect(mounts).toBe(1));
    act(() => reload());
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument();
    expect(await kidRow('Noa')).toBeInTheDocument();
    expect(mounts).toBe(1);
  });

  it('flags a shortfall in words', async () => {
    renderOverview(overview);
    expect(within(await kidRow('Amit')).getByText('Below the minimum')).toBeInTheDocument();
    expect(within(await kidRow('Amit')).queryByText('Minimum met')).not.toBeInTheDocument();
  });

  it('shows one icon in a status tag', async () => {
    renderOverview(overview);
    const tag = within(await kidRow('Amit'))
      .getByText('Below the minimum')
      .closest('span');
    expect(tag?.querySelectorAll('svg')).toHaveLength(1);
  });

  it('says the minimum is met', async () => {
    renderOverview(overview);
    expect(within(await kidRow('Noa')).getByText('Minimum met')).toBeInTheDocument();
    expect(within(await kidRow('Noa')).queryByText('Below the minimum')).not.toBeInTheDocument();
    const line = within(await kidRow('Noa')).getByText(/Set in savings this month/);
    expect(line).toHaveTextContent('is minimum)');
    expect(line).not.toHaveTextContent(' of ');
  });

  it('draws the stamp chosen for a plan', async () => {
    const active = {
      ...planFixture,
      id: 7,
      kid_id: 2,
      name: 'Trip to Eilat',
      status: 'active',
      emblem: 'rocket',
    };
    renderOverview(overview, { api: { 'GET /api/v1/plans': { body: [active] } } });
    const section = await screen.findByRole('region', { name: 'Savings plans' });
    await within(section).findByRole('link', { name: 'Trip to Eilat' });
    expect(section.querySelector('svg[data-emblem="rocket"]')).toBeInTheDocument();
  });

  it('lists matured plans with balance and date and links to them', async () => {
    renderOverview(overview);
    const ready = await screen.findByRole('region', { name: 'Plans ready to collect' });
    expect(within(ready).getByRole('link', { name: 'Trip to Eilat' })).toHaveAttribute(
      'href',
      '/parent/plans/7',
    );
    expect(within(ready).getByText(/659\.00/)).toBeInTheDocument();
    expect(within(ready).getByText(/03\/12\/2026/)).toBeInTheDocument();
  });

  it('sums what is held for the kids', async () => {
    renderOverview(overview);
    const label = await screen.findByText('Held for the kids');
    expect(label.parentElement).toHaveTextContent('1,715.70');
  });

  it('shows how much is missing from the minimum', async () => {
    renderOverview(overview);
    expect(await screen.findByText(/short of the monthly minimum/)).toHaveTextContent(/Amit.*10\.00/);
    expect(
      screen.getByText(/^Set in savings this month: .*10\.00.* \(.*20\.00.* is minimum\)/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Noa.*short of/)).not.toBeInTheDocument();
  });

  it('lists each open plan with its balance from the liability report', async () => {
    renderOverview(overview);
    const section = await screen.findByRole('region', { name: 'Savings plans' });
    const link = await within(section).findByRole('link', { name: 'Trip to Eilat' });
    expect(link).toHaveAttribute('href', '/parent/plans/7');
    expect(link.closest('li')).toHaveTextContent('659.00');
    expect(link.closest('li')).toHaveTextContent(/ended \W*03\/12\/2026/);
    expect(within(section).queryByRole('link', { name: 'Old plan' })).not.toBeInTheDocument();
    const owes = screen.getByRole('region', { name: 'What the bank owes' });
    expect(owes).toHaveTextContent('2,500.00');
    expect(within(owes).getByRole('link', { name: 'Full breakdown in Liability' })).toHaveAttribute(
      'href',
      '/parent/liability',
    );
  });

  it('shows no rate on a plan that has ended, by status or by its end date', async () => {
    const plan = { ...planFixture, kid_id: 2, status: 'active', matures_on: '2099-01-01' };
    renderOverview(overview, {
      api: {
        'GET /api/v1/plans': {
          body: [
            { ...plan, id: 7, name: 'Matured', status: 'matured' },
            { ...plan, id: 8, name: 'Ends today', matures_on: todayIso() },
            { ...plan, id: 9, name: 'Running' },
          ],
        },
        'GET /api/v1/plans/8/series': { body: { history: [], projection: [] } },
        'GET /api/v1/plans/9/series': { body: { history: [], projection: [] } },
      },
    });
    const row = async (name: string) => {
      const section = await screen.findByRole('region', { name: 'Savings plans' });
      return (await within(section).findByRole('link', { name })).closest('li');
    };
    expect(await row('Running')).toHaveTextContent('a year');
    expect(await row('Matured')).not.toHaveTextContent('a year');
    expect(await row('Ends today')).not.toHaveTextContent('a year');
    expect(await row('Ends today')).toHaveTextContent(/ended/);
  });

  it('keeps the kids when the plans fail to load, and retries', async () => {
    let failing = true;
    const { user } = renderOverview(overview, {
      api: {
        'GET /api/v1/plans': () => (failing ? apiError(500, 'internal') : { body: plans }),
      },
    });
    expect(await screen.findByText(/The plans could not be loaded/)).toBeInTheDocument();
    expect(await kidRow('Noa')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'What the bank owes' })).not.toBeInTheDocument();
    failing = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('region', { name: 'What the bank owes' })).toBeInTheDocument();
    expect(screen.queryByText(/The plans could not be loaded/)).not.toBeInTheDocument();
  });

  it('asks for no plans when there are no kids', async () => {
    const { api } = renderOverview({ kids: [] });
    await screen.findByRole('heading', { name: 'No kids yet' });
    expect(api.calls.map((call) => call.path)).toEqual([expect.stringContaining('overview')]);
  });

  it('links each kid to their page', async () => {
    renderOverview(overview);
    expect(await screen.findByRole('link', { name: 'Noa' })).toHaveAttribute('href', '/parent/kids/1');
    // Amit's name links from the kid rows and from the ready-to-collect list.
    const amitLinks = screen.getAllByRole('link', { name: 'Amit' });
    expect(amitLinks).toHaveLength(2);
    for (const link of amitLinks) expect(link).toHaveAttribute('href', '/parent/kids/2');
  });

  it('links to open a plan from the page header', async () => {
    renderOverview(overview);
    expect(await screen.findByRole('link', { name: 'Open a plan' })).toHaveAttribute(
      'href',
      '/parent/open-plan',
    );
  });

  it('shows the empty state with no kids', async () => {
    renderOverview({ kids: [] });
    expect(await screen.findByRole('heading', { name: 'No kids yet' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to People' })).toHaveAttribute('href', '/parent/people');
  });

  it('renders the parent-overview-extras slot', async () => {
    registerSlot('parent-overview-extras', ({ overview: loaded }: { overview: Overview }) => (
      <p>Extras for {loaded.kids.length} kids</p>
    ));
    renderOverview(overview);
    expect(await screen.findByText('Extras for 2 kids')).toBeInTheDocument();
  });
});
