import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type APIRequestContext, request } from '@playwright/test';

// Throw-away values for a database that lives in memory for one run. They are not secrets.
export const SEED_PASSWORD_PARENT = 'Parent-pass-123!';
export const SEED_PASSWORD_KID = 'kidpass123';
export const TEMPORARY_PASSWORD_KID = 'tempkid123';
const TEMPORARY_PASSWORD_PARENT = 'Temp-parent-123!';
const TEMPORARY_PASSWORD_PROJECT_KID = 'tempstart123';
const BOOTSTRAP_PARENT = 'admin-e2e';

export type Lang = 'he' | 'en';
export type ProjectName = 'phone-he' | 'phone-en' | 'desktop-he' | 'desktop-en';
export type Account = { username: string; password: string; lang: Lang };

/** The accounts one Playwright project uses. */
export type ProjectAccounts = {
  kid: Account;
  /** A kid whose temporary password was never replaced. */
  fresh: Account;
  parent: Account;
  /** Another project's kid, for the "someone else's plan" test. */
  otherKid: Account;
};

const PROJECTS: ProjectName[] = ['phone-he', 'phone-en', 'desktop-he', 'desktop-en'];

export function accountsFor(project: ProjectName): ProjectAccounts {
  const lang: Lang = project.endsWith('-he') ? 'he' : 'en';
  const other = PROJECTS.find((name) => name !== project && name.endsWith(`-${lang}`)) ?? project;
  return {
    kid: { username: `kid-${project}`, password: SEED_PASSWORD_KID, lang },
    fresh: { username: `fresh-${project}`, password: TEMPORARY_PASSWORD_KID, lang },
    parent: { username: `parent-${lang}`, password: SEED_PASSWORD_PARENT, lang },
    otherKid: { username: `kid-${other}`, password: SEED_PASSWORD_KID, lang },
  };
}

export const e2eProject = () => process.env.E2E_PROJECT ?? 'bank-e2e';
export const e2ePort = () => process.env.E2E_PORT ?? '58080';
export const baseUrl = () => `http://127.0.0.1:${e2ePort()}`;

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '../../..');

/** The throw-away database password is written once, in the Makefile, and passed down in the environment. */
function dbPassword(): string {
  const value = process.env.POSTGRES_PASSWORD;
  if (!value) throw new Error('POSTGRES_PASSWORD is not set; run through `make e2e` (it exports it)');
  return value;
}

function compose(args: string[], input?: string): string {
  return execFileSync(
    'docker',
    ['compose', '-p', e2eProject(), '-f', 'compose.yaml', '-f', 'compose.e2e.yaml', ...args],
    {
      cwd: repoRoot,
      env: { ...process.env, POSTGRES_PASSWORD: dbPassword(), E2E_PORT: e2ePort() },
      encoding: 'utf8',
      ...(input === undefined ? {} : { input }),
      stdio: ['pipe', 'pipe', 'pipe'],
    },
  );
}

/** A signed-in API client, for reading the figures the pages must show (and for seeding). */
export async function apiAs(username: string, password: string): Promise<APIRequestContext> {
  const context = await request.newContext({ baseURL: baseUrl() });
  const response = await context.post('/api/v1/auth/login', { data: { username, password } });
  if (!response.ok()) {
    throw new Error(`sign-in as ${username} failed: ${response.status()} ${await response.text()}`);
  }
  return context;
}

async function send<T>(context: APIRequestContext, method: 'post' | 'patch', url: string, data: unknown) {
  const response = await context[method](url, { data });
  if (!response.ok()) {
    throw new Error(`${method.toUpperCase()} ${url}: ${response.status()} ${await response.text()}`);
  }
  return (response.status() === 204 ? undefined : await response.json()) as T;
}

async function createAccount(
  admin: APIRequestContext,
  role: 'parent' | 'kid',
  username: string,
  displayName: string,
  lang: Lang,
  temporaryPassword: string,
): Promise<void> {
  const user = await send<{ id: number }>(admin, 'post', '/api/v1/users', {
    role,
    username,
    display_name: displayName,
    password: temporaryPassword,
  });
  await send(admin, 'patch', `/api/v1/users/${user.id}`, { language: lang });
}

/** Signs in with the temporary password and replaces it, so the account is a normal one. */
async function settlePassword(username: string, temporary: string, final: string) {
  const context = await apiAs(username, temporary);
  await send(context, 'post', '/api/v1/me/password', { current_password: temporary, new_password: final });
  await context.dispose();
}

const POCKET_TERMS = {
  accepts_pocket_money: true,
  accepts_external: false,
  accepts_rollover: true,
  bonus_rate_bp: 7959,
  bonus_months: 12,
  base_rate_bp: 400,
  term_months: 12,
  monthly_cap_agorot: 10000,
  total_cap_agorot: null,
  withdrawal_rule: 'penalty',
  penalty_months: 3,
  tax_rate_bp: 2500,
  is_goal: true,
};

