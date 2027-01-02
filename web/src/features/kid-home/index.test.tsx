import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { clearSlots, registerSlot } from '@/app/slots';
import { chartMessages } from '@/charts/messages';
import type { Home, HomePlan } from '@/lib/api';
import { formatDate, formatMoney, formatPercentBP } from '@/lib/format';
import { common, type Lang, translate } from '@/lib/i18n';
import { renderScreen, TEST_KID } from '@/test/render';
import KidHome from './index';
import { kidHomeMessages } from './messages';

const bike: HomePlan = {
  plan_id: 3,
  name: 'Bike',
  balance: 31260,
  current_rate_bp: 796,
  matures_on: '2027-06-30',
  status: 'active',
  emblem: null,
  tax_rate_bp: 0,
  net_if_ended_today: 31260,
  goal_name: 'Bike',
  goal_amount: 90000,
  goal_remaining: 58740,
  goal_reached: false,
};

const trip: HomePlan = {
  plan_id: 5,
  name: 'Trip',
  balance: 90000,
  current_rate_bp: 500,
  matures_on: '2027-09-30',
  status: 'active',
  emblem: null,
  tax_rate_bp: 0,
  net_if_ended_today: 90000,
  goal_name: 'Trip',
  goal_amount: 90000,
  goal_remaining: 0,
  goal_reached: true,
};

const grandmaGift: HomePlan = {
  plan_id: 4,
  name: "Grandma's gift",
  balance: 10000,
  current_rate_bp: 400,
  matures_on: '2028-12-31',
  status: 'matured',
  emblem: null,
  tax_rate_bp: 0,
  net_if_ended_today: 10000,
};

const home: Home = {
  total_saved: 41260,
  total_interest_earned: 5260,
  total_bonuses_earned: 0,
  plans: [bike, trip, grandmaGift],
};

// The DOM text has plain spaces (testing-library normalises whitespace); the formatter uses a no-break space.
const plainSpaces = (value: string) => value.replace(/\s/g, ' ');

const figureWithText = (text: string) => (_: string, el: Element | null) =>
  el?.tagName === 'BDI' && plainSpaces(el.textContent ?? '') === text;

const headingFor: Record<Lang, string> = { he: 'החיסכון שלי', en: 'My savings' };

function screenWith(homeBody: Home, options: { lang: Lang; viewport?: 'phone' | 'desktop' }) {
  return renderScreen(<KidHome />, {
    path: '/',
    me: TEST_KID,
    lang: options.lang,
    viewport: options.viewport ?? 'desktop',
    api: { 'GET /api/v1/home': { body: homeBody } },
  });
}

const tx = (lang: Lang, key: keyof typeof kidHomeMessages.en, params?: Record<string, string | number>) =>
  translate(kidHomeMessages, lang, key, params);

afterEach(() => {
  clearSlots();
});

