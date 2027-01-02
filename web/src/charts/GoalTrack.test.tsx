import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithLang } from '@/test/render';
import { GoalTrack } from './GoalTrack';
import { Sparkline } from './Sparkline';

const fills = () =>
  [...screen.getByRole('progressbar').children].map(
    (step) => (step.firstChild as HTMLElement).style.inlineSize,
  );

describe('GoalTrack', () => {
  it('fills ten steps, the one in progress partly, and says the percent', () => {
    renderWithLang(<GoalTrack balance={2800} goal={45000} />, 'en');
    const bar = screen.getByRole('progressbar', { name: 'Progress to the goal' });
    expect(bar).toHaveAttribute('aria-valuenow', '2800');
    expect(bar).toHaveAttribute('aria-valuemax', '45000');
    expect(bar).toHaveAttribute('aria-valuetext', '6% of the goal');
    expect(fills()).toEqual(['62%', ...Array(9).fill('0%')]);
  });

  it('never shows the goal as reached one agora short of it', () => {
    renderWithLang(<GoalTrack balance={44999} goal={45000} />, 'en');
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuetext', '99% of the goal');
    expect(fills()).toEqual([...Array(9).fill('100%'), '99%']);
  });

  it('stays within the bar above the goal, and draws nothing without one', () => {
    const view = renderWithLang(<GoalTrack balance={90000} goal={45000} />, 'en');
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '45000');
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuetext', '100% of the goal');
    view.unmount();
    renderWithLang(<GoalTrack balance={100} goal={0} />, 'en');
    expect(screen.queryByRole('progressbar')).toBeNull();
  });
});

describe('Sparkline', () => {
  it('is decorative and draws left to right without NaN', () => {
    const { container } = renderWithLang(<Sparkline values={[0, 500, 300]} emblem="bike" />, 'he');
    const svg = container.querySelector('svg') as SVGSVGElement;
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    const xs = [...(svg.querySelector('path')?.getAttribute('d') ?? '').matchAll(/[ML]([\d.]+),/g)].map((m) =>
      Number(m[1]),
    );
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
    expect(svg.innerHTML).not.toMatch(/NaN|Infinity/);
  });

  it('copes with a flat series and draws nothing for no data', () => {
    const flat = renderWithLang(<Sparkline values={[7]} emblem="tent" />);
    expect(flat.container.innerHTML).not.toMatch(/NaN|Infinity/);
    flat.unmount();
    expect(renderWithLang(<Sparkline values={[]} emblem="tent" />).container.querySelector('svg')).toBeNull();
  });
});
