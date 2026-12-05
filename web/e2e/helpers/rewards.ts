import { type APIRequestContext, expect, type Locator, type Page } from '@playwright/test';
import type { Lang } from '../seed/seed';

/** The few reward fields the specs read from the API; everything shown is compared with these, never typed in. */
export type ApiStreak = {
  rule_id: number;
  name: string;
  amount_agorot: number;
  months: number;
  bonus_agorot: number;
  run: number;
  completions: number;
  month_so_far_agorot: number;
  needed_agorot: number;
};
export type ApiKidAward = {
  id: number;
  title: string;
  source_kind: string;
  bonus_agorot: number;
  bonus_status: 'paid' | 'waiting' | 'declined' | 'none';
  bonus_reversed: boolean;
};
export type ApiKidRewards = {
  features: Record<string, boolean>;
  streaks: ApiStreak[];
  challenges: { open: { name: string; days_left: number }[]; finished: { name: string; outcome: string }[] };
  achievements: { id: number; name: string; earned: boolean; icon: string }[];
  awards: ApiKidAward[];
};
export type ApiAward = {
  id: number;
  kid_id: number;
  source_kind: string;
  title: string;
  bonus_agorot: number;
  status: string;
  waiting_reason: string | null;
  target_plan_id: number | null;
  ledger_entry_id: number | null;
};
export type ApiRecap = { month: string; seen: boolean };
export type ApiUser = {
  id: number;
  username: string;
  role: string;
  display_name: string;
  min_saving_agorot: number;
};

async function getJson<T>(api: APIRequestContext, url: string): Promise<T> {
  const response = await api.get(url);
  expect(response.ok(), `GET ${url} answered ${response.status()}`).toBe(true);
  return (await response.json()) as T;
}

async function sendJson<T>(
  api: APIRequestContext,
  method: 'post' | 'put' | 'patch',
  url: string,
  data: unknown,
  headers?: Record<string, string>,
): Promise<T> {
  const response = await api[method](url, { data, ...(headers ? { headers } : {}) });
  expect(response.ok(), `${method.toUpperCase()} ${url} answered ${response.status()}`).toBe(true);
  return (response.status() === 204 ? undefined : await response.json()) as T;
}

let counter = 0;
const key = () => `e2e-rewards-${process.pid}-${Date.now()}-${counter++}`;

export const kidRewards = (api: APIRequestContext, kidId: number) =>
  getJson<ApiKidRewards>(api, `/api/v1/kids/${kidId}/rewards`);
export const recapsOf = (api: APIRequestContext, kidId: number) =>
  getJson<ApiRecap[]>(api, `/api/v1/kids/${kidId}/recaps`);
export const awardsOf = (api: APIRequestContext, kidId: number) =>
  getJson<ApiAward[]>(api, `/api/v1/rewards/awards?kid_id=${kidId}`);
export const usersOf = (api: APIRequestContext) => getJson<ApiUser[]>(api, '/api/v1/users');

/** The name of the project kid's seeded streak rule, in the kid's language (the seed makes one per kid). */
export const streakRuleName = (username: string, lang: Lang): string =>
  `${lang === 'he' ? 'רצף חודשי' : 'Monthly streak'} ${username}`;

/** The project kid's seeded streak award, waiting on the monthly limit until a parent decides. */
export async function seededStreakAward(
  api: APIRequestContext,
  kidId: number,
  username: string,
  lang: Lang,
): Promise<ApiAward> {
  const awards = await awardsOf(api, kidId);
  const award = awards.find((candidate) => candidate.title === streakRuleName(username, lang));
  if (!award) throw new Error(`${username} has no award for the seeded streak rule`);
  return award;
}

