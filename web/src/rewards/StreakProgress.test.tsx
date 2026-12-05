import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { StreakView } from '@/lib/api/types';
import { renderWithLang } from '@/test/render';
import { StreakMarksKey, StreakProgress } from './StreakProgress';

const streak: StreakView = {
  rule_id: 1,
  name: 'Steady saver',
  amount_agorot: 3000,
  months: 3,
  bonus_agorot: 1000,
  run: 2,
  completions: 0,
  repeats: true,
  month_so_far_agorot: 2000,
  needed_agorot: 1000,
};

const text = (element: HTMLElement) => (element.textContent ?? '').replace(/[ ‎‏⁦-⁩]/g, ' ').replace(/ +/g, ' ');

describe('StreakProgress', () => {
  it('states run, amount, this month and what is needed', () => {
    renderWithLang(<StreakProgress streak={streak} />, 'en');
    const card = screen.getByRole('article');
    expect(text(card)).toContain('2 of 3 months at ₪30.00 or more.');
    expect(text(card)).toContain('This month so far: ₪20.00.');
    expect(text(card)).toContain('₪10.00 more keeps the streak.');
    expect(text(card)).toContain('A full streak pays ₪10.00');
    expect(screen.getByRole('heading', { name: 'Steady saver' })).toBeTruthy();
  });

  it('states the same in Hebrew', () => {
    renderWithLang(<StreakProgress streak={streak} />, 'he');
    const card = screen.getByRole('article');
    expect(text(card)).toContain('2 מתוך 3 חודשים בסכום של 30.00 ₪ או יותר.');
    expect(text(card)).toContain('עוד 10.00 ₪ והרצף נשמר.');
  });

  it('says the month already counts when nothing is needed', () => {
    renderWithLang(
      <StreakProgress streak={{ ...streak, month_so_far_agorot: 3000, needed_agorot: 0 }} />,
      'en',
    );
    expect(screen.getByText('This month already counts.')).toBeTruthy();
    expect(screen.queryByText(/more keeps the streak/)).toBeNull();
    expect(screen.getByText('Month 3: this month, already counts')).toBeTruthy();
  });

  it('says the month already counts in Hebrew, with a tick on its mark', () => {
    renderWithLang(
      <StreakProgress streak={{ ...streak, month_so_far_agorot: 3000, needed_agorot: 0 }} />,
      'he',
    );
    expect(screen.getByText('החודש הזה כבר נספר.')).toBeTruthy();
    const mark = screen.getByText('חודש 3: החודש הנוכחי, כבר נספר').closest('li');
    expect(mark?.querySelector('svg')).not.toBeNull();
  });

  it.each([
    ['en', 'Done', 'more keeps the streak'],
    ['he', 'הושלם', 'והרצף נשמר'],
  ] as const)('shows a finished one-time streak as done (%s), not as progress', (lang, done, progress) => {
    renderWithLang(
      <StreakProgress streak={{ ...streak, repeats: false, run: 0, completions: 1, needed_agorot: 3000 }} />,
      lang,
    );
    const card = screen.getByRole('article');
    expect(text(card)).toContain(done);
    expect(text(card)).not.toContain(progress);
    expect(card.querySelector('ol')).toBeNull();
  });

  it('keeps a repeating streak live after a completion', () => {
    renderWithLang(
      <StreakProgress streak={{ ...streak, run: 0, completions: 2, needed_agorot: 3000 }} />,
      'en',
    );
    expect(text(screen.getByRole('article'))).toContain('₪30.00 more and this month counts.');
  });

  it('the key names all four kinds of mark in words', () => {
    renderWithLang(<StreakMarksKey />, 'en');
    for (const label of [
      'A month that counted',
      'This month so far',
      'This month, already counts',
      'Still to go',
    ]) {
      expect(screen.getByText(label)).toBeTruthy();
    }
  });

  it('asks for the full amount when the run is 0', () => {
    renderWithLang(
      <StreakProgress streak={{ ...streak, run: 0, month_so_far_agorot: 0, needed_agorot: 3000 }} />,
      'en',
    );
    expect(text(screen.getByRole('article'))).toContain('₪30.00 more and this month counts.');
  });

  it('omits the bonus line when the bonus is 0', () => {
    renderWithLang(<StreakProgress streak={{ ...streak, bonus_agorot: 0 }} />, 'en');
    expect(screen.queryByText(/A full streak pays/)).toBeNull();
  });

  it('Hebrew uses the right plural for 1, 2 and 5 months', () => {
    for (const [months, phrase] of [
      [1, '0 מתוך חודש אחד'],
      [2, '0 מתוך חודשיים'],
      [5, '0 מתוך 5 חודשים'],
    ] as const) {
      const { unmount } = renderWithLang(
        <StreakProgress
          streak={{ ...streak, months, run: 0, month_so_far_agorot: 0, needed_agorot: 3000 }}
        />,
        'he',
      );
      expect(text(screen.getByRole('article'))).toContain(phrase);
      unmount();
    }
  });

  it('month marks carry text, not colour alone', () => {
    renderWithLang(<StreakProgress streak={streak} />, 'en');
    const marks = within(screen.getByRole('list'));
    const items = marks.getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      'Month 1: counted',
      'Month 2: counted',
      'Month 3: this month, not there yet',
    ]);
    // A counted month carries a tick; this month and a month to go do not.
    expect(items.map((item) => item.querySelector('svg') !== null)).toEqual([true, true, false]);
  });

  it('marks months still to go', () => {
    renderWithLang(<StreakProgress streak={{ ...streak, run: 0, months: 3 }} />, 'en');
    const items = screen.getAllByRole('listitem').map((item) => item.textContent);
    expect(items).toEqual([
      'Month 1: this month, not there yet',
      'Month 2: still to go',
      'Month 3: still to go',
    ]);
  });

  it('compact drops the bonus line but keeps the marks and the sentence', () => {
    renderWithLang(<StreakProgress streak={{ ...streak, completions: 1 }} compact />, 'en');
    const card = screen.getByRole('article');
    expect(text(card)).toContain('2 of 3 months at ₪30.00 or more.');
    expect(screen.getByText('Month 3: this month, not there yet')).toBeTruthy();
    expect(text(card)).not.toContain('A full streak pays');
    expect(text(card)).not.toContain('Completed once');
  });
});
