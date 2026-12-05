import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ErrorState } from './ErrorState';

describe('ErrorState', () => {
  it('is an alert with title and detail', () => {
    render(<ErrorState title="Could not load" detail="Nothing was changed." />);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Could not load');
    expect(alert).toHaveTextContent('Nothing was changed.');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('offers a retry button that calls onRetry', async () => {
    const onRetry = vi.fn();
    render(<ErrorState title="Could not load" onRetry={onRetry} retryLabel="Try again" />);
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('draws the alert and the retry button as one box', () => {
    render(<ErrorState title="Could not load" onRetry={() => {}} retryLabel="Try again" />);
    const box = screen.getByRole('alert').parentElement;
    const retryButton = screen.getByRole('button', { name: 'Try again' });
    expect(box).toHaveClass('state');
    expect(box).toContainElement(retryButton);
    expect(screen.getByRole('alert')).not.toContainElement(retryButton);
  });
});
