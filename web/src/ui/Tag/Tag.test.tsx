import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Tag } from './Tag';

describe('Tag', () => {
  it('shows its text and carries the tone class', () => {
    render(<Tag tone="positive">Active</Tag>);
    expect(screen.getByText('Active').className).toMatch(/positive/);
  });

  it('defaults to the neutral tone', () => {
    render(<Tag>Draft</Tag>);
    expect(screen.getByText('Draft').className).toMatch(/neutral/);
  });
});
