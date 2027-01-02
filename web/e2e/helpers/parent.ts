import { type APIRequestContext, expect, type Locator, type Page, request } from '@playwright/test';
import { moneyFormMessages } from '@/features/money-forms/messages';
import { overviewMessages } from '@/features/parent-overview/messages';
import { type Catalog, type Lang, type Params, translate } from '@/lib/i18n/messages';
import { baseUrl } from '../seed/seed';
import { expectNormalizedText } from './app';
import { money, normalize } from './checks';

/**
 * Looks up the app's own words for a screen, so the specs name controls and messages the way the
 * screen does in the project's language instead of keeping a second copy of every string.
 */
export function translator<K extends string>(catalog: Catalog<K>, lang: Lang) {
  return (key: K, params?: Params): string => translate(catalog, lang, key, params);
}

/** The temporary password for accounts the specs create; it satisfies the seeded kid policy. */
export const TEMPORARY_PASSWORD = 'tempadded123';

export const MATURED_PLAN_NAME: Record<Lang, string> = {
  he: 'החיסכון מהשנה שעברה',
  en: "Last year's savings",
};
export const GOAL_PLAN_NAME: Record<Lang, string> = { he: 'חיסכון לאופניים', en: 'Bike savings' };
/** The second goal plan rewards.sql adds: its goal is within reach at the seeded saving pace. */
export const REACHABLE_GOAL_PLAN_NAME: Record<Lang, string> = { he: 'חיסכון למצלמה', en: 'Camera savings' };
export const LONG_PLAN_NAME = 'אבcd'.repeat(25);

type Json = Record<string, unknown>;

async function send<T>(
  api: APIRequestContext,
  method: 'post' | 'patch' | 'put',
  url: string,
  data: unknown,
  headers?: Record<string, string>,
): Promise<T> {
  const response = await api[method](url, { data, ...(headers ? { headers } : {}) });
  expect(response.ok(), `${method.toUpperCase()} ${url} answered ${response.status()}`).toBe(true);
  return (response.status() === 204 ? undefined : await response.json()) as T;
}

async function get<T>(api: APIRequestContext, url: string): Promise<T> {
  const response = await api.get(url);
  expect(response.ok(), `GET ${url} answered ${response.status()}`).toBe(true);
  return (await response.json()) as T;
}

/** A running count, so every plan or kid a test creates has its own idempotency key. */
let keyCounter = 0;
const newKey = () => `e2e-${process.pid}-${Date.now()}-${keyCounter++}`;

export type ApiPlan = {
  id: number;
  kid_id: number;
  name: string;
  status: 'active' | 'matured' | 'closed';
  matures_on: string;
  bonus_until: string;
  opened_on: string;
  base_rate_bp: number;
  bonus_rate_bp: number;
  tax_rate_bp: number;
  monthly_cap_agorot: number | null;
};
export type ApiEntry = {
  id: number;
  plan_id: number;
  kind: string;
  amount_agorot: number;
  effective_date: string;
  group_id: string | null;
  tax_waived: boolean;
  reversed: boolean;
  reverses_entry_id: number | null;
  note: string;
};
export type ApiSummary = {
  status: string;
  balance_agorot: number;
  earliest_deposit_date: string;
  today: string;
  monthly_cap_remaining_agorot: number | null;
};

export const planSummary = (api: APIRequestContext, planId: number) =>
  get<ApiSummary>(api, `/api/v1/plans/${planId}/summary`);
export const planEntries = (api: APIRequestContext, planId: number) =>
  get<ApiEntry[]>(api, `/api/v1/plans/${planId}/entries`);

/** The kid's plans, newest last, by the name the seed gave them. */
export async function planNamed(api: APIRequestContext, kidId: number, name: string): Promise<ApiPlan> {
  const plans = await get<ApiPlan[]>(api, `/api/v1/plans?kid_id=${kidId}`);
  const plan = plans.find((candidate) => candidate.name === name);
  if (!plan) throw new Error(`kid ${kidId} has no plan named ${name}`);
  return plan;
}

/** A kid account made through the API, for tests that need their own kid. */
export async function createKid(
  api: APIRequestContext,
  username: string,
  displayName: string,
  language: Lang,
): Promise<number> {
  const user = await send<{ id: number }>(api, 'post', '/api/v1/users', {
    role: 'kid',
    username,
    display_name: displayName,
    password: TEMPORARY_PASSWORD,
  });
  await send(api, 'patch', `/api/v1/users/${user.id}`, { language });
  return user.id;
}

/** Opens a plan from a plan type, by the type's name, the way the open-plan screen does. */
export async function openPlanOf(
  api: APIRequestContext,
  kidId: number,
  planTypeName: string,
  planName: string,
  goal?: { name: string; amountAgorot: number },
): Promise<ApiPlan> {
  const types = await get<{ id: number; name: string }[]>(api, '/api/v1/plan-types');
  const type = types.find((candidate) => candidate.name === planTypeName);
  if (!type) throw new Error(`no plan type named ${planTypeName}`);
  const body: Json = { kid_id: kidId, plan_type_id: type.id, name: planName };
  if (goal) {
    body.goal_name = goal.name;
    body.goal_amount_agorot = goal.amountAgorot;
  }
  return send<ApiPlan>(api, 'post', '/api/v1/plans', body, { 'Idempotency-Key': newKey() });
}

