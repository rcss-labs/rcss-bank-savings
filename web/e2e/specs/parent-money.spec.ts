import type { APIRequestContext, Locator, Page } from '@playwright/test';
import { moneyFormMessages } from '@/features/money-forms/messages';
import { parentPlanMessages } from '@/features/parent-plan/messages';
import { entries } from '@/lib/i18n/entries';
import { errors } from '@/lib/i18n/errors';
import { expectNormalizedText, expectPageBasics, kidIdOf, signInQuietly } from '../helpers/app';
import { allowFailedRequest, money, normalize, shortDate } from '../helpers/checks';
import { expect, test } from '../helpers/fixtures';
import {
  type ApiEntry,
  type ApiPlan,
  COLUMN,
  continueToReview,
  entryRows,
  expectEntryAmount,
  GOAL_PLAN_NAME,
  LONG_PLAN_NAME,
  leaveReceipt,
  MATURED_PLAN_NAME,
  planEntries,
  planNamed,
  planSummary,
  shekels,
  translator,
} from '../helpers/parent';

// The tests in this file are one story about the project kid's plans, so they run in order.
test.describe.configure({ mode: 'serial' });

type Facts = { kidId: number; goal: ApiPlan; matured: ApiPlan; gift: ApiPlan };

/** The project kid's three seeded plans, found as the parent. */
async function plansOfProjectKid(
  api: APIRequestContext,
  username: string,
  lang: 'he' | 'en',
): Promise<Facts> {
  const kidId = await kidIdOf(api, username);
  return {
    kidId,
    goal: await planNamed(api, kidId, GOAL_PLAN_NAME[lang]),
    matured: await planNamed(api, kidId, MATURED_PLAN_NAME[lang]),
    gift: await planNamed(api, kidId, LONG_PLAN_NAME),
  };
}

test.beforeEach(async ({ page, accounts }) => {
  await signInQuietly(page, accounts.parent.username, accounts.parent.password);
});

const escapeForPattern = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The review slip of a money form, named by its heading. */
const previewOf = (page: Page, title: string): Locator =>
  page.getByRole('region', { name: title, exact: true });

/** A preview line: the label, then (possibly after a hint) the figure. */
async function expectPreviewLine(panel: Locator, label: string, figure: string): Promise<void> {
  const pattern = new RegExp(`${escapeForPattern(label)}.{0,120}?${escapeForPattern(figure)}`);
  await expect
    // biome-ignore lint/performance/useDomNodeTextContent: the visible (rendered) text is what is asserted, hidden nodes must not count
    .poll(async () => normalize(await panel.innerText()), { message: `the preview shows ${label} ${figure}` })
    .toMatch(pattern);
}

/** What the API says the money form's dry run returns, to compare with what the screen previews. */
async function dryRun(api: APIRequestContext, url: string, body: unknown) {
  const response = await api.post(`${url}?dry_run=true`, { data: body });
  expect(response.ok(), `dry run ${url} answered ${response.status()}`).toBe(true);
  return (await response.json()) as {
    penalty_agorot: number;
    tax_agorot: number;
    cash_agorot: number;
    balance_after_agorot: number;
    profit_part_agorot: number;
  };
}

const planPage = (planId: number) => `/parent/plans/${planId}`;

