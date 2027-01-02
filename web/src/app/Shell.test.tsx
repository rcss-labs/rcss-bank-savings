import { cleanup, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Lang } from '@/lib/i18n';
import { translate } from '@/lib/i18n';
import { apiError } from '@/test/mockApi';
import { renderApp, TEST_KID, TEST_PARENT } from '@/test/render';
import { app } from './messages';
import { navItems } from './nav';

const kidHomeApi = { 'GET /api/v1/home': { body: { total_saved: 0, total_interest_earned: 0, plans: [] } } };
const overviewRoute = { 'GET /api/v1/overview': { body: { kids: [] } } };
const roles = [
  { role: 'kid', me: TEST_KID, start: '/', other: '/account', api: {} },
  { role: 'parent', me: TEST_PARENT, start: '/parent', other: '/parent/people', api: overviewRoute },
] as const;
const languages: Lang[] = ['he', 'en'];
/** The replies the People screen (parent-people) needs when a test lands on it. */
const peopleMocks = {
  'GET /api/v1/users': { body: [] },
  'GET /api/v1/security/password-policies': { body: [] },
};
const viewports = ['phone', 'desktop'] as const;

const labelsFor = (role: 'kid' | 'parent', lang: Lang) =>
  navItems(role).map((item) => translate(app, lang, item.labelKey));

/** Waits for the signed-in shell: the loading layout has a `main` too, but no navigation. */
const ready = (lang: Lang) =>
  screen.findByRole('navigation', { name: translate(app, lang, 'main_navigation') });

const navigation = (lang: Lang) =>
  screen.getByRole('navigation', { name: translate(app, lang, 'main_navigation') });

/** The links of the main navigation in order; on phones the More sheet is opened to reach the rest. */
async function visibleNavigation(
  user: ReturnType<typeof renderApp>['user'],
  lang: Lang,
  viewport: 'phone' | 'desktop',
) {
  const nav = navigation(lang);
  const barLinks = within(nav)
    .getAllByRole('link')
    .map((link) => link.textContent);
  if (viewport === 'desktop') return barLinks;
  const more = within(nav).queryByRole('button', { name: translate(app, lang, 'more') });
  if (!more) return barLinks;
  await user.click(more);
  return within(nav)
    .getAllByRole('link')
    .map((link) => link.textContent);
}

describe.each(roles)('Shell for a $role', ({ role, me, start, other, api }) => {
  describe.each(languages)('in %s', (lang) => {
    describe.each(viewports)('on a %s', (viewport) => {
      it("renders the role's navigation items in order", async () => {
        const { user } = renderApp({ path: start, me, lang, viewport, api: { ...kidHomeApi, ...api } });
        await ready(lang);
        expect(await visibleNavigation(user, lang, viewport)).toEqual(labelsFor(role, lang));
      });

      it('the rewards item is shown for each role, in the same place on phone and desktop', async () => {
        const { user } = renderApp({ path: start, me, lang, viewport, api: { ...kidHomeApi, ...api } });
        await ready(lang);
        const names = await visibleNavigation(user, lang, viewport);
        const rewards = translate(app, lang, 'nav_rewards');
        expect(names).toContain(rewards);
        expect(names.indexOf(rewards)).toBe(role === 'kid' ? 1 : 5);
      });

      it('marks the current item', async () => {
        const { user } = renderApp({
          path: other,
          me,
          lang,
          viewport,
          api: { ...kidHomeApi, ...peopleMocks },
        });
        await ready(lang);
        await visibleNavigation(user, lang, viewport);
        const current = within(navigation(lang))
          .getAllByRole('link')
          .filter((link) => link.getAttribute('aria-current') === 'page');
        const expected = role === 'kid' ? 'nav_account' : 'nav_people';
        expect(current.map((link) => link.textContent)).toEqual([translate(app, lang, expected)]);
      });
    });

    it('the phone and desktop navigation contain the same items', async () => {
      const first = renderApp({ path: start, me, lang, viewport: 'desktop', api: { ...kidHomeApi, ...api } });
      await ready(lang);
      const desktop = await visibleNavigation(first.user, lang, 'desktop');
      cleanup();
      const second = renderApp({ path: start, me, lang, viewport: 'phone', api: { ...kidHomeApi, ...api } });
      await ready(lang);
      const phone = await visibleNavigation(second.user, lang, 'phone');
      expect(phone).toEqual(desktop);
    });
  });

  it('shows the app name, the signed-in name, a skip link and the main landmark', async () => {
    renderApp({ path: start, me, lang: 'en', api: { ...kidHomeApi, ...api } });
    await ready('en');
    const main = screen.getByRole('main');
    expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveAttribute('href', '#main');
    expect(screen.getAllByText('Family Bank').length).toBeGreaterThan(0);
    expect(screen.getAllByText(new RegExp(me.display_name)).length).toBeGreaterThan(0);
    expect(within(main).getByRole('heading', { level: 1 })).toBeInTheDocument();
  });
});

