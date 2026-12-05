import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Tag, type TagTone } from './Tag';

describe('Tag', () => {
  it('shows its text and carries the tone class', () => {
    render(<Tag tone="positive">Active</Tag>);
    expect(screen.getByText('Active').className).toMatch(/positive/);
  });

  it('defaults to the neutral tone', () => {
    render(<Tag>Draft</Tag>);
    expect(screen.getByText('Draft').className).toMatch(/neutral/);
  });

  it.each<TagTone>(['positive', 'warning', 'negative'])('puts a decorative icon before a %s tag', (tone) => {
    render(<Tag tone={tone}>Paid</Tag>);
    const tag = screen.getByText('Paid');
    const icon = tag.firstElementChild;
    expect(icon?.tagName.toLowerCase()).toBe('svg');
    expect(icon).toHaveAttribute('aria-hidden', 'true');
    expect(tag).toHaveTextContent('Paid');
  });

  it.each<TagTone>(['neutral', 'accent'])('shows no icon on a %s tag', (tone) => {
    render(<Tag tone={tone}>Paid</Tag>);
    expect(screen.getByText('Paid').querySelector('svg')).toBeNull();
  });
});