/** Today as the bank counts it (Jerusalem), read from a plan summary, plus a number of days. */
export function addDays(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

export async function createChallengeVia(
  api: APIRequestContext,
  body: {
    name: string;
    kidId: number;
    startsOn: string;
    endsOn: string;
    bonusAgorot: number;
    bonusPlanId?: number;
  },
): Promise<{ id: number }> {
  return sendJson(api, 'post', '/api/v1/rewards/challenges', {
    name: body.name,
    description: 'Made by the e2e run',
    applies_to_all: false,
    kid_ids: [body.kidId],
    starts_on: body.startsOn,
    ends_on: body.endsOn,
    kind: 'parent_decides',
    amount_agorot: null,
    source: null,
    condition_plan_id: null,
    bonus_agorot: body.bonusAgorot,
    bonus_plan_id: body.bonusPlanId ?? null,
    active: true,
  });
}

export const completeChallengeVia = (api: APIRequestContext, challengeId: number, kidId: number) =>
  sendJson<ApiAward>(api, 'post', `/api/v1/rewards/challenges/${challengeId}/completions`, { kid_id: kidId });

export const deleteVia = async (api: APIRequestContext, url: string): Promise<void> => {
  // The api insists on a JSON content type even for a delete with no body.
  const response = await api.delete(url, { headers: { 'Content-Type': 'application/json' } });
  expect([204, 404], `DELETE ${url} answered ${response.status()}`).toContain(response.status());
};

export function createAchievementVia(
  api: APIRequestContext,
  body: { name: string; icon: string; hidden: boolean },
): Promise<{ id: number }> {
  return sendJson(api, 'post', '/api/v1/rewards/achievements', {
    name: body.name,
    description: 'Made by the e2e run',
    icon: body.icon,
    kind: 'parent_awarded',
    threshold_agorot: null,
    multiple_percent: null,
    target_count: null,
    streak_rule_id: null,
    bonus_agorot: 0,
    hidden: body.hidden,
    active: true,
  });
}

export const grantAchievementVia = (api: APIRequestContext, achievementId: number, kidId: number) =>
  sendJson<ApiAward>(
    api,
    'post',
    `/api/v1/rewards/achievements/${achievementId}/grants`,
    { kid_id: kidId },
    { 'Idempotency-Key': key() },
  );

export type ApiKidSettings = Record<string, boolean | number> & {
  kid_id: number;
  monthly_bonus_limit_agorot: number;
};
export const rewardSettings = (api: APIRequestContext) =>
  getJson<{ bank: Record<string, unknown>; kids: ApiKidSettings[] }>(api, '/api/v1/rewards/settings');

/** What a kid's saved settings were (or the bank defaults, when the kid has no row), without the kid id. */
export async function kidSettingsBody(
  api: APIRequestContext,
  kidId: number,
): Promise<Record<string, boolean | number>> {
  const { bank, kids } = await rewardSettings(api);
  const row = kids.find((kid) => kid.kid_id === kidId);
  if (row) {
    const { kid_id: _ignored, ...rest } = row;
    return rest;
  }
  const {
    default_monthly_bonus_limit_agorot,
    forecast_window_months: _w,
    forecast_extra_agorot: _e,
    ...flags
  } = bank as Record<string, boolean | number>;
  return { ...flags, monthly_bonus_limit_agorot: default_monthly_bonus_limit_agorot ?? 0 };
}

export const saveBankSettingsVia = (api: APIRequestContext, body: Record<string, unknown>) =>
  sendJson(api, 'put', '/api/v1/rewards/settings', body);

export const saveKidSettingsVia = (
  api: APIRequestContext,
  kidId: number,
  body: Record<string, boolean | number>,
) => sendJson(api, 'put', `/api/v1/rewards/settings/kids/${kidId}`, body);

/**
 * Seeded kids can share a display name inside one language, so a name alone cannot pick a kid on a screen.
 * This is the position of the kid among the kids with the same name, in the order the API lists them (the
 * order the screens use), for `.nth()`.
 */
export async function positionAmongSameName(api: APIRequestContext, kidId: number): Promise<number> {
  const kids = (await usersOf(api)).filter((user) => user.role === 'kid');
  const me = kids.find((kid) => kid.id === kidId);
  if (!me) throw new Error(`kid ${kidId} is not in the user list`);
  return kids.filter((kid) => kid.display_name === me.display_name).findIndex((kid) => kid.id === kidId);
}

/** A row of a list that is a table on a desktop and a list of cards on a phone. */
export function rowWith(scope: Locator, phone: boolean, text: string | RegExp): Locator {
  return scope.getByRole(phone ? 'listitem' : 'row').filter({ hasText: text });
}

/** Presses a control the way the device does: a tap on a phone, focus and Enter on a desktop. */
export async function press(button: Locator, phone: boolean, page: Page): Promise<void> {
  await expect(button).toBeEnabled();
  if (phone) {
    await button.tap();
  } else {
    await button.focus();
    await page.keyboard.press('Enter');
  }
}

/**
 * An exact-name pattern that tolerates the direction marks the app puts around typed names inside a sentence
 * (an accessible name keeps them, and the plain text a message catalog gives does not have them).
 */
export function ignoringIsolates(text: string): RegExp {
  const marks = '[\\u2066-\\u2069\\u200e\\u200f]*';
  const escaped = [...text].map((character) => character.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return new RegExp(`^${marks}${escaped.join(marks)}${marks}$`);
}
