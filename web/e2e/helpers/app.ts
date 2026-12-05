import { type APIRequestContext, expect, type Locator, type Page } from '@playwright/test';
import type { Lang } from '../seed/seed';
import { apiAs } from '../seed/seed';
import { expectDirection, expectNoSidewaysScroll, expectTouchTargets, normalize } from './checks';

export { apiAs };

/** Signs in through the sign-in screen, the way a person does. */
export async function signIn(page: Page, username: string, password: string): Promise<void> {
  await page.goto('/sign-in');
  await fillSignIn(page, username, password);
}

/** Fills the sign-in form on the page that is already open, and submits. */
export async function fillSignIn(page: Page, username: string, password: string): Promise<void> {
  await page.locator('input[autocomplete="username"]').fill(username);
  await page.locator('input[autocomplete="current-password"]').fill(password);
  await page.locator('form button[type="submit"]').click();
}

/** Signs out from the account screen, which is where both roles find the button. */
export async function signOut(page: Page): Promise<void> {
  await page.goto('/account');
  await page
    .getByRole('button', { name: /^(Sign out|יציאה)$/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/sign-in$/);
}

/** Puts the browser in a signed-in state without typing, so a test starts where it means to. */
export async function signInQuietly(page: Page, username: string, password: string): Promise<void> {
  const response = await page.context().request.post('/api/v1/auth/login', { data: { username, password } });
  expect(response.ok(), `quiet sign-in as ${username}`).toBe(true);
}

export type HomePlanFacts = {
  plan_id: number;
  name: string;
  balance: number;
  status: string;
  goal_amount?: number;
  goal_remaining?: number;
};
export type HomeFacts = { total_saved: number; total_interest_earned: number; plans: HomePlanFacts[] };

async function readJson<T>(api: APIRequestContext, url: string): Promise<T> {
  const response = await api.get(url);
  expect(response.ok(), `GET ${url} answered ${response.status()}`).toBe(true);
  return (await response.json()) as T;
}

/** The kid's id, found as a parent. */
export async function kidIdOf(parentApi: APIRequestContext, username: string): Promise<number> {
  const users = await readJson<{ id: number; username: string }[]>(parentApi, '/api/v1/users');
  const kid = users.find((user) => user.username === username);
  if (!kid) throw new Error(`no user named ${username} in the seed`);
  return kid.id;
}

/** The figures the kid's home must show, read as a parent. */
export async function homeOf(parentApi: APIRequestContext, kidId: number): Promise<HomeFacts> {
  return readJson<HomeFacts>(parentApi, `/api/v1/kids/${kidId}/home`);
}

export const readPlan = <T>(api: APIRequestContext, planId: number, part: 'summary' | 'series' | 'entries') =>
  readJson<T>(api, `/api/v1/plans/${planId}/${part}`);

export const readPlans = (parentApi: APIRequestContext, kidId: number) =>
  readJson<{ id: number; name: string }[]>(parentApi, `/api/v1/plans?kid_id=${kidId}`);

/** What every page a kid visits must satisfy: its direction, no sideways scroll, and big enough targets on phones. */
export async function expectPageBasics(page: Page, lang: Lang, phone: boolean): Promise<void> {
  await expectDirection(page, lang);
  await expectNoSidewaysScroll(page);
  if (phone) await expectTouchTargets(page);
}

/** Waits until the text of a locator, with direction marks removed, contains what the API says it should. */
export async function expectNormalizedText(locator: Locator, expected: string): Promise<void> {
  await expect
    .poll(async () => normalize((await locator.textContent()) ?? ''), {
      message: `text should contain ${expected}`,
    })
    .toContain(expected);
}
