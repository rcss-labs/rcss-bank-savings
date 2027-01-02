import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { clearSlots, registerSlot } from '@/app/slots';
import type { Liability } from '@/lib/api';
import { apiError } from '@/test/mockApi';
import { renderScreen, TEST_PARENT } from '@/test/render';
import ParentLiability from './index';

afterEach(clearSlots);

const cappedPlan = {
  plan_id: 1,
  kid_id: 10,
  kid_name: 'Noa',
  name: 'Bike',
  owed_now: 31260,
  owed_now_after_tax: 30754,
  at_maturity_no_deposits: 41891,
  at_maturity_no_deposits_after_tax: 41200,
  at_maturity_with_deposits: 177929,
  at_maturity_with_deposits_after_tax: 175000,
  no_monthly_cap: false,
};

const uncappedPlan = {
  plan_id: 2,
  kid_id: 11,
  kid_name: 'Amit',
  name: 'Trip',
  owed_now: 65900,
  owed_now_after_tax: 64510,
  at_maturity_no_deposits: 75233,
  at_maturity_no_deposits_after_tax: 74001,
  at_maturity_with_deposits: 1754982,
  at_maturity_with_deposits_after_tax: 1700000,
  no_monthly_cap: true,
};

const noBonuses: Liability['bonuses'] = {
  paid_total: 0,
  paid_this_month: 0,
  waiting: 0,
  next_month_possible: 0,
  next_month_automatic_max: 0,
  kids: [],
};

const liability: Liability = {
  plans: [cappedPlan, uncappedPlan],
  totals: {
    owed_now: 97160,
    owed_now_after_tax: 95264,
    at_maturity_no_deposits: 117124,
    at_maturity_no_deposits_after_tax: 115201,
    at_maturity_with_deposits: 1932911,
    at_maturity_with_deposits_after_tax: 1875000,
    no_monthly_cap: true,
  },
  bonuses: noBonuses,
};

const cappedLiability: Liability = {
  plans: [cappedPlan],
  totals: { ...liability.totals, no_monthly_cap: false },
  bonuses: noBonuses,
};

const emptyLiability: Liability = {
  plans: [],
  totals: {
    ...liability.totals,
    owed_now: 0,
    owed_now_after_tax: 0,
    at_maturity_no_deposits: 0,
    at_maturity_no_deposits_after_tax: 0,
    at_maturity_with_deposits: 0,
    at_maturity_with_deposits_after_tax: 0,
    no_monthly_cap: false,
  },
  bonuses: noBonuses,
};

function renderLiability(data: Liability, viewport: 'phone' | 'desktop' = 'desktop') {
  return renderScreen(<ParentLiability />, {
    path: '/parent/liability',
    me: TEST_PARENT,
    lang: 'en',
    viewport,
    api: { 'GET /api/v1/liability': { body: data } },
  });
}

