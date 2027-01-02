import type { Locator, Page } from '@playwright/test';
import { parentKidMessages } from '@/features/parent-kid/messages';
import { liabilityMessages } from '@/features/parent-liability/messages';
import { overviewMessages } from '@/features/parent-overview/messages';
import { peopleMessages } from '@/features/parent-people/messages';
import { expectNormalizedText, expectPageBasics, kidIdOf, signInQuietly } from '../helpers/app';
import { money, normalize, shortDate } from '../helpers/checks';
import { expect, test } from '../helpers/fixtures';
import {
  createKid,
  depositVia,
  kidRow,
  makeMaturedPlanReady,
  openPlanOf,
  shekels,
  translator,
} from '../helpers/parent';
import type { Lang } from '../seed/seed';

test.beforeEach(async ({ page, accounts }) => {
  await signInQuietly(page, accounts.parent.username, accounts.parent.password);
});

/**
 * One kid's month line in the overview's kid list. The row also holds the kid's plans and their balances, so
 * the figures are looked for in the line that states the month and not in the whole row.
 */
const kidMonth = (page: Page, kidId: number, lang: Lang): Locator =>
  kidRow(page, kidId, lang)
    .locator('p')
    .filter({ hasText: translator(overviewMessages, lang)('col_month') });

test('the overview flags a kid below the minimum, and stops flagging after a pocket-money deposit', async ({
  page,
  accounts,
  parentApi,
  phone,
}) => {
  const lang = accounts.parent.lang;
  const t = translator(overviewMessages, lang);
  const project = test.info().project.name;
  const kidId = await createKid(parentApi, `minimum-${project}`, `Minimum ${project}`, lang);
  const plan = await openPlanOf(parentApi, kidId, 'Pocket', `Minimum plan ${project}`, {
    name: 'A goal',
    amountAgorot: 50000,
  });
  const minimum = 2000;

  await page.goto('/parent');
  const row = kidMonth(page, kidId, lang);
  await expect(row).toContainText(t('status_below'));
  await expectNormalizedText(row, money(0, lang));
  await expectNormalizedText(row, money(minimum, lang));
  await expectPageBasics(page, lang, phone);

  await depositVia(parentApi, plan.id, minimum, 'pocket_money');
  await page.goto('/parent');
  await expect(kidMonth(page, kidId, lang)).toContainText(t('status_met'));
  await expect(kidMonth(page, kidId, lang)).not.toContainText(t('status_below'));
  await expectNormalizedText(kidMonth(page, kidId, lang), money(minimum, lang));
  await expectPageBasics(page, lang, phone);
});

test('the overview lists the matured plan as ready to collect and links to it', async ({
  page,
  accounts,
  parentApi,
  phone,
}) => {
  const lang = accounts.parent.lang;
  const t = translator(overviewMessages, lang);
  const kidId = await kidIdOf(parentApi, accounts.kid.username);
  // The money specs pay this plan out; a parent corrects that the usual way, with a reversal.
  const matured = await makeMaturedPlanReady(parentApi, kidId, lang);
  expect(matured.status).toBe('matured');
  const home = (await (await parentApi.get(`/api/v1/kids/${kidId}/home`)).json()) as {
    plans: { plan_id: number; balance: number }[];
  };
  const balance = home.plans.find((plan) => plan.plan_id === matured.id)?.balance ?? -1;
  expect(balance).toBeGreaterThan(0);

  await page.goto('/parent');
  const ready = page.getByRole('region', { name: t('ready_heading'), exact: true });
  const link = ready.locator(`a[href="/parent/plans/${matured.id}"]`);
  await expect(link).toBeVisible();
  const entry = ready
    .getByRole('listitem')
    .filter({ has: page.locator(`a[href="/parent/plans/${matured.id}"]`) })
    .first();
  await expectNormalizedText(entry, money(balance, lang));
  await expectNormalizedText(entry, shortDate(matured.matures_on, lang));
  await expectPageBasics(page, lang, phone);

  await link.click();
  await expect(page).toHaveURL(new RegExp(`/parent/plans/${matured.id}$`));
  await expect(page.locator('h1')).toHaveText(matured.name);
});

const amountsIn = (text: string): number[] =>
  [...normalize(text).matchAll(/\d[\d,]*\.\d{2}/g)].map((match) =>
    Math.round(Number.parseFloat(match[0].replace(/,/g, '')) * 100),
  );

