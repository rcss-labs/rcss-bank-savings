import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ConfirmBar } from './ConfirmBar';

describe('ConfirmBar', () => {
  it('renders its buttons', () => {
    render(
      <ConfirmBar>
        <button type="button">Cancel</button>
        <button type="submit">Confirm</button>
      </ConfirmBar>,
    );
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeInTheDocument();
  });
});
