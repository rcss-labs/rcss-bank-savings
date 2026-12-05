import { act, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { getHome } from '@/lib/api';
import { apiError } from '@/test/mockApi';
import { renderApp, TEST_KID, TEST_PARENT } from '@/test/render';

const emptyHome = { body: { total_saved: 0, total_interest_earned: 0, plans: [] } };
const kidHomeApi = { 'GET /api/v1/home': emptyHome };

const policy = {
  role: 'kid',
  min_length: 8,
  require_lower: true,
  require_upper: false,
  require_digit: true,
  require_symbol: false,
  allow_username: false,
  expiry_days: 0,
  max_failed_attempts: 5,
  lock_minutes: 15,
};

/** The replies the People screen (parent-people) needs when a test lands on it. */
const peopleMocks = {
  'GET /api/v1/users': { body: [] },
  'GET /api/v1/security/password-policies': { body: [policy] },
};

const signInForm = async (user: ReturnType<typeof renderApp>['user']) => {
  await user.type(await screen.findByLabelText('Username'), 'someone');
  await user.type(screen.getByLabelText('Password'), 'secret-password');
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
};

describe('App', () => {
  it('shows a loading state, then sign-in, when there is no session', async () => {
    renderApp({
      path: '/',
      lang: 'en',
      api: {
        'GET /api/v1/auth/me': {
          status: 401,
          body: { error: { code: 'unauthenticated', message: 'unauthenticated' } },
          delayMs: 40,
        },
      },
    });
    expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByLabelText('Username')).not.toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.queryByRole('status', { busy: true })).not.toBeInTheDocument();
  });

  it('a server that cannot be reached at start-up shows a retryable error, not sign-in', async () => {
    let reachable = false;
    const { user } = renderApp({
      path: '/',
      lang: 'en',
      api: {
        'GET /api/v1/auth/me': () => (reachable ? { body: TEST_KID } : 'network-error'),
        ...kidHomeApi,
      },
    });
    expect(await screen.findByText('We could not load this')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Sign in' })).not.toBeInTheDocument();
    reachable = true;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'My savings' })).toBeInTheDocument();
  });

  it('a server error at start-up is retryable too', async () => {
    renderApp({ path: '/', lang: 'en', api: { 'GET /api/v1/auth/me': apiError(503, 'internal') } });
    expect(await screen.findByText('We could not load this')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('a signed-out visit to a protected path lands on sign-in with next', async () => {
    const { user } = renderApp({
      path: '/parent/people',
      lang: 'en',
      api: { ...peopleMocks, 'POST /api/v1/auth/login': { body: TEST_PARENT } },
    });
    await signInForm(user);
    expect(await screen.findByRole('heading', { name: 'People' })).toBeInTheDocument();
  });

  it('a kid lands on the kid home', async () => {
    renderApp({ path: '/', me: TEST_KID, lang: 'en', api: kidHomeApi });
    expect(await screen.findByRole('heading', { name: 'My savings' })).toBeInTheDocument();
  });

  it('a kid sent to a parent path is redirected to the kid home', async () => {
    renderApp({ path: '/parent/people', me: TEST_KID, lang: 'en', api: kidHomeApi });
    expect(await screen.findByRole('heading', { name: 'My savings' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'People' })).not.toBeInTheDocument();
  });

  it('a parent lands on the overview', async () => {
    renderApp({
      path: '/parent',
      me: TEST_PARENT,
      lang: 'en',
      api: { 'GET /api/v1/overview': { body: { kids: [] } } },
    });
    expect(await screen.findByRole('heading', { name: 'Overview' })).toBeInTheDocument();
  });

  it.each(['/', '/plans/3'])('a parent sent to %s is redirected to the overview', async (path) => {
    renderApp({ path, me: TEST_PARENT, lang: 'en', api: { 'GET /api/v1/overview': { body: { kids: [] } } } });
    expect(await screen.findByRole('heading', { name: 'Overview' })).toBeInTheDocument();
  });

  it('a signed-in user on the sign-in path goes to their start page', async () => {
    renderApp({ path: '/sign-in', me: TEST_KID, lang: 'en', api: kidHomeApi });
    expect(await screen.findByRole('heading', { name: 'My savings' })).toBeInTheDocument();
  });

  it('a flagged session can only see the change-password screen', async () => {
    renderApp({
      path: '/parent/people',
      me: { ...TEST_PARENT, password_change_required: true },
      lang: 'en',
      api: { 'GET /api/v1/security/password-policy': { body: { ...policy, role: 'parent' } } },
    });
    expect(await screen.findByRole('heading', { name: 'Choose a new password' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });

  it('an unknown path shows not found', async () => {
    renderApp({ path: '/no/such/page', me: TEST_KID, lang: 'en' });
    expect(await screen.findByRole('heading', { name: "We can't find that" })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to Home' })).toHaveAttribute('href', '/');
  });

  describe('a kid cannot open /parent/rewards and a parent cannot open /rewards', () => {
    it('sends a kid to the kid home', async () => {
      renderApp({ path: '/parent/rewards', me: TEST_KID, lang: 'en', api: kidHomeApi });
      expect(await screen.findByRole('heading', { name: 'My savings' })).toBeInTheDocument();
    });

    it('sends a parent to the overview', async () => {
      renderApp({
        path: '/rewards',
        me: TEST_PARENT,
        lang: 'en',
        api: { 'GET /api/v1/overview': { body: { kids: [] } } },
      });
      expect(await screen.findByRole('heading', { name: 'Overview' })).toBeInTheDocument();
    });
  });

  describe('a parent cannot open /plans/1/ask and a kid cannot open /parent/requests/1/approve', () => {
    it('sends a parent to the overview', async () => {
      renderApp({
        path: '/plans/1/ask',
        me: TEST_PARENT,
        lang: 'en',
        api: { 'GET /api/v1/overview': { body: { kids: [] } } },
      });
      expect(await screen.findByRole('heading', { name: 'Overview' })).toBeInTheDocument();
    });

    it('sends a kid to the kid home', async () => {
      renderApp({ path: '/parent/requests/1/approve', me: TEST_KID, lang: 'en', api: kidHomeApi });
      expect(await screen.findByRole('heading', { name: 'My savings' })).toBeInTheDocument();
    });
  });

  it('an expired session sends the user to sign-in and back', async () => {
    const { user } = renderApp({
      path: '/parent/people',
      me: TEST_PARENT,
      lang: 'en',
      api: {
        ...peopleMocks,
        'GET /api/v1/home': apiError(401, 'unauthenticated'),
        'POST /api/v1/auth/login': { body: TEST_PARENT },
      },
    });
    expect(await screen.findByRole('heading', { name: 'People' })).toBeInTheDocument();

    await act(async () => {
      await getHome().catch(() => undefined);
    });

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.getByText('You were signed out. Sign in to continue.')).toBeInTheDocument();

    await signInForm(user);
    expect(await screen.findByRole('heading', { name: 'People' })).toBeInTheDocument();
    expect(screen.queryByText('You were signed out. Sign in to continue.')).not.toBeInTheDocument();
  });

  it.each([
    ['https://evil.example/steal', 'kid'],
    ['//evil.example', 'kid'],
    ['/parent/people', 'kid'],
    ['/not/a/page', 'kid'],
    ['/', 'parent'],
  ])('next pointing outside the app or at another role page is ignored (%s for a %s)', async (next, role) => {
    const me = role === 'kid' ? TEST_KID : TEST_PARENT;
    const { user } = renderApp({
      path: `/sign-in?next=${encodeURIComponent(next)}`,
      lang: 'en',
      api: {
        'POST /api/v1/auth/login': { body: me },
        'GET /api/v1/overview': { body: { kids: [] } },
        ...kidHomeApi,
      },
    });
    await signInForm(user);
    const start = role === 'kid' ? 'My savings' : 'Overview';
    expect(await screen.findByRole('heading', { name: start })).toBeInTheDocument();
  });

  it('a session that must change its password after an auth failure lands on change-password', async () => {
    const flagged = { ...TEST_KID, password_change_required: true };
    let current = TEST_KID;
    renderApp({
      path: '/',
      me: TEST_KID,
      lang: 'en',
      api: {
        'GET /api/v1/auth/me': () => ({ body: current }),
        'GET /api/v1/home': apiError(403, 'password_change_required'),
        'GET /api/v1/security/password-policy': { body: policy },
      },
    });
    expect(await screen.findByRole('heading', { name: 'My savings' })).toBeInTheDocument();
    current = flagged;
    await act(async () => {
      await getHome().catch(() => undefined);
    });
    expect(await screen.findByRole('heading', { name: 'Choose a new password' })).toBeInTheDocument();
  });
});
