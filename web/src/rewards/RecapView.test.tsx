import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Recap } from '@/lib/api';
import { renderWithLang } from '@/test/render';
import { RecapView } from './RecapView';

const recapWith = (fields: { requests_made?: number; requests_deposited?: number }): Recap => ({
  month: '2026-11',
  seen: false,
  data: {
    pocket_money_deposited_agorot: 5000,
    other_deposited_agorot: 0,
    interest_earned_agorot: 0,
    bonuses_paid_agorot: 0,
    streaks: [],
    challenges_completed: [],
    achievements_earned: [],
    goals: [],
    ...fields,
  },
});

const requestsLine = () => screen.queryByText(/asked to save|ביקשת לחסוך/);

describe('RecapView requests line', () => {
  it('shows the requests line with both numbers', () => {
    renderWithLang(<RecapView recap={recapWith({ requests_made: 3, requests_deposited: 2 })} />, 'en');
    expect(screen.getByText('You asked to save 3 times (2 deposited)')).toBeTruthy();
  });

  it('uses the right plural for 1 and for 3 in both languages', () => {
    const cases: [number, number, 'en' | 'he', string][] = [
      [1, 1, 'en', 'You asked to save 1 time (1 deposited)'],
      [3, 2, 'en', 'You asked to save 3 times (2 deposited)'],
      [1, 1, 'he', 'ביקשת לחסוך פעם אחת (הופקדה אחת)'],
      [3, 2, 'he', 'ביקשת לחסוך 3 פעמים (2 הופקדו)'],
    ];
    for (const [made, deposited, lang, phrase] of cases) {
      const { unmount } = renderWithLang(
        <RecapView recap={recapWith({ requests_made: made, requests_deposited: deposited })} />,
        lang,
      );
      expect(screen.getByText(phrase), `${lang} ${made}`).toBeTruthy();
      unmount();
    }
  });

  it('leaves the deposited parenthesis out when nothing was deposited', () => {
    const cases: ['en' | 'he', string][] = [
      ['en', 'You asked to save 3 times'],
      ['he', 'ביקשת לחסוך 3 פעמים'],
    ];
    for (const [lang, phrase] of cases) {
      const { unmount } = renderWithLang(
        <RecapView recap={recapWith({ requests_made: 3, requests_deposited: 0 })} />,
        lang,
      );
      expect(screen.getByText(phrase), lang).toBeTruthy();
      unmount();
    }
  });

  it('leaves the line out when nothing was asked', () => {
    renderWithLang(<RecapView recap={recapWith({ requests_made: 0, requests_deposited: 0 })} />, 'en');
    expect(requestsLine()).toBeNull();
  });

  it('leaves the line out for an older recap without the fields', () => {
    renderWithLang(<RecapView recap={recapWith({})} />, 'en');
    expect(requestsLine()).toBeNull();
  });
});

describe('RecapView total', () => {
  it('the recap opens with the total saved that month', () => {
    const recap = recapWith({});
    renderWithLang(
      <RecapView recap={{ ...recap, data: { ...recap.data, other_deposited_agorot: 2550 } }} />,
      'en',
    );
    const label = screen.getByText('Saved this month');
    expect(label.parentElement?.textContent).toContain('75.50');
    const putIn = screen.getByRole('region', { name: 'What you put in' });
    expect(label.compareDocumentPosition(putIn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
