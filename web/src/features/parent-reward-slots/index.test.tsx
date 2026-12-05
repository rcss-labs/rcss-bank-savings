import { readFileSync } from 'node:fs';
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { planFixture, summaryFixture } from '@/features/money-forms/fixtures';
import type { Liability, Overview } from '@/lib/api';
import { renderScreen } from '@/test/render';
import { LiabilityBonuses, OverviewAwards, RecordBonusAction } from './index';

const langs = [
  ['en', 'desktop'],
  ['en', 'phone'],
  ['he', 'desktop'],
  ['he', 'phone'],
] as const;

describe('RecordBonusAction', () => {
  it.each(langs)('links to the bonus form on an active plan in %s at %s', (lang, viewport) => {
    renderScreen(<RecordBonusAction plan={planFixture} summary={summaryFixture} />, { lang, viewport });
    expect(screen.getByRole('link', { name: lang === 'en' ? 'Bonus' : 'בונוס' })).toHaveAttribute(
      'href',
      '/parent/plans/7/bonus',
    );
  });

  it.each(langs)(
    'the bonus action is disabled with a reason on a matured plan in %s at %s',
    (lang, viewport) => {
      renderScreen(
        <RecordBonusAction
          plan={{ ...planFixture, status: 'matured' }}
          summary={{ ...summaryFixture, status: 'matured' }}
        />,
        { lang, viewport },
      );
      const button = screen.getByRole('button', { name: lang === 'en' ? 'Bonus' : 'בונוס' });
      expect(button).toHaveAttribute('aria-disabled', 'true');
      expect(button).toHaveAccessibleDescription(
        lang === 'en' ? 'Only on an active plan' : 'רק בתוכנית פעילה',
      );
      expect(screen.queryByRole('link')).not.toBeInTheDocument();
    },
  );
});

const waitingOverview: Overview = {
  kids: [
    {
      kid_id: 2,
      display_name: 'Noa',
      total_saved: 0,
      pocket_money_deposited: 0,
      hasnt_asked: false,
      min_saving: 0,
      shortfall: false,
      matured: [],
      awards_waiting: [
        {
          award_id: 1,
          title: 'Helped Grandpa',
          bonus_agorot: 2000,
          reason: 'monthly_limit',
          suggested_plan_id: null,
        },
      ],
    },
    {
      kid_id: 3,
      display_name: 'Amit',
      total_saved: 0,
      pocket_money_deposited: 0,
      hasnt_asked: false,
      min_saving: 0,
      shortfall: false,
      matured: [],
      awards_waiting: [
        { award_id: 2, title: 'Big saver', bonus_agorot: 4000, reason: 'no_plan', suggested_plan_id: null },
      ],
    },
  ],
};

