import { render, screen } from '@testing-library/react';
import type { AnchorHTMLAttributes } from 'react';
import { describe, expect, it } from 'vitest';
import { LinkButton } from './LinkButton';
import { LinkContext } from './LinkContext';

function RouterLink({ to, ...rest }: { to: string } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <a href={`#routed${to}`} data-router {...rest} />;
}

describe('LinkButton', () => {
  it('renders a plain anchor without a router', () => {
    render(<LinkButton to="/plans">Plans</LinkButton>);
    expect(screen.getByRole('link', { name: 'Plans' })).toHaveAttribute('href', '/plans');
  });

  it('uses the Link supplied through LinkContext', () => {
    render(
      <LinkContext value={RouterLink}>
        <LinkButton to="/plans" variant="secondary">
          Plans
        </LinkButton>
      </LinkContext>,
    );
    const link = screen.getByRole('link', { name: 'Plans' });
    expect(link).toHaveAttribute('href', '#routed/plans');
    expect(link).toHaveAttribute('data-router');
  });
});