describe('kid home', () => {
  describe.each([
    ['he', 'phone'],
    ['he', 'desktop'],
    ['en', 'phone'],
    ['en', 'desktop'],
  ] as const)('in %s at %s', (lang, viewport) => {
    it('shows the heading, direction, totals, each plan and its link', async () => {
      screenWith(home, { lang, viewport });

      expect(await screen.findByRole('heading', { level: 1, name: headingFor[lang] })).toBeInTheDocument();
      expect(document.documentElement).toHaveAttribute('dir', lang === 'he' ? 'rtl' : 'ltr');
      expect(
        screen.getByText(figureWithText(plainSpaces(formatMoney(home.total_saved, lang)))),
      ).toBeInTheDocument();
      expect(
        screen.getByText(plainSpaces(formatMoney(home.total_interest_earned, lang))),
      ).toBeInTheDocument();
      expect(screen.getByText(tx(lang, 'interest_earned'))).toBeInTheDocument();

      const bikeLink = screen.getByRole('link', { name: /Bike/ });
      expect(bikeLink).toHaveAttribute('href', '/plans/3');
      expect(within(bikeLink).getByText(plainSpaces(formatMoney(bike.balance, lang)))).toBeInTheDocument();
      expect(
        within(bikeLink).getByText(plainSpaces(formatMoney(bike.goal_amount ?? 0, lang))),
      ).toBeInTheDocument();
      expect(within(bikeLink).getByText(translate(common, lang, 'of'))).toBeInTheDocument();
      expect(
        within(bikeLink).getByRole('progressbar', { name: translate(chartMessages, lang, 'goal_progress') }),
      ).toHaveAttribute('aria-valuenow', String(bike.balance));
      expect(within(bikeLink).getByText(tx(lang, 'left'))).toBeInTheDocument();
      expect(
        within(bikeLink).getByText(plainSpaces(formatMoney(bike.goal_remaining ?? 0, lang))),
      ).toBeInTheDocument();
      expect(
        within(bikeLink).getByText(formatPercentBP(bike.current_rate_bp, lang), { exact: false }),
      ).toBeInTheDocument();
      expect(
        within(bikeLink).getByText(formatDate(bike.matures_on, lang, 'month'), { exact: false }),
      ).toBeInTheDocument();

      const tripLink = screen.getByRole('link', { name: /Trip/ });
      expect(within(tripLink).getByText(tx(lang, 'goal_reached'))).toBeInTheDocument();
      expect(within(tripLink).queryByText(tx(lang, 'left'))).not.toBeInTheDocument();

      const giftLink = screen.getByRole('link', { name: /Grandma/ });
      expect(giftLink).toHaveAttribute('href', '/plans/4');
      expect(
        within(giftLink).getByText(plainSpaces(formatMoney(grandmaGift.balance, lang))),
      ).toBeInTheDocument();
      expect(within(giftLink).getByText(tx(lang, 'ready_to_collect'))).toBeInTheDocument();
      expect(
        within(giftLink).getByText(
          tx(lang, 'ended', { date: formatDate(grandmaGift.matures_on, lang, 'month') }),
        ),
      ).toBeInTheDocument();
    });
  });

  it('shows totals formatted with ₪', async () => {
    screenWith(home, { lang: 'en' });

    expect(await screen.findByText('Total saved')).toBeInTheDocument();
    expect(screen.getByText(figureWithText('₪412.60'))).toBeInTheDocument();
    expect(screen.getByText('₪52.60')).toBeInTheDocument();
  });

  it('splits the hero balance into shekels and smaller agorot', async () => {
    screenWith(home, { lang: 'en' });

    expect(await screen.findByText('Total saved')).toBeInTheDocument();
    const figure = screen.getByText(figureWithText('₪412.60'));
    expect(figure.querySelector('.minor')?.textContent).toBe('.60');
    expect(figure.querySelector('.unit')?.textContent).toBe('₪');
  });

  it('a goal plan shows progress and the amount left', async () => {
    screenWith(home, { lang: 'en' });

    const bikeLink = await screen.findByRole('link', { name: /Bike/ });
    expect(within(bikeLink).getByText('of')).toBeInTheDocument();
    expect(within(bikeLink).getByText('₪900.00')).toBeInTheDocument();
    const progress = within(bikeLink).getByRole('progressbar');
    expect(progress).toHaveAttribute('aria-valuenow', '31260');
    expect(progress).toHaveAttribute('aria-valuemax', '90000');
    expect(within(bikeLink).getByText('Left')).toBeInTheDocument();
    expect(within(bikeLink).getByText('₪587.40')).toBeInTheDocument();
  });

  it('a reached goal says so and the bar is full even when the balance is just under the goal', async () => {
    const almostReached: HomePlan = { ...bike, balance: 89990, goal_remaining: 0, goal_reached: true };
    screenWith({ ...home, plans: [almostReached] }, { lang: 'en' });

    const bikeLink = await screen.findByRole('link', { name: /Bike/ });
    expect(within(bikeLink).getByText('Goal reached')).toBeInTheDocument();
    expect(within(bikeLink).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '90000');
    expect(within(bikeLink).queryByText('Left')).not.toBeInTheDocument();
  });

  it('a matured plan says ready to collect and shows when it ended', async () => {
    screenWith({ ...home, plans: [grandmaGift] }, { lang: 'en' });

    const giftLink = await screen.findByRole('link', { name: /Grandma/ });
    expect(within(giftLink).getByText('Ready to collect')).toBeInTheDocument();
    expect(within(giftLink).getByText('ended 12/2028')).toBeInTheDocument();
    expect(within(giftLink).queryByText(/a year/)).not.toBeInTheDocument();
    expect(within(giftLink).queryByText(/until/)).not.toBeInTheDocument();
  });

  it('a matured plan says to ask a parent', async () => {
    screenWith({ ...home, plans: [grandmaGift, bike] }, { lang: 'en' });
    const giftLink = await screen.findByRole('link', { name: /Grandma/ });
    expect(within(giftLink).getByText('Ask a parent to pay it out')).toBeInTheDocument();
    const bikeLink = screen.getByRole('link', { name: /Bike/ });
    expect(within(bikeLink).queryByText('Ask a parent to pay it out')).not.toBeInTheDocument();
  });

  it('a plan name in the other script is rendered with automatic direction', async () => {
    const hebrewNamed: HomePlan = { ...bike, name: 'אופניים' };
    screenWith({ ...home, plans: [hebrewNamed] }, { lang: 'en' });

    const name = await screen.findByText('אופניים');
    expect(name.closest('bdi')).toHaveAttribute('dir', 'auto');
  });

  it('draws the stamp chosen for each plan', async () => {
    screenWith({ ...home, plans: [{ ...bike, emblem: 'rocket' }] }, { lang: 'en' });
    await screen.findByRole('heading', { level: 1, name: headingFor.en });
    expect(document.querySelector('svg[data-emblem="rocket"]')).toBeInTheDocument();
  });

  it('shows the empty state with no plans', async () => {
    screenWith({ ...home, plans: [] }, { lang: 'en' });

    expect(await screen.findByRole('heading', { name: 'No plans yet' })).toBeInTheDocument();
    expect(screen.getByText(/parent/i)).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('each card links to its plan', async () => {
    screenWith(home, { lang: 'en' });

    expect(await screen.findByRole('link', { name: /Bike/ })).toHaveAttribute('href', '/plans/3');
    expect(screen.getByRole('link', { name: /Grandma/ })).toHaveAttribute('href', '/plans/4');
  });

  it('renders no button or form', async () => {
    screenWith(home, { lang: 'en' });

    await screen.findByRole('heading', { level: 1, name: 'My savings' });
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(document.body.querySelector('form')).toBeNull();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('renders the kid-home-strip slot after the plans', async () => {
    registerSlot('kid-home-strip', () => <p>Strip marker</p>);
    screenWith(home, { lang: 'en' });
    const strip = await screen.findByText('Strip marker');
    const lastPlan = screen.getByRole('link', { name: /Grandma/ });
    expect(lastPlan.compareDocumentPosition(strip) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