describe('OverviewAwards', () => {
  it.each(langs)(
    'the overview card lists waiting awards and links to the awards tab in %s at %s',
    (lang, viewport) => {
      renderScreen(<OverviewAwards overview={waitingOverview} />, { lang, viewport });
      const en = lang === 'en';
      expect(
        screen.getByRole('heading', {
          level: 2,
          name: en ? 'Bonuses waiting for you' : 'בונוסים שמחכים להחלטה',
        }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('link', { name: en ? 'Decide in Rewards' : 'להחלטה במסך הפרסים' }),
      ).toHaveAttribute('href', '/parent/rewards?tab=awards');
      const body = document.body;
      expect(body).toHaveTextContent('Helped Grandpa');
      expect(body).toHaveTextContent('Big saver');
      expect(body).toHaveTextContent('Noa');
      expect(body).toHaveTextContent('Amit');
      expect(body).toHaveTextContent(/20\.00/);
      expect(body).toHaveTextContent(/40\.00/);
      expect(body).toHaveTextContent(en ? "Over this month's limit" : 'מעל המגבלה של החודש');
      expect(body).toHaveTextContent(en ? 'No plan to pay it into' : 'אין תוכנית לשלם אליה');
    },
  );

  it.each(langs)('the overview card is absent with none waiting in %s at %s', (lang, viewport) => {
    renderScreen(
      <OverviewAwards
        overview={{ kids: waitingOverview.kids.map((kid) => ({ ...kid, awards_waiting: [] })) }}
      />,
      { lang, viewport },
    );
    expect(document.body.textContent).toBe('');
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });
});

const liability: Liability = {
  plans: [],
  totals: {
    owed_now: 0,
    owed_now_after_tax: 0,
    at_maturity_no_deposits: 0,
    at_maturity_no_deposits_after_tax: 0,
    at_maturity_with_deposits: 0,
    at_maturity_with_deposits_after_tax: 0,
    no_monthly_cap: false,
  },
  bonuses: {
    paid_total: 7500,
    paid_this_month: 1100,
    waiting: 6000,
    next_month_possible: 7000,
    next_month_automatic_max: 2500,
    kids: [
      {
        kid_id: 2,
        kid_name: 'Noa',
        monthly_limit: 5000,
        paid_total: 7500,
        paid_this_month: 1100,
        waiting: 6000,
        next_month_possible: 7000,
        next_month_automatic_max: 2500,
      },
    ],
  },
};

describe('OverviewAwards caption', () => {
  it('hides the table caption visually so the heading is not repeated', () => {
    renderScreen(<OverviewAwards overview={waitingOverview} />, { lang: 'en', viewport: 'desktop' });
    const section = screen.getByRole('heading', { level: 2 }).closest('section');
    expect(section?.className).toContain('section');
    expect(section?.querySelector('caption')).toBeInTheDocument();
    const css = readFileSync(`${__dirname}/parent-reward-slots.module.css`, 'utf8');
    expect(css).toMatch(/\.section caption\s*\{[^}]*clip-path:\s*inset\(50%\)/);
  });
});

describe('LiabilityBonuses', () => {
  it('renders nothing when there are no kids', () => {
    renderScreen(
      <LiabilityBonuses liability={{ ...liability, bonuses: { ...liability.bonuses, kids: [] } }} />,
      { lang: 'en', viewport: 'desktop' },
    );
    expect(document.body.textContent).toBe('');
  });
});

describe('LiabilityBonuses figures', () => {
  it.each(langs)(
    'the liability panel shows the five totals and a row per kid with every figure labelled at phone width in %s at %s',
    (lang, viewport) => {
      renderScreen(<LiabilityBonuses liability={liability} />, { lang, viewport });
      const en = lang === 'en';
      const section = screen
        .getByRole('heading', { level: 2, name: en ? 'Bonuses' : 'בונוסים' })
        .closest('section') as HTMLElement;
      const labels = en
        ? [
            'Paid so far',
            'Paid this month',
            'Waiting for approval',
            'The most the active rules could pay next month',
            'Of which without your approval',
          ]
        : [
            'שולמו עד היום',
            'שולמו החודש',
            'מחכים לאישור',
            'המקסימום שהכללים הפעילים יכולים לשלם בחודש הבא',
            'מזה בלי אישור שלך',
          ];
      for (const label of labels) expect(within(section).getAllByText(label).length).toBeGreaterThan(0);
      expect(section).toHaveTextContent(
        en ? 'The monthly limits are what bound the last figure' : 'המגבלות החודשיות הן מה שמגביל',
      );
      for (const figure of ['75.00', '11.00', '60.00', '70.00', '25.00', '50.00']) {
        expect(section).toHaveTextContent(figure);
      }
      expect(section).toHaveTextContent('Noa');
      if (viewport === 'phone') {
        // card layout: every figure sits under a visible label in its own cell
        expect(section.querySelectorAll('dt').length).toBeGreaterThanOrEqual(5);
        const card = within(section).getByRole('listitem');
        for (const label of en
          ? ['Monthly limit', 'So far', 'This month', 'Waiting', 'At most', 'Without approval']
          : ['מגבלה חודשית', 'עד היום', 'החודש', 'מחכים לאישור', 'לכל היותר', 'בלי אישור']) {
          expect(within(card).getByText(label)).toBeInTheDocument();
        }
      } else {
        expect(within(section).getByRole('table')).toBeInTheDocument();
      }
    },
  );
});