const GIFT_TERMS = {
  accepts_pocket_money: false,
  accepts_external: true,
  accepts_rollover: true,
  bonus_rate_bp: 400,
  bonus_months: 0,
  base_rate_bp: 400,
  term_months: 24,
  monthly_cap_agorot: null,
  total_cap_agorot: null,
  withdrawal_rule: 'locked',
  penalty_months: 0,
  tax_rate_bp: 0,
  is_goal: false,
};

const KID_NAMES: Record<Lang, string[]> = {
  he: ['נועה', 'איתי', 'מאיה', 'דניאל'],
  en: ['Noa', 'Itai', 'Maya', 'Daniel'],
};

/** Everything a run needs, created once: parents, kids, plan types, past history, settled interest. */
export async function seed(): Promise<void> {
  await waitForHealthy();

  compose(
    ['exec', '-T', 'api', 'bank', 'create-parent', '--username', BOOTSTRAP_PARENT, '--display-name', 'Admin'],
    `${SEED_PASSWORD_PARENT}\n`,
  );
  const admin = await apiAs(BOOTSTRAP_PARENT, SEED_PASSWORD_PARENT);

  for (const lang of ['he', 'en'] as const) {
    const username = `parent-${lang}`;
    const displayName = lang === 'he' ? 'הורה לבדיקה' : 'Test Parent';
    await createAccount(admin, 'parent', username, displayName, lang, TEMPORARY_PASSWORD_PARENT);
    await settlePassword(username, TEMPORARY_PASSWORD_PARENT, SEED_PASSWORD_PARENT);
  }

  for (const [index, project] of PROJECTS.entries()) {
    const { kid, fresh } = accountsFor(project);
    const name = KID_NAMES[kid.lang][index % 2] ?? kid.username;
    await createAccount(admin, 'kid', kid.username, name, kid.lang, TEMPORARY_PASSWORD_PROJECT_KID);
    await settlePassword(kid.username, TEMPORARY_PASSWORD_PROJECT_KID, kid.password);
    const freshName = KID_NAMES[kid.lang][(index % 2) + 2] ?? fresh.username;
    await createAccount(admin, 'kid', fresh.username, freshName, fresh.lang, fresh.password);
  }

  await send(admin, 'post', '/api/v1/plan-types', {
    name: 'Pocket',
    description: 'Pocket money savings with a bonus rate in the first year',
    ...POCKET_TERMS,
  });
  await send(admin, 'post', '/api/v1/plan-types', {
    name: 'Gift',
    description: 'A long, locked plan for gifts',
    ...GIFT_TERMS,
  });

  compose(
    ['exec', '-T', 'db', 'psql', '-U', 'bank', '-d', 'bank', '-v', 'ON_ERROR_STOP=1', '--quiet'],
    readFileSync(resolve(here, 'history.sql'), 'utf8'),
  );
  // Reward history goes in before the restart too, so the start-up job closes every month with the rules in force.
  compose(
    ['exec', '-T', 'db', 'psql', '-U', 'bank', '-d', 'bank', '-v', 'ON_ERROR_STOP=1', '--quiet'],
    readFileSync(resolve(here, 'rewards.sql'), 'utf8'),
  );

  // The interest job runs when the api starts: restart it so it credits every missed month.
  compose(['restart', 'api']);
  await waitForHealthy();
  await assertInterestWasCredited(admin);
  await assertRewardsWereSettled(admin);
  await admin.dispose();
}

async function waitForHealthy(): Promise<void> {
  const context = await request.newContext({ baseURL: baseUrl() });
  const deadline = Date.now() + 90_000;
  try {
    while (Date.now() < deadline) {
      const response = await context.get('/api/v1/health').catch(() => null);
      if (response?.ok()) return;
      await new Promise((resolveWait) => setTimeout(resolveWait, 500));
    }
  } finally {
    await context.dispose();
  }
  throw new Error(`the stack did not answer a health check on ${baseUrl()} within 90 s`);
}

type PlanRow = { id: number; name: string; status: string; goal_amount_agorot: number | null };

async function readOk<T>(api: APIRequestContext, url: string): Promise<T> {
  const response = await api.get(url);
  if (!response.ok()) throw new Error(`seed check: GET ${url} answered ${response.status()}`);
  return (await response.json()) as T;
}

/**
 * The restart must have credited interest and matured the old plan; otherwise every test would be wrong.
 * Health only means the database answers, and the interest job starts alongside the server, so the check
 * polls for up to 30 s before it gives up with the reason.
 */
