import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LoadingState } from './LoadingState';

describe('LoadingState', () => {
  it('is a busy status with a text label', () => {
    render(<LoadingState label="Loading" />);
    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-busy', 'true');
    expect(status).toHaveTextContent('Loading');
  });

  it('shows its label next to a turning ring', () => {
    const { container } = render(<LoadingState label="Loading" />);
    const status = screen.getByRole('status');
    const ring = status.querySelector('.ring');
    expect(ring).not.toBeNull();
    expect(ring).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByText('Loading').closest('.sr-only')).toBeNull();
    expect(container.querySelector('.bar')).toBeNull();
  });
});
