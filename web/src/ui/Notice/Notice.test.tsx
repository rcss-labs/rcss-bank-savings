import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Notice } from './Notice';

describe('Notice', () => {
  it.each(['info', 'success', 'warning'] as const)('uses role status for %s', (tone) => {
    render(<Notice tone={tone}>Hello</Notice>);
    expect(screen.getByRole('status')).toHaveTextContent('Hello');
  });

  it('uses role alert for errors', () => {
    render(<Notice tone="error">Broken</Notice>);
    expect(screen.getByRole('alert')).toHaveTextContent('Broken');
  });

  it('shows a title when given', () => {
    render(
      <Notice tone="info" title="Heads up">
        Details
      </Notice>,
    );
    expect(screen.getByText('Heads up')).toBeInTheDocument();
  });
});