test("liability shows today's and the projected totals, and the totals equal the sum of the plan rows", async ({
  page,
  accounts,
  parentApi,
  phone,
}) => {
  const lang = accounts.parent.lang;
  const t = translator(liabilityMessages, lang);
  const liability = (await (await parentApi.get('/api/v1/liability')).json()) as {
    plans: { owed_now: number; owed_now_after_tax: number }[];
    totals: Record<string, number>;
  };
  const { totals } = liability;
  expect(liability.plans.length).toBeGreaterThan(3);

  await page.goto('/parent/liability');
  const main = page.locator('main');
  // Every total the screen promises is on it, before and after tax.
  for (const key of [
    'owed_now',
    'owed_now_after_tax',
    'at_maturity_no_deposits',
    'at_maturity_no_deposits_after_tax',
    'at_maturity_with_deposits',
    'at_maturity_with_deposits_after_tax',
  ]) {
    await expectNormalizedText(main, money(totals[key] ?? -1, lang));
  }
  for (const heading of ['owed_today', 'at_end_no_deposits', 'at_end_with_deposits'] as const) {
    await expect(page.getByRole('heading', { name: t(heading), level: 2 })).toBeVisible();
  }

  // The displayed "today" cell of every plan row: before tax, then after tax.
  const cells: Locator = phone
    ? page
        .getByRole('list', { name: t('by_plan'), exact: true })
        .getByRole('listitem')
        .locator(`dt:text-is("${t('owed_today_col')}") + dd`)
    : page.getByRole('table', { name: t('by_plan'), exact: true }).locator('tbody tr td:nth-child(3)');
  await expect(cells).toHaveCount(liability.plans.length);
  const texts = await cells.allInnerTexts();
  const shown = texts.map(amountsIn);
  for (const pair of shown) expect(pair, 'a before-tax and an after-tax figure').toHaveLength(2);
  const sumBefore = shown.reduce((sum, [before]) => sum + (before ?? 0), 0);
  const sumAfter = shown.reduce((sum, [, after]) => sum + (after ?? 0), 0);
  expect(sumBefore, 'the plan rows add up to the owed-today total').toBe(totals.owed_now);
  expect(sumAfter, 'the plan rows add up to the owed-today total after tax').toBe(totals.owed_now_after_tax);
  await expectPageBasics(page, lang, phone);
});

test('the kid screen saves pocket money and minimum saving', async ({ page, accounts, parentApi, phone }) => {
  const lang = accounts.parent.lang;
  const t = translator(parentKidMessages, lang);
  const kidId = await kidIdOf(parentApi, accounts.kid.username);
  const read = async () =>
    (
      (await (await parentApi.get('/api/v1/users')).json()) as {
        id: number;
        pocket_money_agorot: number;
        min_saving_agorot: number;
      }[]
    ).find((user) => user.id === kidId);
  const original = await read();
  if (!original) throw new Error('the project kid is missing');

  try {
    await page.goto(`/parent/kids/${kidId}`);
    const pocket = page.getByRole('textbox', { name: t('field_pocket_money'), exact: true });
    const minimum = page.getByRole('textbox', { name: t('field_min_saving'), exact: true });
    await pocket.fill('150');
    await minimum.fill('35');
    await expectPageBasics(page, lang, phone);
    await page.getByRole('button', { name: t('save'), exact: true }).click();
    await expect.poll(async () => (await read())?.pocket_money_agorot).toBe(15000);
    expect((await read())?.min_saving_agorot).toBe(3500);

    await page.reload();
    await expect(pocket).toHaveValue(shekels(15000));
    await expect(minimum).toHaveValue(shekels(3500));
  } finally {
    const restored = await parentApi.patch(`/api/v1/users/${kidId}`, {
      data: {
        pocket_money_agorot: original.pocket_money_agorot,
        min_saving_agorot: original.min_saving_agorot,
      },
    });
    expect(restored.ok(), 'the kid settings are put back').toBe(true);
  }
});

test('a parent cannot deactivate themselves and is told why', async ({
  page,
  accounts,
  parentApi,
  phone,
}) => {
  const lang = accounts.parent.lang;
  const t = translator(peopleMessages, lang);
  const users = (await (await parentApi.get('/api/v1/users')).json()) as { id: number; username: string }[];
  const self = users.find((user) => user.username === accounts.parent.username);
  if (!self) throw new Error('the project parent is missing');

  await page.goto('/parent/people');
  const row = page
    .getByRole('region', { name: t('parents'), exact: true })
    .locator('tr, li')
    .filter({ hasText: accounts.parent.username })
    .first();
  const deactivate = row.getByRole('button', { name: t('deactivate'), exact: true });
  await expect(deactivate).toBeDisabled();
  await expect(row).toContainText(t('self_deactivate'));
  await expect(deactivate).toHaveAccessibleDescription(t('self_deactivate'));
  await expectPageBasics(page, lang, phone);

  // The server says no too, so typing the request by hand does not lock the parent out.
  const refused = await parentApi.patch(`/api/v1/users/${self.id}`, { data: { active: false } });
  expect(refused.status(), 'the API refuses to deactivate the signed-in parent').toBe(409);
  expect(((await refused.json()) as { error: { code: string } }).error.code).toBe('cannot_deactivate_self');
  expect((await parentApi.get('/api/v1/auth/me')).ok(), 'the parent can still use the bank').toBe(true);
});