describe('parent liability', () => {
  it.each(['phone', 'desktop'] as const)(
    'shows all six totals and every plan figure at %s width',
    async (viewport) => {
      renderLiability(liability, viewport);
      expect(await screen.findByText('₪971.60')).toBeInTheDocument();
      for (const figure of ['₪971.60', '₪952.64', '₪1,171.24', '₪1,152.01', '₪19,329.11', '₪18,750.00']) {
        expect(screen.getByText(figure)).toBeInTheDocument();
      }
      for (const figure of [
        '₪312.60',
        '₪307.54',
        '₪418.91',
        '₪412.00',
        '₪1,779.29',
        '₪1,750.00',
        '₪659.00',
        '₪645.10',
        '₪752.33',
        '₪740.01',
        '₪17,549.82',
        '₪17,000.00',
      ]) {
        expect(screen.getByText(figure)).toBeInTheDocument();
      }
    },
  );

  it('labels every figure in each phone card', async () => {
    renderLiability(liability, 'phone');
    await screen.findByText('₪971.60');
    const tripCard = screen.getAllByRole('listitem')[1] as HTMLElement;
    expect(within(tripCard).getByRole('heading', { name: 'Trip' })).toBeInTheDocument();
    const labelledFigures: [string, RegExp][] = [
      ['Today', /₪659\.00\s*After tax\s*₪645\.10/],
      ['End without deposits', /₪752\.33\s*After tax\s*₪740\.01/],
      ['End with deposits', /₪17,549\.82\s*After tax\s*₪17,000\.00/],
    ];
    for (const [label, figures] of labelledFigures) {
      const term = within(tripCard).getByText(label);
      expect(term.tagName).toBe('DT');
      expect(term.nextElementSibling).toHaveTextContent(figures);
    }
    expect(within(tripCard).getByText('Kid').nextElementSibling).toHaveTextContent('Amit');
  });

  it('the longest bar belongs to the largest amount, and all-zero totals draw empty bars', async () => {
    const bars = () => [...document.querySelectorAll('[data-bar]')].map((bar) => bar.getAttribute('style'));
    renderLiability(liability);
    await screen.findByText('₪971.60');
    expect(bars()).toEqual(['inline-size: 5%;', 'inline-size: 6%;', 'inline-size: 100%;']);
    for (const bar of document.querySelectorAll('[data-bar]')) {
      expect(bar.closest('[aria-hidden="true"]')).not.toBeNull();
    }

    cleanup();
    renderLiability(emptyLiability);
    await screen.findByRole('heading', { name: 'No plans yet' });
    expect(bars()).toEqual(['inline-size: 0%;', 'inline-size: 0%;', 'inline-size: 0%;']);
  });

  it.each(['phone', 'desktop'] as const)(
    'says which figures are before tax at %s width',
    async (viewport) => {
      renderLiability(liability, viewport);
      await screen.findByText('₪971.60');
      // The three totals and three figures of each of the two plans.
      const labels = screen.getAllByText('Before tax');
      expect(labels).toHaveLength(9);
      for (const figure of ['₪971.60', '₪659.00']) {
        expect(screen.getByText(figure).parentElement).toHaveTextContent(`Before tax ${figure}`);
      }
    },
  );

  it('marks plans with no monthly cap and shows the warning', async () => {
    renderLiability(liability);
    const uncappedRow = await screen.findByRole('row', { name: /Trip/ });
    expect(within(uncappedRow).getByText('No monthly cap')).toBeInTheDocument();
    expect(screen.getByText(/At least one plan has no monthly cap/)).toBeInTheDocument();
  });

  it('shows no warning when every plan is capped', async () => {
    renderLiability(cappedLiability);
    expect(await screen.findByText('₪971.60')).toBeInTheDocument();
    expect(screen.queryByText('No monthly cap')).not.toBeInTheDocument();
    expect(screen.queryByText(/At least one plan has no monthly cap/)).not.toBeInTheDocument();
  });

  it('explains the two projection cases', async () => {
    renderLiability(liability);
    expect(await screen.findByText(/The first case assumes/)).toBeInTheDocument();
    expect(screen.getByText(/The second case assumes/)).toBeInTheDocument();
    expect(screen.getByText(/tax stays with the bank/i)).toBeInTheDocument();
  });

  it('links plans and kids', async () => {
    renderLiability(liability);
    expect(await screen.findByRole('link', { name: 'Bike' })).toHaveAttribute('href', '/parent/plans/1');
    expect(screen.getByRole('link', { name: 'Trip' })).toHaveAttribute('href', '/parent/plans/2');
    expect(screen.getByRole('link', { name: 'Noa' })).toHaveAttribute('href', '/parent/kids/10');
    expect(screen.getByRole('link', { name: 'Amit' })).toHaveAttribute('href', '/parent/kids/11');
  });

  it('shows the empty state with no plans', async () => {
    renderLiability(emptyLiability);
    expect(await screen.findByRole('heading', { name: 'No plans yet' })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('renders the parent-liability-extras slot', async () => {
    registerSlot('parent-liability-extras', ({ liability: data }: { liability: Liability }) => (
      <p>Slot sees {data.plans.length} plans</p>
    ));
    renderLiability(liability);
    expect(await screen.findByText('Slot sees 2 plans')).toBeInTheDocument();
  });

  it('shows an error and retries the load', async () => {
    const { api, user } = renderScreen(<ParentLiability />, {
      path: '/parent/liability',
      me: TEST_PARENT,
      lang: 'en',
      api: { 'GET /api/v1/liability': apiError(500, 'internal') },
    });
    api.set('GET /api/v1/liability', { body: liability });
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('₪971.60')).toBeInTheDocument();
  });
});
