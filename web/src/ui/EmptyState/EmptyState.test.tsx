import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { EmptyState } from './EmptyState';

describe('EmptyState', () => {
  it('shows the title, description and action', () => {
    render(
      <EmptyState title="No plans yet" action={<a href="/open">Open a plan</a>}>
        Ask a parent.
      </EmptyState>,
    );
    expect(screen.getByRole('heading', { name: 'No plans yet' })).toBeInTheDocument();
    expect(screen.getByText('Ask a parent.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open a plan' })).toBeInTheDocument();
  });

  it('starts with a decorative icon', () => {
    const { container } = render(<EmptyState title="No plans yet" />);
    const firstChild = container.firstElementChild?.firstElementChild;
    expect(firstChild?.tagName.toLowerCase()).toBe('svg');
    expect(firstChild).toHaveAttribute('aria-hidden', 'true');
  });
});
