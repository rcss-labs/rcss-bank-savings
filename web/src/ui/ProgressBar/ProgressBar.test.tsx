import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ProgressBar } from './ProgressBar';

describe('ProgressBar', () => {
  it('exposes value and max', () => {
    render(<ProgressBar value={250} max={1000} label="Goal progress" />);
    const bar = screen.getByRole('progressbar', { name: 'Goal progress' });
    expect(bar).toHaveAttribute('aria-valuenow', '250');
    expect(bar).toHaveAttribute('aria-valuemax', '1000');
    expect(bar).toHaveAttribute('aria-valuemin', '0');
    expect((bar.firstElementChild as HTMLElement).style.inlineSize).toBe('25%');
  });

  it('clamps above 100%', () => {
    render(<ProgressBar value={1500} max={1000} label="Goal progress" />);
    const bar = screen.getByRole('progressbar');
    expect(bar).toHaveAttribute('aria-valuenow', '1000');
    expect((bar.firstElementChild as HTMLElement).style.inlineSize).toBe('100%');
  });

  it('clamps below zero and survives a zero max', () => {
    render(<ProgressBar value={-5} max={0} label="Empty" />);
    const bar = screen.getByRole('progressbar');
    expect(bar).toHaveAttribute('aria-valuenow', '0');
    expect((bar.firstElementChild as HTMLElement).style.inlineSize).toBe('0%');
  });

  it('has no tone class by default', () => {
    render(<ProgressBar value={250} max={1000} label="Goal progress" />);
    expect(screen.getByRole('progressbar').className).not.toMatch(/\b(goal|done)\b/);
  });

  it('marks a goal bar', () => {
    render(<ProgressBar value={250} max={1000} label="Goal progress" tone="goal" />);
    expect(screen.getByRole('progressbar')).toHaveClass('goal');
  });

  it('marks a finished bar', () => {
    render(<ProgressBar value={1000} max={1000} label="Goal progress" tone="done" />);
    expect(screen.getByRole('progressbar')).toHaveClass('done');
  });
});