// The deposit screen loads its plan and summary.
const planFiveRoutes = {
  'GET /api/v1/plans/5': {
    body: {
      id: 5,
      kid_id: 2,
      name: 'Bike',
      status: 'active',
      accepts_pocket_money: true,
      accepts_external: true,
      accepts_rollover: false,
      monthly_cap_agorot: null,
      total_cap_agorot: null,
      withdrawal_rule: 'free',
      tax_rate_bp: 0,
    },
  },
  'GET /api/v1/plans/5/summary': {
    body: { plan_id: 5, today: '2026-12-04', earliest_deposit_date: '2026-12-01', balance_agorot: 0 },
  },
  'GET /api/v1/users': { body: [{ id: 2, display_name: 'Noa' }] },
};

describe('Shell on a phone', () => {
  it('keeps three parent items in the bar and the rest behind More', async () => {
    const { user } = renderApp({
      path: '/parent',
      me: TEST_PARENT,
      lang: 'en',
      viewport: 'phone',
      api: overviewRoute,
    });
    await ready('en');
    const nav = navigation('en');
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Overview', 'Plan types', 'Liability']);
    const more = within(nav).getByRole('button', { name: 'More' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    await user.click(more);
    expect(more).toHaveAttribute('aria-expanded', 'true');
    expect(within(nav).getByRole('link', { name: 'People' })).toBeInTheDocument();
  });

  it('marks More as current when the page is inside it, and closes the sheet after navigating', async () => {
    const { user } = renderApp({
      path: '/parent/people',
      me: TEST_PARENT,
      lang: 'en',
      viewport: 'phone',
      api: peopleMocks,
    });
    await ready('en');
    const more = within(navigation('en')).getByRole('button', { name: 'More' });
    expect(more).toHaveAttribute('aria-current', 'true');
    await user.click(more);
    await user.click(within(navigation('en')).getByRole('link', { name: 'Security' }));
    expect(await screen.findByRole('heading', { name: 'Security' })).toBeInTheDocument();
    expect(more).toHaveAttribute('aria-expanded', 'false');
  });

  it('Escape closes the More sheet and returns focus to the More button', async () => {
    const { user } = renderApp({
      path: '/parent',
      me: TEST_PARENT,
      lang: 'en',
      viewport: 'phone',
      api: overviewRoute,
    });
    await ready('en');
    const more = within(navigation('en')).getByRole('button', { name: 'More' });
    await user.click(more);
    await user.tab();
    expect(within(navigation('en')).getByRole('link', { name: 'People' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(more).toHaveFocus();
  });

  it('hides the bottom bar on a money form, where the confirm bar takes its place', async () => {
    renderApp({
      path: '/parent/plans/5/deposit',
      me: TEST_PARENT,
      lang: 'en',
      viewport: 'phone',
      api: planFiveRoutes,
    });
    await screen.findByText('Bike'); // the plan has loaded
    expect(screen.getByRole('heading', { name: 'Deposit' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });

  it('keeps the side bar on a money form on desktop', async () => {
    renderApp({
      path: '/parent/plans/5/deposit',
      me: TEST_PARENT,
      lang: 'en',
      viewport: 'desktop',
      api: planFiveRoutes,
    });
    await screen.findByText('Bike'); // the plan has loaded
    expect(screen.getByRole('heading', { name: 'Deposit' })).toBeInTheDocument();
    expect(screen.getByRole('navigation')).toBeInTheDocument();
  });
});

describe('Shell header', () => {
  const header = () => within(screen.getByRole('banner'));

  describe.each(viewports)('on a %s', (viewport) => {
    it('signs out from any page', async () => {
      const { user, api } = renderApp({
        path: '/parent',
        me: TEST_PARENT,
        lang: 'en',
        viewport,
        api: { ...overviewRoute, 'POST /api/v1/auth/logout': { status: 204 } },
      });
      await ready('en');
      await user.click(header().getByRole('button', { name: 'Sign out' }));
      expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
      expect(api.calls.some((call) => call.path === '/api/v1/auth/logout')).toBe(true);
    });

    it('switches the language and saves it to the account', async () => {
      const { user, api } = renderApp({
        path: '/parent',
        me: TEST_PARENT,
        lang: 'en',
        viewport,
        api: { ...overviewRoute, 'PATCH /api/v1/me': { body: { language: 'he' } } },
      });
      await ready('en');
      await user.click(header().getByRole('button', { name: 'עברית' }));
      expect(document.documentElement).toHaveAttribute('dir', 'rtl');
      expect(api.calls.find((call) => call.method === 'PATCH')?.body).toEqual({ language: 'he' });
    });
  });

  it('flips back and says why when the language cannot be saved', async () => {
    const { user } = renderApp({
      path: '/parent',
      me: TEST_PARENT,
      lang: 'en',
      api: { ...overviewRoute, 'PATCH /api/v1/me': 'network-error' },
    });
    await ready('en');
    await user.click(header().getByRole('button', { name: 'עברית' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('There was no answer from the server');
    expect(document.documentElement).toHaveAttribute('dir', 'ltr');
  });

  it('shows why when sign out fails, and stays signed in', async () => {
    const { user } = renderApp({
      path: '/parent',
      me: TEST_PARENT,
      lang: 'en',
      api: { ...overviewRoute, 'POST /api/v1/auth/logout': apiError(500, 'internal') },
    });
    await ready('en');
    await user.click(header().getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('navigation')).toBeInTheDocument();
  });
});
