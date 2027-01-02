import { act, screen, waitFor, within } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { clearSlots, registerSlot } from '@/app/slots';
import type { Overview } from '@/lib/api';
import type { Message } from '@/lib/i18n';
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

const renderOverview = (value: Overview) =>
  renderScreen(<ParentOverview />, {
    path: '/parent',
    me: TEST_PARENT,
    lang: 'en',
    api: { 'GET /api/v1/overview': { body: value } },
  });

const kidRow = async (name: string) => {
  const table = await screen.findByRole('table', { name: 'Kids and their savings' });
  return within(table).getByRole('row', { name: new RegExp(name) });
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
  });

  it('lists matured plans with balance and date and links to them', async () => {
    renderOverview(overview);
    const planLinks = await screen.findAllByRole('link', { name: 'Trip to Eilat' });
    expect(planLinks.length).toBeGreaterThan(0);
    for (const link of planLinks) expect(link).toHaveAttribute('href', '/parent/plans/7');
    const amitRow = within(await kidRow('Amit'));
    expect(amitRow.getByText(/659\.00/)).toBeInTheDocument();
    expect(amitRow.getByText(/03\/12\/2026/)).toBeInTheDocument();
    const summary = screen.getByRole('table', { name: 'Plans ready to collect, by kid' });
    expect(within(summary).getByText(/659\.00/)).toBeInTheDocument();
    expect(within(summary).getByText(/03\/12\/2026/)).toBeInTheDocument();
  });

  it('a kid with nothing to collect shows none', async () => {
    renderOverview(overview);
    expect(within(await kidRow('Noa')).getByText('None')).toBeInTheDocument();
  });

  it('links each kid to their page', async () => {
    renderOverview(overview);
    expect(await screen.findByRole('link', { name: 'Noa' })).toHaveAttribute('href', '/parent/kids/1');
    // Amit's name links from the kids table and from the ready-to-collect summary.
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
