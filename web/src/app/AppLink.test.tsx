import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { RouterProvider, useLocation } from '@/lib/router';
import { AppLink } from './AppLink';

function Where() {
  return <p data-testid="path">{useLocation().pathname}</p>;
}

describe('AppLink', () => {
  it('leaves a ctrl-click to the browser', () => {
    render(
      <RouterProvider initialPath="/">
        <AppLink to="/plans/5">Plan five</AppLink>
        <Where />
      </RouterProvider>,
    );
    const link = screen.getByRole('link', { name: 'Plan five' });
    // Record what the link did, then block jsdom's own (unimplemented) navigation.
    let leftToBrowser = false;
    const observe = (event: Event) => {
      leftToBrowser = !event.defaultPrevented;
      event.preventDefault();
    };
    document.addEventListener('click', observe);
    link.dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ctrlKey: true }),
    );
    document.removeEventListener('click', observe);
    expect(leftToBrowser).toBe(true);
    expect(screen.getByTestId('path')).toHaveTextContent('/');
  });
});
