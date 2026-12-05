import { readFileSync } from 'node:fs';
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

  it('shows the error icon, not the warning triangle, for errors', () => {
    render(<Notice tone="error">Broken</Notice>);
    expect(screen.getByRole('alert').querySelector('svg path')).toHaveAttribute(
      'd',
      'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v6M12 16.5h.1',
    );
  });

  it('shows a title when given', () => {
    render(
      <Notice tone="info" title="Heads up">
        Details
      </Notice>,
    );
    expect(screen.getByText('Heads up')).toBeInTheDocument();
  });

  // Layout is not computed in jsdom, so the rule is read from the stylesheet.
  it('lets a long unbroken word wrap instead of widening the page', () => {
    const css = readFileSync(`${import.meta.dirname}/Notice.module.css`, 'utf8');
    const body = /\.body\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(body).toMatch(/overflow-wrap:\s*anywhere/);
    expect(body).toMatch(/min-inline-size:\s*0/);
  });
});