export async function depositVia(
  api: APIRequestContext,
  planId: number,
  amountAgorot: number,
  source: 'pocket_money' | 'external' = 'pocket_money',
): Promise<void> {
  await send(
    api,
    'post',
    `/api/v1/plans/${planId}/deposits`,
    { amount_agorot: amountAgorot, source, note: '' },
    { 'Idempotency-Key': newKey() },
  );
}

/**
 * Makes the project kid's matured plan collectable again. The money specs pay it out; the overview and the
 * form screens need it ready to collect, so the payout is reversed the way a parent would correct it.
 */
export async function makeMaturedPlanReady(
  api: APIRequestContext,
  kidId: number,
  lang: Lang,
): Promise<ApiPlan> {
  const plan = await planNamed(api, kidId, MATURED_PLAN_NAME[lang]);
  if (plan.status !== 'closed') return plan;
  const entries = await planEntries(api, plan.id);
  // The newest payout: after a rollover and a payout of the rest, the rollover's payout is an older one.
  const payout = entries
    .filter((entry) => entry.kind === 'payout' && !entry.reversed)
    .sort((newer, older) => older.id - newer.id)[0];
  if (!payout) throw new Error(`plan ${plan.id} is closed but has no payout to reverse`);
  await send(
    api,
    'post',
    `/api/v1/entries/${payout.id}/reversal`,
    { note: 'e2e: ready to collect again' },
    { 'Idempotency-Key': newKey() },
  );
  return planNamed(api, kidId, MATURED_PLAN_NAME[lang]);
}

/** Types an amount the way a person does: whole shekels or with agorot. */
export const shekels = (agorot: number): string => (agorot / 100).toFixed(2);

/** The page's text with direction marks removed. */
export async function mainText(page: Page): Promise<string> {
  // biome-ignore lint/performance/useDomNodeTextContent: the visible (rendered) text is what is asserted, hidden nodes must not count
  return normalize(await page.locator('main').innerText());
}

export const SETTLED_PASSWORD = 'settledkid123';

/** A kid account that has already chosen its own password, like a kid who has been using the bank. */
export async function createSettledKid(
  api: APIRequestContext,
  username: string,
  displayName: string,
  language: Lang,
): Promise<number> {
  const kidId = await createKid(api, username, displayName, language);
  const kid = await request.newContext({ baseURL: baseUrl() });
  try {
    const login = await kid.post('/api/v1/auth/login', { data: { username, password: TEMPORARY_PASSWORD } });
    expect(login.ok(), `first sign-in of ${username}`).toBe(true);
    await send(kid, 'post', '/api/v1/me/password', {
      current_password: TEMPORARY_PASSWORD,
      new_password: SETTLED_PASSWORD,
    });
  } finally {
    await kid.dispose();
  }
  return kidId;
}

/** The status the sign-in endpoint answers with for these credentials. */
export async function loginStatus(username: string, password: string): Promise<number> {
  const context = await request.newContext({ baseURL: baseUrl() });
  try {
    return (await context.post('/api/v1/auth/login', { data: { username, password } })).status();
  } finally {
    await context.dispose();
  }
}

/** A plan type made through the API, for tests that edit one. */
export async function createPlanTypeVia(api: APIRequestContext, name: string): Promise<number> {
  const created = await send<{ id: number }>(api, 'post', '/api/v1/plan-types', {
    name,
    description: 'Made by the e2e run',
    accepts_pocket_money: true,
    accepts_external: true,
    accepts_rollover: false,
    bonus_rate_bp: 0,
    bonus_months: 0,
    base_rate_bp: 350,
    term_months: 12,
    monthly_cap_agorot: null,
    total_cap_agorot: null,
    withdrawal_rule: 'locked',
    penalty_months: 0,
    tax_rate_bp: 0,
    is_goal: false,
  });
  return created.id;
}

/** A money flow's Details step is left the way a person leaves it: Continue, then Review is on the screen. */
export async function continueToReview(page: Page, lang: Lang): Promise<void> {
  const t = translator(moneyFormMessages, lang);
  await page.getByRole('button', { name: t('continue'), exact: true }).click();
  await expect(page.getByRole('button', { name: t('back_to_details'), exact: true })).toBeVisible();
}

/** After a confirm: the receipt is on the screen, and its own link is the way out. Nothing redirects. */
export async function leaveReceipt(page: Page, title: string, linkName: string): Promise<void> {
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
  await page.getByRole('link', { name: linkName, exact: true }).click();
}

/** The entries of the plan's statement, newest first, at every width. The month heading rows are left out. */
export function entryRows(page: Page, title: string): Locator {
  const section = page.getByRole('region', { name: title, exact: true });
  return section.locator('tbody tr').filter({ hasNot: page.locator('th') });
}

/** The statement's columns, by position. */
export const COLUMN = { in: 2, out: 3, balance: 4 } as const;

/** The amount stands in the money-in or the money-out column, which is what says which way it went. */
export async function expectEntryAmount(row: Locator, agorot: number, lang: Lang): Promise<void> {
  const cell = row.locator('td').nth(agorot < 0 ? COLUMN.out : COLUMN.in);
  await expectNormalizedText(cell, money(agorot, lang));
}

/** One kid's row in the overview's list of kids (the rows of the kid's plans are nested inside it). */
export const kidRow = (page: Page, kidId: number, lang: Lang): Locator =>
  page
    .getByRole('list', { name: translator(overviewMessages, lang)('kids_caption'), exact: true })
    .getByRole('listitem')
    .filter({ has: page.locator(`a[href="/parent/kids/${kidId}"]`) });
