import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Page } from './Page';

describe('Page', () => {
  it('renders the title as the h1 and sets document.title', () => {
    render(<Page title="Overview">body</Page>);
    expect(screen.getByRole('heading', { level: 1, name: 'Overview' })).toBeInTheDocument();
    expect(document.title).toBe('Overview');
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
});
