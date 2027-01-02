import { readFileSync } from 'node:fs';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Page } from './Page';

describe('Page', () => {
  it('renders the title as the h1 and sets document.title', () => {
    render(<Page title="Overview">body</Page>);
    expect(screen.getByRole('heading', { level: 1, name: 'Overview' })).toBeInTheDocument();
    expect(document.title).toBe('Overview');
  });

  it('isolates a user-typed title in a bdi without putting dir on the h1', () => {
    render(
      <Page title="שרה" titleIsUserText>
        x
      </Page>,
    );
    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading).not.toHaveAttribute('dir');
    const isolated = heading.querySelector('bdi');
    expect(isolated).toHaveAttribute('dir', 'auto');
    expect(isolated).toHaveTextContent('שרה');
  });

  it('renders an ordinary title as plain text', () => {
    render(<Page title="Overview">x</Page>);
    expect(screen.getByRole('heading', { level: 1 }).querySelector('bdi')).toBeNull();
  });

  it('updates document.title when the title changes', () => {
    const { rerender } = render(<Page title="One">x</Page>);
    rerender(<Page title="Two">x</Page>);
    expect(document.title).toBe('Two');
  });

  it('renders actions and a back link', () => {
    render(
      <Page
        title="Plan"
        actions={<button type="button">Edit</button>}
        back={{ to: '/kids/1', label: 'Back to Avi' }}
      >
        x
      </Page>,
    );
    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to Avi' })).toHaveAttribute('href', '/kids/1');
  });

  it('does not move focus on a first render', () => {
    render(<Page title="Overview">x</Page>);
    expect(screen.getByRole('heading', { level: 1 })).not.toHaveFocus();
  });

  it('keeps focus on a control outside the page when the page is replaced', () => {
    const outside = <button type="button">Outside</button>;
    const { rerender } = render(
      <>
        {outside}
        <Page key="first" title="One">
          x
        </Page>
      </>,
    );
    screen.getByRole('button', { name: 'Outside' }).focus();
    rerender(
      <>
        {outside}
        <Page key="second" title="Two">
          x
        </Page>
      </>,
    );
    expect(screen.getByRole('button', { name: 'Outside' })).toHaveFocus();
  });

  // Layout is not computed in jsdom, so the rule is read from the stylesheet.
  it('lets a long unbroken title wrap instead of widening the page', () => {
    const css = readFileSync(`${import.meta.dirname}/Page.module.css`, 'utf8');
    const heading = /\.head h1\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(heading).toMatch(/overflow-wrap:\s*anywhere/);
    expect(heading).toMatch(/min-inline-size:\s*0/);
  });
});
