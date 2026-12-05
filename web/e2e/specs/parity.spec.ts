import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { APIRequestContext, Page } from '@playwright/test';
import { apiAs, kidIdOf, signInQuietly } from '../helpers/app';
import { expectNoSidewaysScroll, expectTouchTargets } from '../helpers/checks';
import { expect, test } from '../helpers/fixtures';
import {
  GOAL_PLAN_NAME,
  LONG_PLAN_NAME,
  makeMaturedPlanReady,
  planEntries,
  planNamed,
  REACHABLE_GOAL_PLAN_NAME,
} from '../helpers/parent';
import { askVia, requestOptionsOf, requestsOf } from '../helpers/requests';
import { type Lang, SEED_PASSWORD_KID } from '../seed/seed';

/** One screen of the app, as a person at that screen's role reaches it. */
type Route = {
  path: string;
  role: 'parent' | 'kid' | 'public';
  /** Money forms: on a phone the confirm bar replaces the bottom navigation, by design. */
  form?: boolean;
};

/** The five sections of the parent's Rewards screen. */
const REWARD_TABS = ['awards', 'streaks', 'challenges', 'achievements', 'settings'] as const;

const PHONE = { width: 360, height: 740 } as const;
const DESKTOP = { width: 1280, height: 800 } as const;

const here = dirname(fileURLToPath(import.meta.url));
const resultsDir = resolve(here, '../../test-results/parity');

/**
 * The kid's one waiting request, so the overview, the plan screens, the Rewards screen and the approve screen are
 * swept with a request on them. The WebKit run shares the phone kid, so an existing one is reused.
 */
async function pendingRequestOf(kidUsername: string, kidId: number, planIds: number[]) {
  const kidApi = await apiAs(kidUsername, SEED_PASSWORD_KID);
  try {
    const waiting = (await requestsOf(kidApi, kidId)).find((candidate) => candidate.status === 'pending');
    if (waiting) return waiting;
    for (const planId of planIds) {
      const options = await requestOptionsOf(kidApi, planId);
      if (options.can_ask && (options.max_agorot === null || options.max_agorot >= 500)) {
        return await askVia(kidApi, planId, 500, 'pocket_money', 'parity sweep');
      }
    }
    throw new Error(`${kidUsername} cannot ask for 5.00 in either goal plan`);
  } finally {
    await kidApi.dispose();
  }
}

