import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ICON_IDS, RewardIcon } from './index';

// The ids the backend accepts (api/internal/rewards/icons.go), in the same order.
const API_ICON_IDS = [
  'sprout',
  'coins',
  'piggy-bank',
  'rocket',
  'flag',
  'target',
  'flame',
  'trophy',
  'star',
  'medal',
  'gem',
  'mountain',
  'calendar',
  'lock',
  'gift',
  'crown',
];

function drawing(container: HTMLElement): string {
  return container.querySelector('svg')?.innerHTML ?? '';
}

describe('RewardIcon', () => {
  it('there is a component for every IconId', () => {
    expect([...ICON_IDS]).toEqual(API_ICON_IDS);
    const drawings = new Set<string>();
    for (const id of ICON_IDS) {
      const { container } = render(<RewardIcon id={id} />);
      const path = container.querySelector('svg path');
      expect(path?.getAttribute('d'), id).toBeTruthy();
      drawings.add(drawing(container));
    }
    expect(drawings.size).toBe(API_ICON_IDS.length);
  });

  it('an unknown id falls back to the star', () => {
    const star = drawing(render(<RewardIcon id="star" />).container);
    const { container } = render(<RewardIcon id="not-an-icon" />);
    expect(drawing(container)).toBe(star);
    expect(drawing(container)).not.toBe('');
  });

  it('is decorative by default and an image when it has a title', () => {
    const decorative = render(<RewardIcon id="gem" />).container.querySelector('svg');
    expect(decorative?.getAttribute('aria-hidden')).toBe('true');
    const { getByRole } = render(<RewardIcon id="gem" title="Gem" />);
    expect(getByRole('img', { name: 'Gem' }).getAttribute('aria-hidden')).toBeNull();
  });
});