async function assertInterestWasCredited(parent: APIRequestContext): Promise<void> {
  const deadline = Date.now() + 30_000;
  let problem = '';
  do {
    problem = await interestProblem(parent);
    if (!problem) return;
    await new Promise((resolveWait) => setTimeout(resolveWait, 500));
  } while (Date.now() < deadline);
  throw new Error(problem);
}

/** An empty string when the history is settled, otherwise what is still wrong. */
async function interestProblem(parent: APIRequestContext): Promise<string> {
  const plans = await readOk<PlanRow[]>(parent, '/api/v1/plans');
  const old = plans.filter(
    (plan) => plan.name === 'החיסכון מהשנה שעברה' || plan.name === "Last year's savings",
  );
  const goals = plans.filter((plan) => plan.goal_amount_agorot === 90000);
  if (old.length !== 4 || goals.length !== 4) {
    return `seed check: expected 4 old plans and 4 goal plans, found ${old.length} and ${goals.length}`;
  }
  const notMatured = old.filter((plan) => plan.status !== 'matured');
  if (notMatured.length > 0) {
    return `seed check: the interest job did not mature the 14-month plan(s) ${notMatured.map((plan) => plan.id).join(', ')}`;
  }
  const reachable = plans.filter((plan) => plan.goal_amount_agorot === 30000);
  if (reachable.length !== 4) return `seed check: expected 4 reachable goal plans, found ${reachable.length}`;
  for (const plan of [...goals, ...reachable]) {
    const entries = await readOk<{ kind: string }[]>(parent, `/api/v1/plans/${plan.id}/entries`);
    if (!entries.some((entry) => entry.kind === 'interest')) {
      return `seed check: the interest job wrote no interest on the 5-month goal plan ${plan.id}`;
    }
  }
  return '';
}

type UserRow = { id: number; username: string; role: string };
type AwardRow = { kid_id: number; source_kind: string; status: string; waiting_reason: string | null };

/**
 * The start-up job must also have closed the past months with the seeded streak rules: every project kid then
 * has a streak award waiting on the monthly limit (the default limit is 0) and at least one monthly recap.
 */
async function assertRewardsWereSettled(parent: APIRequestContext): Promise<void> {
  const deadline = Date.now() + 30_000;
  let problem = '';
  do {
    problem = await rewardsProblem(parent);
    if (!problem) return;
    await new Promise((resolveWait) => setTimeout(resolveWait, 500));
  } while (Date.now() < deadline);
  throw new Error(problem);
}

async function rewardsProblem(parent: APIRequestContext): Promise<string> {
  const users = await readOk<UserRow[]>(parent, '/api/v1/users');
  for (const project of PROJECTS) {
    const { kid } = accountsFor(project);
    const user = users.find((candidate) => candidate.username === kid.username);
    if (!user) return `seed check: there is no kid ${kid.username}`;
    const awards = await readOk<AwardRow[]>(
      parent,
      `/api/v1/rewards/awards?kid_id=${user.id}&status=waiting`,
    );
    const waiting = awards.filter(
      (award) => award.source_kind === 'streak' && award.waiting_reason === 'monthly_limit',
    );
    if (waiting.length === 0) {
      return `seed check: ${kid.username} has no streak award waiting on the monthly limit; the start-up job did not settle the seeded streak rule`;
    }
    const recaps = await readOk<unknown[]>(parent, `/api/v1/kids/${user.id}/recaps`);
    if (recaps.length === 0) return `seed check: ${kid.username} has no monthly recap`;
    // Five months of 3500 on a 3-month rule: one completion and a run of 2 (the start-up job closed those months).
    const rewards = await readOk<{ streaks: { name: string; run: number; completions: number }[] }>(
      parent,
      `/api/v1/kids/${user.id}/rewards`,
    );
    const streak = rewards.streaks.find((candidate) => candidate.name.endsWith(kid.username));
    if (streak?.run !== 2 || streak.completions !== 1) {
      return `seed check: ${kid.username}'s seeded streak should have run 2 and 1 completion, found ${streak ? `${streak.run} and ${streak.completions}` : 'no streak'}`;
    }
  }
  return '';
}

/**
 * Makes every monthly recap of a kid unseen again, so the "first visit after a month closed" test can run on a kid
 * whose recaps an earlier run (the WebKit smoke run shares the phone-he kid) already dismissed. This is the one
 * UPDATE the specs make; nothing in the api can bring a recap back.
 */
export function makeRecapsUnseen(kidId: number): void {
  compose(
    ['exec', '-T', 'db', 'psql', '-U', 'bank', '-d', 'bank', '-v', 'ON_ERROR_STOP=1', '--quiet'],
    `UPDATE monthly_recaps SET seen_at = NULL WHERE kid_id = ${Math.trunc(kidId)};\n`,
  );
}