/** Every screen of the app, with ids from the seed. The matured plan is made collectable first. */
async function allRoutes(parentApi: APIRequestContext, kidUsername: string, lang: Lang): Promise<Route[]> {
  const kidId = await kidIdOf(parentApi, kidUsername);
  const goal = await planNamed(parentApi, kidId, GOAL_PLAN_NAME[lang]);
  const gift = await planNamed(parentApi, kidId, LONG_PLAN_NAME);
  const matured = await makeMaturedPlanReady(parentApi, kidId, lang);
  const reversible = (await planEntries(parentApi, goal.id)).find(
    (entry) => entry.kind === 'deposit' && !entry.reversed,
  );
  if (!reversible) throw new Error('the goal plan has no deposit to reverse');
  const types = (await (await parentApi.get('/api/v1/plan-types')).json()) as { id: number }[];
  const [firstType] = types;
  if (!firstType) throw new Error('the bank has no plan types');
  const plan = (id: number) => `/parent/plans/${id}`;
  const request = await pendingRequestOf(kidUsername, kidId, [
    goal.id,
    (await planNamed(parentApi, kidId, REACHABLE_GOAL_PLAN_NAME[lang])).id,
  ]);

  return [
    { path: '/parent', role: 'parent' },
    { path: `/parent/kids/${kidId}`, role: 'parent' },
    { path: plan(goal.id), role: 'parent' },
    { path: plan(gift.id), role: 'parent' },
    { path: plan(matured.id), role: 'parent' },
    { path: `${plan(goal.id)}/deposit`, role: 'parent', form: true },
    { path: `${plan(goal.id)}/withdraw`, role: 'parent', form: true },
    { path: `${plan(goal.id)}/bonus`, role: 'parent', form: true },
    { path: `/parent/requests/${request.id}/approve`, role: 'parent', form: true },
    ...(request.plan_id === goal.id ? [] : [{ path: plan(request.plan_id), role: 'parent' } as Route]),
    { path: `${plan(matured.id)}/pay-out`, role: 'parent', form: true },
    { path: `${plan(matured.id)}/roll-over`, role: 'parent', form: true },
    { path: `${plan(goal.id)}/entries/${reversible.id}/reverse`, role: 'parent', form: true },
    { path: '/parent/plan-types', role: 'parent' },
    { path: '/parent/plan-types/new', role: 'parent' },
    { path: `/parent/plan-types/${firstType.id}`, role: 'parent' },
    { path: `/parent/open-plan?kid=${kidId}`, role: 'parent' },
    { path: '/parent/liability', role: 'parent' },
    ...REWARD_TABS.map((tab): Route => ({ path: `/parent/rewards?tab=${tab}`, role: 'parent' })),
    { path: '/parent/people', role: 'parent' },
    { path: '/parent/security', role: 'parent' },
    { path: '/account', role: 'parent' },
    { path: '/change-password', role: 'parent' },
    { path: '/', role: 'kid' },
    { path: '/rewards', role: 'kid' },
    { path: `/plans/${goal.id}`, role: 'kid' },
    { path: `/plans/${request.plan_id}/ask`, role: 'kid', form: true },
    ...(request.plan_id === goal.id ? [] : [{ path: `/plans/${request.plan_id}`, role: 'kid' } as Route]),
    { path: `/plans/${matured.id}`, role: 'kid' },
    { path: `/plans/${gift.id}`, role: 'kid' },
    { path: '/account', role: 'kid' },
    { path: '/change-password', role: 'kid' },
    { path: '/sign-in', role: 'public' },
  ];
}

const routesCache = new Map<string, Promise<Route[]>>();

/** The routes of this project, found once (this also makes the matured plan collectable, once). */
function routesFor(parentApi: APIRequestContext, accounts: Who & { kid: { lang: Lang } }): Promise<Route[]> {
  const key = test.info().project.name;
  let routes = routesCache.get(key);
  if (!routes) {
    routes = allRoutes(parentApi, accounts.kid.username, accounts.kid.lang);
    routesCache.set(key, routes);
  }
  return routes;
}

type Who = { parent: { username: string; password: string }; kid: { username: string; password: string } };

