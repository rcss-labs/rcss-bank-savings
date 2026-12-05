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
});
