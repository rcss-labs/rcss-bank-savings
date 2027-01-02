import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithLang } from '@/test/render';
import { ChallengeCard, type OpenChallenge } from './ChallengeCard';

const open: OpenChallenge = {
  id: 1,
  name: '100 for a bike',
  description: 'Deposit 100 from pocket money',
  kind: 'deposit_total',
  ends_on: '2026-12-31',
  days_left: 27,
  current_agorot: 6000,
  target_agorot: 10000,
  bonus_agorot: 1500,
};

const text = (element: HTMLElement) => (element.textContent ?? '').replace(/[ ‎‏⁦-⁩]/g, ' ').replace(/ +/g, ' ');

describe('ChallengeCard', () => {
  it('shows the name, description, progress and bonus', () => {
    renderWithLang(<ChallengeCard challenge={open} />, 'en');
    const card = screen.getByRole('article');
    expect(screen.getByRole('heading', { name: '100 for a bike' })).toBeTruthy();
    expect(screen.getByText('Deposit 100 from pocket money')).toBeTruthy();
    const bar = screen.getByRole('progressbar');
    expect(bar.getAttribute('aria-valuenow')).toBe('6000');
    expect(bar.getAttribute('aria-valuemax')).toBe('10000');
    expect(text(card)).toContain('₪60.00 of ₪100.00');
    expect(text(card)).toContain('Completing it pays ₪15.00');
  });

  it('days left is plural-correct in both languages', () => {
    const cases: [number, 'en' | 'he', string][] = [
      [1, 'en', 'Last day'],
      [2, 'en', '2 days left'],
      [27, 'en', '27 days left'],
      [0, 'en', 'Ended'],
      [-1, 'en', 'Ended'],
      [1, 'he', 'היום האחרון'],
      [2, 'he', 'נותרו יומיים'],
      [5, 'he', 'נותרו 5 ימים'],
      [0, 'he', 'הסתיים'],
    ];
    for (const [days, lang, phrase] of cases) {
      const { unmount } = renderWithLang(<ChallengeCard challenge={{ ...open, days_left: days }} />, lang);
      expect(screen.getByText(phrase), `${lang} ${days}`).toBeTruthy();
      unmount();
    }
  });

  it('an ask-every-month challenge shows months as counts, never as money', () => {
    const askEveryMonth = {
      ...open,
      kind: 'requests_every_month' as const,
      current_agorot: 1,
      target_agorot: 2,
      bonus_agorot: 0,
    };
    const cases: [number, 'en' | 'he', string][] = [
      [2, 'en', '1 of 2 months'],
      [1, 'en', '0 of 1 month'],
      [2, 'he', '1 מתוך חודשיים'],
      [5, 'he', '1 מתוך 5 חודשים'],
    ];
    for (const [target, lang, phrase] of cases) {
      const { container, unmount } = renderWithLang(
        <ChallengeCard
          challenge={{ ...askEveryMonth, current_agorot: target === 1 ? 0 : 1, target_agorot: target }}
        />,
        lang,
      );
      expect(screen.getByText(phrase), `${lang} ${target}`).toBeTruthy();
      expect(text(container), `${lang} ${target}`).not.toContain('₪');
      unmount();
    }
  });

  it('a zero bonus shows no amount', () => {
    renderWithLang(
      <ChallengeCard challenge={{ ...open, bonus_agorot: 0, kind: 'no_withdrawals', target_agorot: 0 }} />,
      'en',
    );
    expect(screen.getByText(/No money, just the challenge/)).toBeTruthy();
    expect(screen.queryByText(/pays/)).toBeNull();
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('the challenge ring has an accessible value and shows the percent rounded down', () => {
    renderWithLang(<ChallengeCard challenge={{ ...open, current_agorot: 6699 }} />, 'en');
    const ring = screen.getByRole('progressbar', { name: 'Challenge progress' });
    expect(ring.getAttribute('aria-valuemin')).toBe('0');
    expect(ring.getAttribute('aria-valuenow')).toBe('6699');
    expect(ring.getAttribute('aria-valuemax')).toBe('10000');
    expect(ring.getAttribute('aria-valuetext')).toBe('66%');
    expect(ring.textContent).toBe('66%');
  });

  it('a challenge without a target shows no ring', () => {
    const { container } = renderWithLang(<ChallengeCard challenge={{ ...open, target_agorot: 0 }} />, 'en');
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(container.querySelector('circle')).toBeNull();
    expect(screen.getByRole('article').textContent).not.toContain('%');
  });

  it('says a parent marks a parent-decided challenge', () => {
    renderWithLang(<ChallengeCard challenge={{ ...open, kind: 'parent_decides', target_agorot: 0 }} />, 'en');
    expect(screen.getByText(/A parent marks it when it is done/)).toBeTruthy();
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('finished challenges say completed or not completed in words', () => {
    const finished = {
      id: 2,
      name: 'Save 50',
      outcome: 'completed' as const,
      ended_on: '2026-11-22',
      bonus_agorot: 1500,
    };
    const { unmount } = renderWithLang(<ChallengeCard challenge={finished} />, 'en');
    expect(screen.getByText('Completed')).toBeTruthy();
    expect(text(screen.getByRole('article'))).toContain('₪15.00');
    unmount();
    renderWithLang(<ChallengeCard challenge={{ ...finished, outcome: 'failed', bonus_agorot: 0 }} />, 'he');
    expect(screen.getByText('לא הושלם')).toBeTruthy();
  });
});