/** Visits every route as the right person, calling `visit` once the screen has settled. */
async function sweep(
  page: Page,
  routes: Route[],
  who: Who,
  visit: (route: Route) => Promise<void>,
  { settleFirst = true }: { settleFirst?: boolean } = {},
): Promise<void> {
  let signedInAs: Route['role'] | null = null;
  for (const route of routes) {
    if (route.role !== signedInAs) {
      await page.context().clearCookies();
      if (route.role === 'parent') await signInQuietly(page, who.parent.username, who.parent.password);
      if (route.role === 'kid') await signInQuietly(page, who.kid.username, who.kid.password);
      signedInAs = route.role;
    }
    if (settleFirst) await settle(page, route.path);
    try {
      await visit(route);
    } catch (error) {
      // Say which screen failed: the sweep covers dozens.
      throw new Error(
        `${route.role} ${route.path}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}

/** Opens the address and waits until the screen has its heading and nothing is loading. */
async function settle(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await expect(page.locator('h1').first(), `${path} shows a heading`).toBeVisible();
  await page.waitForLoadState('networkidle');
}

const languageOf = (route: Route, lang: { parent: Lang; kid: Lang }): Lang | null =>
  route.role === 'public' ? null : lang[route.role];

test.describe.configure({ timeout: 240_000 });

type Snapshot = { actions: string[]; navigation: string[]; figures: string[] };

/** What a person can press, and what amounts and dates they can read, on the screen as it is now. */
async function snapshotOf(page: Page, withNavigation: boolean): Promise<Snapshot> {
  // On a phone the less-used destinations are behind "More"; open it so they count as reachable.
  const more = page.locator('nav button[aria-controls]');
  if (withNavigation && (await more.count()) > 0) await more.first().click();
  return page.evaluate((includeNavigation) => {
    const clean = (text: string) =>
      text.replace(/[‎‏؜‪-‮⁦-⁩]/g, '').replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim();
    const shown = (element: Element) => (element as HTMLElement).checkVisibility();
    const nameOf = (element: Element) =>
      // biome-ignore lint/performance/useDomNodeTextContent: the visible (rendered) text is what is asserted, hidden nodes must not count
      clean(element.getAttribute('aria-label') ?? (element as HTMLElement).innerText ?? '');
    const main = document.querySelector('main');
    // A screen with sections reaches them by a tab bar on a desktop and by a select on a phone. They are the same
    // choices, so each is listed as "section: <tab id>" whichever way the screen offers it.
    const tab = new URL(location.href).searchParams.get('tab');
    const picker = tab
      ? [...(main?.querySelectorAll('select') ?? [])].find((select) =>
          [...select.options].some((option) => option.value === tab),
        )
      : undefined;
    const tabLinks = [...(main?.querySelectorAll('nav a[href*="tab="]') ?? [])];
    const sections = (
      picker
        ? [...picker.options].map((option) => option.value)
        : tabLinks.map((link) => new URL((link as HTMLAnchorElement).href).searchParams.get('tab') ?? '')
    ).map((id) => `section: ${id}`);
    const actions = [
      ...[...(main?.querySelectorAll('a[href], button, [role="button"], summary') ?? [])]
        .filter((element) => shown(element) && !tabLinks.includes(element))
        .map((element) => `${element.tagName === 'A' ? 'link' : 'button'}: ${nameOf(element)}`),
      ...sections,
    ].sort();
    const navigation = includeNavigation
      ? [...document.querySelectorAll('nav a[href]')]
          .filter((element) => !tabLinks.includes(element))
          .filter(shown)
          .map((element) => `${(element as HTMLAnchorElement).getAttribute('href') ?? ''} ${nameOf(element)}`)
          .sort()
      : [];
    // biome-ignore lint/performance/useDomNodeTextContent: the visible (rendered) text is what is asserted, hidden nodes must not count
    const text = clean(main?.innerText ?? '');
    const figures = [
      ...new Set([
        // An amount has exactly two decimals and is not part of a longer number or of a date such as 1.10.2026.
        ...(text.match(/(?<![\d.])\d[\d,]*\.\d{2}(?!\d|\.\d)/g) ?? []),
        ...(text.match(/\d{1,2}[./]\d{1,2}[./]\d{4}/g) ?? []),
      ]),
    ].sort();
    return { actions, navigation, figures };
  }, withNavigation);
}

type Both = Record<string, { phone: Snapshot; desktop: Snapshot }>;
const snapshotCache = new Map<string, Promise<Both>>();

/**
 * The same screens at both sizes in one browser, one after the other, so the bank has not changed in between.
 * Both comparison tests read the same sweep, so it runs once per project.
 */
function snapshotBothSizes(page: Page, routes: Route[], who: Who): Promise<Both> {
  const project = test.info().project.name;
  const cached = snapshotCache.get(project);
  if (cached) return cached;
  const sweepOnce = async (): Promise<Both> => {
    const result: Both = {};
    await sweep(
      page,
      routes,
      who,
      async (route) => {
        const nav = !route.form;
        await page.setViewportSize(PHONE);
        await settle(page, route.path);
        const phone = await snapshotOf(page, nav);
        await page.setViewportSize(DESKTOP);
        await settle(page, route.path);
        const desktop = await snapshotOf(page, nav);
        result[`${route.role}: ${route.path}`] = { phone, desktop };
      },
      { settleFirst: false },
    );
    mkdirSync(resultsDir, { recursive: true });
    writeFileSync(resolve(resultsDir, `${project}.json`), JSON.stringify(result, null, 2));
    return result;
  };
  const started = sweepOnce();
  snapshotCache.set(project, started);
  return started;
}

test('every screen offers the same actions at phone and desktop size', async ({
  page,
  accounts,
  parentApi,
}) => {
  const routes = await routesFor(parentApi, accounts);
  const both = await snapshotBothSizes(page, routes, accounts);

  const differences: string[] = [];
  for (const [key, { phone, desktop }] of Object.entries(both)) {
    if (JSON.stringify(phone.actions) !== JSON.stringify(desktop.actions)) {
      differences.push(
        `${key}: only on the phone ${JSON.stringify(phone.actions.filter((name) => !desktop.actions.includes(name)))}, ` +
          `only on the desktop ${JSON.stringify(desktop.actions.filter((name) => !phone.actions.includes(name)))}`,
      );
    }
    if (JSON.stringify(phone.navigation) !== JSON.stringify(desktop.navigation)) {
      differences.push(
        `${key}: navigation ${JSON.stringify(phone.navigation)} vs ${JSON.stringify(desktop.navigation)}`,
      );
    }
    expect(desktop.actions.length, `${key} has something to press at desktop size`).toBeGreaterThan(0);
  }
  expect(differences).toEqual([]);
});

test('every screen shows the same data at phone and desktop size', async ({ page, accounts, parentApi }) => {
  const routes = await routesFor(parentApi, accounts);
  const both = await snapshotBothSizes(page, routes, accounts);
  const differences: string[] = [];
  for (const [key, { phone, desktop }] of Object.entries(both)) {
    const missingOnPhone = desktop.figures.filter((figure) => !phone.figures.includes(figure));
    const missingOnDesktop = phone.figures.filter((figure) => !desktop.figures.includes(figure));
    if (missingOnPhone.length > 0 || missingOnDesktop.length > 0) {
      differences.push(
        `${key}: missing on the phone ${missingOnPhone}, missing on the desktop ${missingOnDesktop}`,
      );
    }
  }
  expect(differences).toEqual([]);
  const withFigures = Object.values(both).filter(({ desktop }) => desktop.figures.length > 0);
  expect(withFigures.length, 'the sweep reads amounts and dates on many screens').toBeGreaterThan(10);
});

test('no screen scrolls sideways at 360 px', async ({ page, accounts, parentApi, phone }) => {
  test.skip(!phone, 'a phone check');
  const routes = await routesFor(parentApi, accounts);
  await page.setViewportSize(PHONE);
  const names: string[] = [];
  await sweep(page, routes, accounts, async (route) => {
    names.push(route.path);
    await expectNoSidewaysScroll(page);
  });
  const gift = await planNamed(parentApi, await kidIdOf(parentApi, accounts.kid.username), LONG_PLAN_NAME);
  expect(names, 'the long mixed-direction plan name is on the sweep').toContain(`/parent/plans/${gift.id}`);
});

test('no screen scrolls sideways at tablet widths', async ({ page, accounts, parentApi, phone }) => {
  test.skip(phone, 'run once per language, on the desktop projects');
  const routes = await routesFor(parentApi, accounts);
  for (const width of [720, 820, 1023]) {
    await page.setViewportSize({ width, height: 900 });
    await sweep(page, routes, accounts, async () => {
      try {
        await expectNoSidewaysScroll(page);
      } catch (error) {
        throw new Error(`at ${width}px: ${error instanceof Error ? error.message : String(error)}`);
      }
    });
  }
});

test('every control on every screen is at least 44 px at phone size', async ({
  page,
  accounts,
  parentApi,
  phone,
}) => {
  test.skip(!phone, 'a phone check');
  const routes = await routesFor(parentApi, accounts);
  await page.setViewportSize(PHONE);
  await sweep(page, routes, accounts, async () => {
    await expectTouchTargets(page);
  });
});

test('every screen sets the page direction for its language and has exactly one h1', async ({
  page,
  accounts,
  parentApi,
}) => {
  const lang = { parent: accounts.parent.lang, kid: accounts.kid.lang };
  const routes = await routesFor(parentApi, accounts);
  await sweep(page, routes, accounts, async (route) => {
    const html = page.locator('html');
    const expected = languageOf(route, lang);
    if (expected) {
      await expect(html, route.path).toHaveAttribute('lang', expected);
      await expect(html, route.path).toHaveAttribute('dir', expected === 'he' ? 'rtl' : 'ltr');
    } else {
      // Signed out, the screen speaks the device's language, but direction must still follow it.
      const shown = (await html.getAttribute('lang')) as Lang;
      expect(['he', 'en'], route.path).toContain(shown);
      await expect(html, route.path).toHaveAttribute('dir', shown === 'he' ? 'rtl' : 'ltr');
    }
    await expect(page.locator('h1'), `${route.path} has exactly one h1`).toHaveCount(1);
  });
});

test('every screen can be reached and operated by keyboard alone', async ({
  page,
  accounts,
  parentApi,
  phone,
}) => {
  test.skip(phone, 'a desktop check: a keyboard is what a desktop has');
  const routes = await routesFor(parentApi, accounts);
  await sweep(page, routes, accounts, async (route) => {
    const report = await page.evaluate(() => {
      const selector =
        'a[href], button:not([disabled]), input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex="0"]';
      const reachable = (element: Element) =>
        (element as HTMLElement).checkVisibility() && (element as HTMLElement).tabIndex >= 0;
      // A radio group is one tab stop: the checked radio, or the first when none is checked.
      const seenGroups = new Set<string>();
      const wanted = [...document.querySelectorAll(selector)].filter(reachable).filter((element) => {
        if (!(element instanceof HTMLInputElement) || element.type !== 'radio') return true;
        const group = `${element.form?.id ?? ''}|${element.name}`;
        const checked = document.querySelector(
          `input[type="radio"][name="${CSS.escape(element.name)}"]:checked`,
        );
        if (checked ? element !== checked : seenGroups.has(group)) return false;
        seenGroups.add(group);
        return true;
      });
      for (const [index, element] of wanted.entries()) element.setAttribute('data-wanted', String(index));
      (document.activeElement as HTMLElement | null)?.blur();
      return { count: wanted.length };
    });
    expect(report.count, `${route.path} has something to focus`).toBeGreaterThan(0);

    const visited = new Set<string>();
    let previous = '';
    let stuck = 0;
    for (let press = 0; press < report.count + 12; press += 1) {
      await page.keyboard.press('Tab');
      const focused = await page.evaluate(() => {
        const element = document.activeElement;
        if (!element || element === document.body) return 'body|1';
        const tabStops = element instanceof HTMLInputElement && element.type === 'date' ? 4 : 1;
        return `${element.getAttribute('data-wanted') ?? `other:${element.tagName}`}|${tabStops}`;
      });
      // A date field is four tab stops (month, day, year, the picker button) inside one element; anything else repeating is a trap.
      const [now, tabStops] = [focused.split('|')[0] ?? '', Number(focused.split('|')[1] ?? 1)];
      if (now === previous && now !== 'body') stuck += 1;
      else stuck = 0;
      expect(stuck, `${route.path}: focus is stuck on ${now}`).toBeLessThan(tabStops);
      previous = now;
      if (/^\d+$/.test(now)) visited.add(now);
      if (visited.size === report.count) break;
    }
    const missed = [...Array(report.count).keys()].map(String).filter((index) => !visited.has(index));
    const missedNames = await page.evaluate(
      (indexes) =>
        indexes.map((index) => {
          const element = document.querySelector(`[data-wanted="${index}"]`);
          return `${element?.tagName.toLowerCase()} "${(element?.textContent ?? '').trim().slice(0, 30)}"`;
        }),
      missed,
    );
    expect(missedNames, `${route.path}: controls the Tab key never reached`).toEqual([]);
  });
});

test('no screen makes a request to another origin', async ({ page, accounts, parentApi, baseURL }) => {
  const routes = await routesFor(parentApi, accounts);
  const home = new URL(baseURL ?? '').origin;
  const foreign: string[] = [];
  let seen = 0;
  page.on('request', (request) => {
    const url = request.url();
    if (url.startsWith('data:') || url.startsWith('blob:')) return;
    seen += 1;
    if (new URL(url).origin !== home) foreign.push(url);
  });
  await sweep(page, routes, accounts, async () => {});
  expect(seen, 'the sweep made requests to watch').toBeGreaterThan(routes.length);
  expect(foreign).toEqual([]);
});
