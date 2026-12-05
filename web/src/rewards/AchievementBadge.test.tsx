import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { AchievementView } from '@/lib/api/types';
import { renderWithLang } from '@/test/render';
import { AchievementBadge } from './AchievementBadge';

const base: AchievementView = {
  id: 1,
  name: 'Helped Grandpa',
  description: 'A whole Friday in the garden',
  icon: 'gift',
  kind: 'goals_reached',
  earned: false,
  earned_on: null,
  current: 0,
  target: 0,
  bonus_agorot: 0,
};

describe('AchievementBadge', () => {
  it('shows an earned badge with its date', () => {
    renderWithLang(
      <AchievementBadge achievement={{ ...base, earned: true, earned_on: '2026-11-18' }} />,
      'en',
    );
    expect(screen.getByText('Helped Grandpa')).toBeTruthy();
    expect(screen.getByText('A whole Friday in the garden')).toBeTruthy();
    expect(screen.getByText('Earned')).toBeTruthy();
    expect(screen.getByText('18/11/2026')).toBeTruthy();
    expect(screen.queryByText('Not yet')).toBeNull();
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('shows an unearned badge with its progress', () => {
    renderWithLang(<AchievementBadge achievement={{ ...base, current: 1, target: 3 }} />, 'en');
    expect(screen.getByText('Not yet')).toBeTruthy();
    const bar = screen.getByRole('progressbar');
    expect(bar.getAttribute('aria-valuenow')).toBe('1');
    expect(bar.getAttribute('aria-valuemax')).toBe('3');
    expect(screen.getByText('1 of 3')).toBeTruthy();
  });

  it('shows an unearned badge without a bar when there is no target', () => {
    renderWithLang(<AchievementBadge achievement={base} />, 'en');
    expect(screen.getByText('Not yet')).toBeTruthy();
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('a waiting bonus says it is waiting', () => {
    renderWithLang(
      <AchievementBadge
        achievement={{ ...base, earned: true, earned_on: '2026-11-18', bonus_agorot: 500 }}
        bonusStatus="waiting"
      />,
      'en',
    );
    expect(screen.getByText(/5\.00/).textContent ?? '').toContain('₪');
    expect(screen.getByText('Waiting for a parent')).toBeTruthy();
  });

  it('shows no bonus line when the bonus is 0 or the badge is not earned', () => {
    renderWithLang(
      <AchievementBadge achievement={{ ...base, bonus_agorot: 500 }} bonusStatus="waiting" />,
      'en',
    );
    expect(screen.queryByText(/5\.00/)).toBeNull();
  });

  it('names the state in Hebrew', () => {
    renderWithLang(<AchievementBadge achievement={base} size="small" />, 'he');
    expect(screen.getByText('עוד לא')).toBeTruthy();
  });

  it('request achievements show progress as counts', () => {
    const cases: [AchievementView['kind'], string][] = [
      ['requests_deposited', '2 of 3'],
      ['requests_on_time', '2 of 3'],
    ];
    for (const [kind, shown] of cases) {
      const { container, unmount } = renderWithLang(
        <AchievementBadge achievement={{ ...base, kind, current: 2, target: 3 }} />,
        'en',
      );
      const line = (container.textContent ?? '').replace(/[\u00a0\u200e\u200f]/g, ' ');
      expect(line, kind).toContain(shown);
      expect(line, kind).not.toContain('₪');
      expect(screen.getByRole('progressbar').getAttribute('aria-valuemax'), kind).toBe('3');
      unmount();
    }
  });

  it('formats progress by the achievement kind', () => {
    const cases: [AchievementView['kind'], number, number, string | null][] = [
      ['interest_total', 1250, 5000, '12.50'],
      ['balance_multiple', 150, 200, '150% of 200%'],
      ['plans_held_to_end', 1, 3, '1 of 3'],
      ['goals_reached', 1, 3, '1 of 3'],
      ['streak_completed', 1, 3, '1 of 3'],
      ['challenges_completed', 2, 5, '2 of 5'],
      ['parent_awarded', 0, 1, null],
    ];
    for (const [kind, current, target, shown] of cases) {
      const { container, unmount } = renderWithLang(
        <AchievementBadge achievement={{ ...base, kind, current, target }} />,
        'en',
      );
      const line = (container.textContent ?? '').replace(/[\u00a0\u200e\u200f]/g, ' ');
      if (shown === null) {
        expect(screen.queryByRole('progressbar'), kind).toBeNull();
      } else {
        expect(line, kind).toContain(shown);
        expect(screen.getByRole('progressbar'), kind).toBeTruthy();
      }
      if (kind === 'interest_total') expect(line).toContain('₪12.50 of ₪50.00');
      // The multiple is shown once, as "current of target"; no second percentage beside it.
      if (kind === 'balance_multiple') expect(line).not.toContain('75%');
      unmount();
    }
  });
});