test("@smoke records a deposit: the preview shows the new balance and cap left, and the entry appears on the plan and on the kid's home", async ({
  page,
  accounts,
  parentApi,
  phone,
}) => {
  const lang = accounts.parent.lang;
  const t = translator(moneyFormMessages, lang);
  const plan = translator(parentPlanMessages, lang);
  const kindName = translator(entries, lang);
  const { goal } = await plansOfProjectKid(parentApi, accounts.kid.username, lang);
  const before = await planSummary(parentApi, goal.id);
  const amount = 1000;
  expect(before.monthly_cap_remaining_agorot, 'the goal plan has a monthly cap').not.toBeNull();
  const capBefore = before.monthly_cap_remaining_agorot ?? 0;
  const entriesBefore = (await planEntries(parentApi, goal.id)).length;

  await page.goto(planPage(goal.id));
  await page.getByRole('link', { name: plan('action_deposit'), exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${planPage(goal.id)}/deposit$`));
  await page.getByRole('textbox', { name: t('deposit_amount'), exact: true }).fill(shekels(amount));

  await expectPageBasics(page, lang, phone);
  await continueToReview(page, lang);
  const preview = previewOf(page, t('preview_title'));
  await expectPreviewLine(preview, t('deposit_new_balance'), money(before.balance_agorot + amount, lang));
  await expectPreviewLine(preview, t('deposit_monthly_cap_left'), money(capBefore - amount, lang));
  await expectPageBasics(page, lang, phone);
  expect(await planEntries(parentApi, goal.id), 'reviewing records nothing').toHaveLength(entriesBefore);

  // Operated the way the device is: a tap on a phone, the keyboard on a desktop.
  const confirm = page.getByRole('button', { name: t('deposit_confirm'), exact: true });
  await expect(confirm).toBeEnabled();
  if (phone) {
    await confirm.tap();
  } else {
    await confirm.focus();
    await page.keyboard.press('Enter');
  }
  await expect(page.getByRole('heading', { name: t('deposit_recorded'), exact: true })).toBeVisible();
  await expectPageBasics(page, lang, phone);
  await leaveReceipt(page, t('deposit_recorded'), t('back_to_plan'));
  await expect(page).toHaveURL(new RegExp(`${planPage(goal.id)}$`));

  // The balance that was previewed is the balance the plan now has.
  const after = await planSummary(parentApi, goal.id);
  expect(after.balance_agorot).toBe(before.balance_agorot + amount);
  await expectNormalizedText(page.locator('main'), money(after.balance_agorot, lang));
  const rows = entryRows(page, plan('entries_title'));
  await expect(rows).toHaveCount(entriesBefore + 1);
  await expect(rows.first()).toContainText(kindName('kind_deposit'));
  await expectEntryAmount(rows.first(), amount, lang);
  await expectPageBasics(page, lang, phone);

  // And the kid sees it.
  await page.context().clearCookies();
  await signInQuietly(page, accounts.kid.username, accounts.kid.password);
  await page.goto('/');
  await expectNormalizedText(page.locator(`a[href="/plans/${goal.id}"]`), money(after.balance_agorot, lang));
  await page.goto(`/plans/${goal.id}`);
  await expectNormalizedText(page.locator('main'), money(amount, lang));
});

test('a deposit above the monthly cap is refused in words and nothing is recorded', async ({
  page,
  accounts,
  parentApi,
  phone,
}) => {
  const lang = accounts.parent.lang;
  const t = translator(moneyFormMessages, lang);
  const refusal = translator(errors, lang);
  const { goal } = await plansOfProjectKid(parentApi, accounts.kid.username, lang);
  const summary = await planSummary(parentApi, goal.id);
  const tooMuch = (summary.monthly_cap_remaining_agorot ?? 0) + 100;
  const entriesBefore = await planEntries(parentApi, goal.id);
  allowFailedRequest(page, 422, `/plans/${goal.id}/deposits`);
  allowFailedRequest(page, 409, `/plans/${goal.id}/deposits`);

  await page.goto(`${planPage(goal.id)}/deposit`);
  await page.getByRole('textbox', { name: t('deposit_amount'), exact: true }).fill(shekels(tooMuch));
  const alert = page.getByRole('alert');
  await expect(alert).toContainText(t('preview_refused'));
  await expect(alert).toContainText(refusal('cap_exceeded'));
  // Continue does not get past a refusal: there is no Review and nothing to confirm.
  await page.getByRole('button', { name: t('continue'), exact: true }).click();
  await expect(alert).toBeVisible();
  await expect(previewOf(page, t('preview_title'))).toHaveCount(0);
  await expect(page.getByRole('button', { name: t('deposit_confirm'), exact: true })).toHaveCount(0);
  await expectPageBasics(page, lang, phone);

  expect(await planEntries(parentApi, goal.id)).toHaveLength(entriesBefore.length);
  expect((await planSummary(parentApi, goal.id)).balance_agorot).toBe(summary.balance_agorot);
});

let withdrawal: { entries: ApiEntry[]; balanceBefore: number } | undefined;

test('withdraws early: the preview shows penalty, tax and cash, and three entries appear together', async ({
  page,
  accounts,
  parentApi,
  phone,
}) => {
  const lang = accounts.parent.lang;
  const t = translator(moneyFormMessages, lang);
  const plan = translator(parentPlanMessages, lang);
  const kindName = translator(entries, lang);
  const { goal } = await plansOfProjectKid(parentApi, accounts.kid.username, lang);
  const balanceBefore = (await planSummary(parentApi, goal.id)).balance_agorot;
  const entriesBefore = await planEntries(parentApi, goal.id);
  const amount = 5000;
  const expected = await dryRun(parentApi, `/api/v1/plans/${goal.id}/withdrawals`, {
    amount_agorot: amount,
    note: '',
  });
  expect(expected.penalty_agorot, 'the goal plan has interest to forfeit').toBeGreaterThan(0);
  expect(expected.tax_agorot, 'the goal plan has profit to tax').toBeGreaterThan(0);

  await page.goto(planPage(goal.id));
  await page.getByRole('link', { name: plan('action_withdraw'), exact: true }).click();
  await page.getByRole('textbox', { name: t('withdraw_amount'), exact: true }).fill(shekels(amount));
  await continueToReview(page, lang);
  const preview = previewOf(page, t('preview_title'));
  await expectPreviewLine(preview, t('withdraw_penalty'), money(expected.penalty_agorot, lang));
  await expectPreviewLine(preview, t('withdraw_tax'), money(expected.tax_agorot, lang));
  await expectPreviewLine(preview, t('withdraw_cash'), money(expected.cash_agorot, lang));
  await expectPreviewLine(preview, t('withdraw_new_balance'), money(expected.balance_after_agorot, lang));
  expect(expected.balance_after_agorot).toBe(balanceBefore - amount);
  await expectPageBasics(page, lang, phone);

  await page.getByRole('button', { name: t('withdraw_confirm'), exact: true }).click();
  await leaveReceipt(page, t('withdraw_recorded'), t('back_to_plan'));
  await expect(page).toHaveURL(new RegExp(`${planPage(goal.id)}$`));

  const all = await planEntries(parentApi, goal.id);
  const created = all.filter((entry) => !entriesBefore.some((old) => old.id === entry.id));
  expect(created.map((entry) => entry.kind).sort()).toEqual(['penalty', 'tax', 'withdrawal']);
  expect(new Set(created.map((entry) => entry.group_id)).size, 'the three entries share one group').toBe(1);
  expect(created.reduce((sum, entry) => sum + entry.amount_agorot, 0)).toBe(-amount);
  withdrawal = { entries: created, balanceBefore };

  const rows = entryRows(page, plan('entries_title'));
  await expect(rows).toHaveCount(entriesBefore.length + 3);
  for (const kind of ['kind_withdrawal', 'kind_penalty', 'kind_tax'] as const) {
    const entry = created.find((candidate) => candidate.kind === kind.replace('kind_', ''));
    if (!entry) throw new Error(`the withdrawal wrote no ${kind}`);
    const row = rows.filter({ hasText: kindName(kind) });
    await expect(row).toHaveCount(1);
    await expectEntryAmount(row, entry.amount_agorot, lang);
  }
  await expectNormalizedText(page.locator('main'), money(expected.balance_after_agorot, lang));
  await expectPageBasics(page, lang, phone);
});

test('reverses that withdrawal: the preview lists three reversals and the balance returns to what it was', async ({
  page,
  accounts,
  parentApi,
  phone,
}) => {
  if (!withdrawal) throw new Error('the withdrawal test did not run');
  const lang = accounts.parent.lang;
  const t = translator(moneyFormMessages, lang);
  const kindName = translator(entries, lang);
  const { goal } = await plansOfProjectKid(parentApi, accounts.kid.username, lang);
  const original = withdrawal.entries.find((entry) => entry.kind === 'withdrawal');
  if (!original) throw new Error('no withdrawal entry to reverse');

  await page.goto(planPage(goal.id));
  await page.locator(`a[href="${planPage(goal.id)}/entries/${original.id}/reverse"]`).click();
  await continueToReview(page, lang);
  const preview = previewOf(page, t('preview_title'));
  for (const kind of ['kind_withdrawal', 'kind_penalty', 'kind_tax'] as const) {
    const line = t('reverse_row', { kind: kindName(kind) });
    const entry = withdrawal.entries.find((candidate) => candidate.kind === kind.replace('kind_', ''));
    await expectPreviewLine(preview, line, money(-(entry?.amount_agorot ?? 0), lang, true));
  }
  await expectPreviewLine(preview, t('withdraw_new_balance'), money(withdrawal.balanceBefore, lang));
  await expectPageBasics(page, lang, phone);

  await page.getByRole('button', { name: t('reverse_confirm'), exact: true }).click();
  await leaveReceipt(page, t('reverse_recorded'), t('back_to_plan'));
  await expect(page).toHaveURL(new RegExp(`${planPage(goal.id)}$`));
  expect((await planSummary(parentApi, goal.id)).balance_agorot).toBe(withdrawal.balanceBefore);
  await expectNormalizedText(page.locator('main'), money(withdrawal.balanceBefore, lang));
});

const ROLLED_OVER = 10000;

test('moves a matured plan into another plan: both tax outcomes are shown, the waived one is recorded, and the kid sees "tax waived"', async ({
  page,
  accounts,
  parentApi,
  phone,
}) => {
  const lang = accounts.parent.lang;
  const t = translator(moneyFormMessages, lang);
  const plan = translator(parentPlanMessages, lang);
  const kindName = translator(entries, lang);
  const { matured, gift } = await plansOfProjectKid(parentApi, accounts.kid.username, lang);
  expect(matured.status).toBe('matured');
  const balanceBefore = (await planSummary(parentApi, matured.id)).balance_agorot;
  const url = `/api/v1/plans/${matured.id}/rollovers`;
  const body = (chargeTax: boolean) => ({
    target_plan_id: gift.id,
    amount_agorot: ROLLED_OVER,
    charge_tax: chargeTax,
    note: '',
  });
  const charged = await dryRun(parentApi, url, body(true));
  const waived = await dryRun(parentApi, url, body(false));
  expect(charged.tax_agorot, 'charging the tax costs something').toBeGreaterThan(0);

  await page.goto(planPage(matured.id));
  await page.getByRole('link', { name: plan('action_roll_over'), exact: true }).click();
  await page.getByRole('textbox', { name: t('rollover_amount'), exact: true }).fill(shekels(ROLLED_OVER));
  await page
    .getByRole('combobox', { name: t('rollover_target'), exact: true })
    .selectOption({ label: gift.name });

  // Both outcomes are on the screen before the parent chooses: the waived one costs the new plan nothing.
  const outcomes = page.locator('main');
  await expectNormalizedText(
    outcomes,
    t('rollover_charge_detail', {
      tax: money(charged.tax_agorot, lang),
      cash: money(charged.cash_agorot, lang),
      balance: money(balanceBefore - ROLLED_OVER, lang),
    }),
  );
  await expectNormalizedText(
    outcomes,
    t('rollover_waive_detail', {
      tax: money(charged.tax_agorot, lang),
      cash: money(waived.cash_agorot, lang),
      balance: money(balanceBefore - ROLLED_OVER, lang),
    }),
  );
  expect(waived.tax_agorot).toBe(0);
  await expectPageBasics(page, lang, phone);

  await page.getByRole('radio', { name: t('rollover_waive'), exact: true }).check();
  await continueToReview(page, lang);
  const preview = previewOf(page, t('rollover_title_waive'));
  await expectPreviewLine(preview, t('rollover_tax_waived'), money(charged.tax_agorot, lang));
  await expectPreviewLine(preview, t('rollover_stays'), money(balanceBefore - ROLLED_OVER, lang));
  await expectPreviewLine(preview, t('rollover_arrives'), money(waived.cash_agorot, lang));
  await expectPageBasics(page, lang, phone);
  await page.getByRole('button', { name: t('rollover_confirm'), exact: true }).click();
  await leaveReceipt(page, t('rollover_recorded'), t('back_to_plan'));
  await expect(page).toHaveURL(new RegExp(`${planPage(matured.id)}$`));

  const afterEntries = await planEntries(parentApi, matured.id);
  const payout = afterEntries.find((entry) => entry.kind === 'payout' && !entry.reversed);
  expect(payout?.tax_waived, 'the waived choice is recorded on the payout').toBe(true);
  expect((await planSummary(parentApi, matured.id)).balance_agorot).toBe(balanceBefore - ROLLED_OVER);
  await expectPageBasics(page, lang, phone);

  // The kid sees that the tax was waived.
  await page.context().clearCookies();
  await signInQuietly(page, accounts.kid.username, accounts.kid.password);
  await page.goto(`/plans/${matured.id}`);
  await expect(page.locator('main')).toContainText(kindName('tax_waived'));
  await expectNormalizedText(page.locator('main'), shortDate(payout?.effective_date ?? '', lang));
  await expectPageBasics(page, lang, phone);
});

test('pays out the rest in cash and the plan closes', async ({ page, accounts, parentApi, phone }) => {
  const lang = accounts.parent.lang;
  const t = translator(moneyFormMessages, lang);
  const plan = translator(parentPlanMessages, lang);
  const { matured } = await plansOfProjectKid(parentApi, accounts.kid.username, lang);
  const rest = (await planSummary(parentApi, matured.id)).balance_agorot;
  expect(rest).toBeGreaterThan(0);
  const expected = await dryRun(parentApi, `/api/v1/plans/${matured.id}/payouts`, {
    amount_agorot: rest,
    note: '',
  });

  await page.goto(planPage(matured.id));
  await page.getByRole('link', { name: plan('action_pay_out'), exact: true }).click();
  await expect(page.getByRole('textbox', { name: t('payout_amount'), exact: true })).toHaveValue(
    shekels(rest),
  );
  await continueToReview(page, lang);
  const preview = previewOf(page, t('preview_title'));
  await expectPreviewLine(preview, t('payout_paid_out'), money(rest, lang));
  await expectPreviewLine(preview, t('withdraw_cash'), money(expected.cash_agorot, lang));
  await expect(preview).toContainText(t('payout_closes'));
  await expectPageBasics(page, lang, phone);

  await page.getByRole('button', { name: t('payout_confirm'), exact: true }).click();
  await leaveReceipt(page, t('payout_recorded'), t('back_to_plan'));
  await expect(page).toHaveURL(new RegExp(`${planPage(matured.id)}$`));
  expect((await planSummary(parentApi, matured.id)).status).toBe('closed');
  await expect(page.locator('main')).toContainText(plan('status_closed'));
  await expectPageBasics(page, lang, phone);
});

test('double-tapping confirm records one entry', async ({ page, accounts, parentApi, phone }) => {
  const lang = accounts.parent.lang;
  const t = translator(moneyFormMessages, lang);
  const { goal } = await plansOfProjectKid(parentApi, accounts.kid.username, lang);
  const entriesBefore = (await planEntries(parentApi, goal.id)).length;

  await page.goto(`${planPage(goal.id)}/deposit`);
  await page.getByRole('textbox', { name: t('deposit_amount'), exact: true }).fill('2.00');
  await continueToReview(page, lang);
  const confirm = page.getByRole('button', { name: t('deposit_confirm'), exact: true });
  await expect(confirm).toBeEnabled();
  // Real deposits only: the previews are dry runs.
  const recordings: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (
      request.method() === 'POST' &&
      url.pathname.endsWith('/deposits') &&
      !url.searchParams.has('dry_run')
    ) {
      recordings.push(request.url());
    }
  });
  await confirm.dblclick();
  await expect(page.getByRole('heading', { name: t('deposit_recorded'), exact: true })).toBeVisible();

  // Give a second, wrongly recorded entry the time it would need to show up.
  await page.waitForLoadState('networkidle');
  expect(await planEntries(parentApi, goal.id)).toHaveLength(entriesBefore + 1);
  expect(recordings, 'the browser sent one request that records a deposit').toHaveLength(1);
  await expectPageBasics(page, lang, phone);
});

test('a backdated deposit can be dated to the earliest allowed day and no earlier', async ({
  page,
  accounts,
  parentApi,
  phone,
}) => {
  const lang = accounts.parent.lang;
  const t = translator(moneyFormMessages, lang);
  const { goal } = await plansOfProjectKid(parentApi, accounts.kid.username, lang);
  const summary = await planSummary(parentApi, goal.id);
  const earliest = summary.earliest_deposit_date;
  const dayBefore = new Date(Date.parse(`${earliest}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

  await page.goto(`${planPage(goal.id)}/deposit`);
  const date = page.getByLabel(t('deposit_date'), { exact: true });
  await expect(date).toHaveAttribute('min', earliest);
  await page.getByRole('textbox', { name: t('deposit_amount'), exact: true }).fill('1.00');

  await date.fill(dayBefore);
  await expect(
    page.getByText(t('deposit_date_invalid', { earliest: shortDate(earliest, lang) }), { exact: true }),
  ).toBeVisible();
  // Continue does not get past the field: there is no Review and nothing to confirm.
  await page.getByRole('button', { name: t('continue'), exact: true }).click();
  await expect(page.getByRole('button', { name: t('back_to_details'), exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: t('deposit_confirm'), exact: true })).toHaveCount(0);

  await date.fill(earliest);
  await continueToReview(page, lang);
  const preview = previewOf(page, t('preview_title'));
  await expectPreviewLine(preview, t('deposit_new_balance'), money(summary.balance_agorot + 100, lang));
  await expectPageBasics(page, lang, phone);
  await page.getByRole('button', { name: t('deposit_confirm'), exact: true }).click();
  await leaveReceipt(page, t('deposit_recorded'), t('back_to_plan'));
  await expect(page).toHaveURL(new RegExp(`${planPage(goal.id)}$`));

  const recorded = (await planEntries(parentApi, goal.id)).filter(
    (entry) => entry.kind === 'deposit' && entry.amount_agorot === 100 && entry.effective_date === earliest,
  );
  expect(recorded, 'one deposit dated the earliest allowed day').toHaveLength(1);
});

test("the statement's newest balance equals the balance in the header", async ({
  page,
  accounts,
  parentApi,
  phone,
}) => {
  const lang = accounts.parent.lang;
  const plan = translator(parentPlanMessages, lang);
  const { goal } = await plansOfProjectKid(parentApi, accounts.kid.username, lang);
  const balance = money((await planSummary(parentApi, goal.id)).balance_agorot, lang);

  await page.goto(planPage(goal.id));
  // The header's figure is the one paragraph that names itself "Balance" for a screen reader.
  const header = page.locator('p').filter({ has: page.getByText(plan('balance'), { exact: true }) });
  await expectNormalizedText(header, balance);
  const newest = entryRows(page, plan('entries_title')).first();
  await expectNormalizedText(newest.locator('td').nth(COLUMN.balance), balance);
  await expectPageBasics(page, lang, phone);
});
