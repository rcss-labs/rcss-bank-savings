import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { matchPath, RouterProvider, useLocation, useNavigate } from './index';

const routes = [
  { path: '/', name: 'home' },
  { path: '/plans/:id', name: 'plan' },
];

/** A minimal link for the tests: a plain anchor that navigates through the router. */
function Link({ to, children }: { to: string; children: string }) {
  const navigate = useNavigate();
  return (
    <a
      href={to}
      onClick={(event) => {
        event.preventDefault();
        navigate(to);
      }}
    >
      {children}
    </a>
  );
}

function CurrentRoute() {
  const { pathname } = useLocation();
  for (const route of routes) {
    const params = matchPath(route.path, pathname);
    if (params) return <h1>{route.name === 'plan' ? `Plan ${params.id}` : 'Home page'}</h1>;
  }
  return <h1>Not found</h1>;
}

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
        <CurrentRoute />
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

  it('navigating without a full page load', async () => {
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
