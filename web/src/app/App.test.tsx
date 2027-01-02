import { act, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  type Entry,
  type EntryKind,
  getHome,
  type Plan,
  type PlanSummary,
  type Series,
  type User,
} from '@/lib/api';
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

  it('a screen downloaded on first visit still gets focus on its heading', async () => {
    const { user } = renderApp({
      path: '/account',
      me: TEST_PARENT,
      lang: 'en',
      api: {
        'GET /api/v1/rewards/awards': { body: [] },
        'GET /api/v1/users': { body: [] },
        'GET /api/v1/rewards/settings': { body: { kids: [] } },
      },
    });
    await user.click(await screen.findByRole('link', { name: 'Rewards' }));
    // The first visit downloads the screen's code, which can outlast the default wait on a busy machine.
    const heading = await screen.findByRole('heading', { level: 1, name: 'Rewards' }, { timeout: 5000 });
    expect(heading).toHaveFocus();
  });

  describe('a screen that fails to draw', () => {
    const plan: Plan = {
      id: 7,
      kid_id: 2,
      plan_type_id: 1,
      name: 'Bike',
      goal_name: 'Red bike',
      goal_amount_agorot: 90000,
      emblem: null,
      opened_on: '2026-06-05',
      bonus_until: '2027-06-04',
      matures_on: '2027-12-04',
      status: 'active',
      accepts_pocket_money: true,
      accepts_external: true,
      accepts_rollover: false,
      bonus_rate_bp: 7959,
      bonus_months: 12,
      base_rate_bp: 400,
      term_months: 18,
      monthly_cap_agorot: 20000,
      total_cap_agorot: 150000,
      withdrawal_rule: 'penalty',
      penalty_months: 2,
      tax_rate_bp: 1000,
      is_goal: true,
    };
    const summary: PlanSummary = {
      plan_id: 7,
      status: 'active',
      today: '2026-12-04',
      balance_agorot: 31260,
      deposits_total_agorot: 26000,
      profit_agorot: 5260,
      interest_earned_agorot: 5060,
      bonuses_earned_agorot: 0,
      current_rate_bp: 7959,
      net_if_ended_today_agorot: 30754,
      earliest_deposit_date: '2026-12-01',
      monthly_cap_remaining_agorot: 16000,
      total_cap_remaining_agorot: 118000,
      goal_remaining_agorot: 58740,
      goal_reached: false,
    };
    const series: Series = {
      history: [{ date: '2026-06-05', balance: 8000 }],
      projection: [{ date: '2027-06-04', balance: 41891 }],
    };
    const users: User[] = [
      {
        id: 1,
        role: 'parent',
        username: 'dana',
        display_name: 'Dana',
        language: 'en',
        pocket_money_agorot: 0,
        min_saving_agorot: 0,
        active: true,
        must_change_password: false,
      },
    ];
    const brandNewEntry = {
      id: 10,
      plan_id: 7,
      kind: 'brand_new' as unknown as EntryKind,
      amount_agorot: 1000,
      source: null,
      effective_date: '2026-12-01',
      interest_month: null,
      reverses_entry_id: null,
      group_id: null,
      profit_part_agorot: null,
      tax_rate_bp: null,
      tax_waived: false,
      note: '',
      created_by: 1,
      created_at: '2026-12-01T10:00:00Z',
      reversed: false,
    } satisfies Entry;
    const planApi = {
      'GET /api/v1/plans/7': { body: plan },
      'GET /api/v1/plans/7/summary': { body: summary },
      'GET /api/v1/plans/7/entries': { body: [brandNewEntry] },
      'GET /api/v1/plans/7/series': { body: series },
      'GET /api/v1/users': { body: users },
      'GET /api/v1/overview': { body: { kids: [] } },
    };

    it('shows the error box inside the app frame, with navigation still there', async () => {
      renderApp({ path: '/parent/plans/7', me: TEST_PARENT, lang: 'en', viewport: 'desktop', api: planApi });
      expect(
        await screen.findByRole('heading', { level: 1, name: 'We could not load this' }),
      ).toBeInTheDocument();
      expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument();
    });

    it('a menu link opens the new screen after the error', async () => {
      const { user } = renderApp({
        path: '/parent/plans/7',
        me: TEST_PARENT,
        lang: 'en',
        viewport: 'desktop',
        api: planApi,
      });
      await screen.findByRole('heading', { level: 1, name: 'We could not load this' });
      await user.click(
        within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Overview' }),
      );
      expect(await screen.findByRole('heading', { level: 1, name: 'Overview' })).toBeInTheDocument();
      expect(screen.queryByText('We could not load this')).not.toBeInTheDocument();
    });
  });
});
