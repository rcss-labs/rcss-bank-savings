import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Link, RouterProvider, Routes, useLocation } from './index';

const routes = [
  { path: '/', name: 'home' },
  { path: '/plans/:id', name: 'plan' },
];

function App() {
  const { pathname } = useLocation();
  return (
    <>
      <nav>
        <Link to="/">Home</Link>
        <Link to="/plans/5">Plan five</Link>
      </nav>
      <p data-testid="path">{pathname}</p>
      <main>
        <Routes
          routes={routes}
          render={(route, params) => <h1>{route.name === 'plan' ? `Plan ${params.id}` : 'Home page'}</h1>}
          notFound={<h1>Not found</h1>}
        />
      </main>
    </>
  );
}

let scrollTo: ReturnType<typeof vi.fn>;

beforeEach(() => {
  window.history.replaceState({}, '', '/');
  scrollTo = vi.fn();
  window.scrollTo = scrollTo as unknown as typeof window.scrollTo;
});

describe('router', () => {
  it('navigating to the current path replaces the history entry', async () => {
    render(
      <RouterProvider>
        <App />
      </RouterProvider>,
    );
    const before = window.history.length;
    await userEvent.click(screen.getByRole('link', { name: 'Home' }));
    expect(window.history.length).toBe(before);
  });

  it('Link navigates without a full page load', async () => {
    render(
      <RouterProvider>
        <App />
      </RouterProvider>,
    );
    await userEvent.click(screen.getByRole('link', { name: 'Plan five' }));
    expect(screen.getByRole('heading', { name: 'Plan 5' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/plans/5');
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
  });

  it('ctrl-click is left to the browser', async () => {
    render(
      <RouterProvider>
        <App />
      </RouterProvider>,
    );
    const link = screen.getByRole('link', { name: 'Plan five' });
    expect(link).toHaveAttribute('href', '/plans/5');
    // Record what the router did, then block jsdom's own (unimplemented) navigation.
    let leftToBrowser = false;
    const observe = (e: Event) => {
      leftToBrowser = !e.defaultPrevented;
      e.preventDefault();
    };
    document.addEventListener('click', observe);
    link.dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ctrlKey: true }),
    );
    document.removeEventListener('click', observe);
    expect(leftToBrowser).toBe(true);
    expect(screen.getByRole('heading', { name: 'Home page' })).toBeInTheDocument();
  });

  it('back returns to the previous route', async () => {
    render(
      <RouterProvider>
        <App />
      </RouterProvider>,
    );
    await userEvent.click(screen.getByRole('link', { name: 'Plan five' }));
    expect(screen.getByRole('heading', { name: 'Plan 5' })).toBeInTheDocument();
    window.history.back();
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Home page' })).toBeInTheDocument());
    expect(scrollTo).toHaveBeenCalledTimes(1); // only the forward navigation; back leaves scroll to the browser
  });

  it('an unknown path renders notFound', () => {
    render(
      <RouterProvider initialPath="/nowhere/at/all">
        <App />
      </RouterProvider>,
    );
    expect(screen.getByRole('heading', { name: 'Not found' })).toBeInTheDocument();
  });

  it('aria-current marks the active link', async () => {
    render(
      <RouterProvider initialPath="/plans/5">
        <App />
      </RouterProvider>,
    );
    expect(screen.getByRole('link', { name: 'Plan five' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
    await userEvent.click(screen.getByRole('link', { name: 'Home' }));
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
  });

  it('focus moves to the heading after navigation', async () => {
    render(
      <RouterProvider>
        <App />
      </RouterProvider>,
    );
    await userEvent.click(screen.getByRole('link', { name: 'Plan five' }));
    expect(screen.getByRole('heading', { name: 'Plan 5' })).toHaveFocus();
  });
});
