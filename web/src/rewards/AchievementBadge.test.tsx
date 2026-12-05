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

  it('uses the small size and names the state in Hebrew', () => {
    const { container } = renderWithLang(<AchievementBadge achievement={base} size="small" />, 'he');
    expect(screen.getByText('עוד לא')).toBeTruthy();
    expect(container.firstElementChild?.className).toMatch(/small/);
  });
});
