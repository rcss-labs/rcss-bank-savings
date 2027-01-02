import type { APIRequestContext, Locator, Page } from '@playwright/test';
import { bonusFormMessages } from '@/features/bonus-form/messages';
import { kidPlanMessages } from '@/features/kid-plan/messages';
import { planExtrasMessages } from '@/features/kid-plan-extras/messages';
import { kidRewardsMessages } from '@/features/kid-rewards/messages';
import { moneyFormMessages } from '@/features/money-forms/messages';
import { parentPlanMessages } from '@/features/parent-plan/messages';
import { slotMessages } from '@/features/parent-reward-slots/messages';
import { achievementsMessages } from '@/features/parent-rewards/achievements/messages';
import { awardsMessages } from '@/features/parent-rewards/awards/messages';
import { challengesMessages } from '@/features/parent-rewards/challenges/messages';
import { settingsMessages } from '@/features/parent-rewards/settings/messages';
import { streakRulesMessages } from '@/features/parent-rewards/streaks/messages';
import { common as commonMessages } from '@/lib/i18n/common';
import { entries } from '@/lib/i18n/entries';
import { rewardMessages } from '@/rewards/messages';
import { apiAs, expectNormalizedText, expectPageBasics, kidIdOf, signInQuietly } from '../helpers/app';
import { allowFailedRequest, money, normalize } from '../helpers/checks';
import { expect, test } from '../helpers/fixtures';
import {
  continueToReview,
  entryRows,
  expectEntryAmount,
  GOAL_PLAN_NAME,
  leaveReceipt,
  planEntries,
  planNamed,
  planSummary,
  shekels,
  translator,
} from '../helpers/parent';
import {
  type ApiAward,
  addDays,
  awardsOf,
  completeChallengeVia,
  createChallengeVia,
  deleteVia,
  ignoringIsolates,
  kidRewards,
  kidSettingsBody,
  positionAmongSameName,
  press,
  rewardSettings,
  rowWith,
  saveBankSettingsVia,
  saveKidSettingsVia,
  seededStreakAward,
  usersOf,
} from '../helpers/rewards';

// One story about the project kid's rewards: the seeded waiting bonus is approved first, and the rest build on it.
test.describe.configure({ mode: 'serial' });

test.beforeEach(async ({ page, accounts }) => {
  await signInQuietly(page, accounts.parent.username, accounts.parent.password);
});

const rewardsPage = (tab: string) => `/parent/rewards?tab=${tab}`;

/** The dialog that is open; the screens keep their dialogs mounted, so only an open one has the role. */
const openDialog = (page: Page): Locator => page.getByRole('dialog');

/** Signs the browser in as the project's kid, to look at what the kid sees. */
async function asKid(page: Page, accounts: { kid: { username: string; password: string } }): Promise<void> {
  await leavePage(page);
  await signInQuietly(page, accounts.kid.username, accounts.kid.password);
}

/** Stops the app before the session ends, so a request still in flight is not answered "not signed in". */
async function leavePage(page: Page): Promise<void> {
  await page.goto('about:blank');
  await page.context().clearCookies();
}

// Order dependency across files: rewards-kid.spec.ts ("the waiting bonus") reads the seeded streak award while it
// still waits, and this test is what pays it. Playwright runs the files of a project in name order with one worker,
// so rewards-kid runs first. Run on its own, this file still passes (a bonus it makes itself is approved instead),
// but rewards-kid then needs the seeded award untouched.
test('@smoke approves a waiting bonus: it leaves the waiting list, the kid plan gains a bonus entry, and the overview card is gone', async ({
  page,
  accounts,
  parentApi,
  phone,
}) => {
  const lang = accounts.parent.lang;
  const t = translator(awardsMessages, lang);
  const slots = translator(slotMessages, lang);
  const kidId = await kidIdOf(parentApi, accounts.kid.username);
  const goal = await planNamed(parentApi, kidId, GOAL_PLAN_NAME[accounts.kid.lang]);
  // The seeded streak bonus is the one to approve. The WebKit smoke run shares the phone-he kid, whose seeded bonus
  // the Chromium run already approved; it approves a waiting bonus of its own instead.
  const seeded = await seededStreakAward(parentApi, kidId, accounts.kid.username, accounts.kid.lang);
  let ownChallengeId: number | null = null;
  let award = seeded;
  if (seeded.status !== 'waiting') {
    const today = (await planSummary(parentApi, goal.id)).today;
    const own = await createChallengeVia(parentApi, {
      name: `${lang === 'he' ? 'משימה לאישור' : 'Task to approve'} ${accounts.kid.username}`,
      kidId,
      startsOn: today,
      endsOn: addDays(today, 30),
      bonusAgorot: 600,
      bonusPlanId: goal.id,
    });
    ownChallengeId = own.id;
    award = await completeChallengeVia(parentApi, own.id, kidId);
  }
  expect(award.status, 'the default monthly limit of 0 holds the bonus back').toBe('waiting');
  try {
    await approveAndCheck(award);
  } finally {
    if (ownChallengeId !== null) await deleteVia(parentApi, `/api/v1/rewards/challenges/${ownChallengeId}`);
  }

  async function approveAndCheck(award: ApiAward): Promise<void> {
    // The overview lists it, with the reason it waits.
    // Idle, because WebKit logs a sparkline fetch cut off by the next navigation as a page error.
    await page.goto('/parent', { waitUntil: 'networkidle' });
    const overview = page.getByRole('region', { name: slots('overview_heading'), exact: true });
    // The overview's queue is a list at every width.
    const overviewRow = overview.getByRole('listitem').filter({ hasText: award.title });
    await expect(overviewRow).toBeVisible();
    await expectNormalizedText(overviewRow, money(award.bonus_agorot, lang));
    await expectNormalizedText(overviewRow, slots('reason_monthly_limit'));
    await expectPageBasics(page, lang, phone);

    await page.goto(rewardsPage('awards'));
    const waiting = page.getByRole('region', { name: t('waiting_title'), exact: true });
    const row = rowWith(waiting, phone, award.title);
    await expect(row).toBeVisible();
    const entriesBefore = await planEntries(parentApi, award.target_plan_id ?? goal.id);
    await expectPageBasics(page, lang, phone);

    await press(row.getByRole('button', { name: t('action_approve'), exact: true }), phone, page);
    const dialog = openDialog(page);
    await expect(dialog).toBeVisible();
    await expectNormalizedText(dialog, money(award.bonus_agorot, lang));
    // A bonus with no plan of its own needs one chosen; this one has its own.
    const choose = dialog.getByRole('combobox');
    if ((await choose.count()) > 0) await choose.selectOption({ label: goal.name });
    await expectPageBasics(page, lang, phone);
    await press(dialog.getByRole('button', { name: t('approve_confirm'), exact: true }), phone, page);

    await expect(page.getByText(t('paid_done'), { exact: true })).toBeVisible();
    await expect(rowWith(waiting, phone, award.title)).toHaveCount(0);
    const approved = (await awardsOf(parentApi, kidId)).find((candidate) => candidate.id === award.id);
    expect(approved?.status).toBe('paid');
    expect(approved?.ledger_entry_id).not.toBeNull();

    // The plan gained one bonus entry of the bonus amount.
    const planId = approved?.target_plan_id ?? goal.id;
    const after = await planEntries(parentApi, planId);
    expect(after).toHaveLength(entriesBefore.length + 1);
    const bonus = after.find((entry) => entry.id === approved?.ledger_entry_id);
    expect(bonus?.kind).toBe('bonus');
    expect(bonus?.amount_agorot).toBe(award.bonus_agorot);

    // The overview no longer lists it.
    await page.goto('/parent');
    await expect(page.locator('h1')).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expect(page.locator('main')).not.toContainText(award.title);

    // The kid sees it as paid, and the plan shows a bonus line.
    await asKid(page, accounts);
    await page.goto('/rewards');
    const earned = page.getByRole('region', {
      name: translator(kidRewardsMessages, accounts.kid.lang)('section_earned'),
    });
    await expectNormalizedText(
      rowWith(earned, phone, award.title),
      translator(rewardMessages, accounts.kid.lang)('bonus_paid'),
    );
    await expectPageBasics(page, accounts.kid.lang, phone);
    await page.goto(`/plans/${planId}`);
    // The statement is one table at every width, and its money-in column says which way the money went.
    const bonusLine = entryRows(page, translator(kidPlanMessages, accounts.kid.lang)('entries_title'))
      .filter({ hasText: translator(entries, accounts.kid.lang)('kind_bonus') })
      .first();
    await expect(bonusLine).toBeVisible();
    await expectEntryAmount(bonusLine, award.bonus_agorot, accounts.kid.lang);
    await expectPageBasics(page, accounts.kid.lang, phone);
  }
});

test("sets a monthly limit and switches a feature off for one kid; that kid's rewards screen loses the section, then switches it back", async ({
  page,
  accounts,
  parentApi,
  phone,
}) => {
  const lang = accounts.parent.lang;
  const t = translator(settingsMessages, lang);
  const kidT = translator(kidRewardsMessages, accounts.kid.lang);
  const kidId = await kidIdOf(parentApi, accounts.kid.username);
  const original = await kidSettingsBody(parentApi, kidId);
  const nth = await positionAmongSameName(parentApi, kidId);
  const kidName = (await usersOf(parentApi)).find((user) => user.id === kidId)?.display_name ?? '';
  const newLimit = 4500;

  try {
    await page.goto(rewardsPage('settings'));
    const card = page.getByRole('region', { name: kidName, exact: true }).nth(nth);
    await expect(card).toBeVisible();
    const limit = card.getByRole('textbox', { name: t('limit_label'), exact: true });
    await limit.fill(shekels(newLimit));
    const streaks = card.getByRole('switch', { name: t('streaks_name'), exact: true });
    await expect(streaks).toBeChecked();
    if (phone) await streaks.tap();
    else await streaks.setChecked(false);
    await expect(streaks).not.toBeChecked();
    await expectPageBasics(page, lang, phone);
    await press(
      card.getByRole('button', { name: translator(commonMessages, lang)('save'), exact: true }),
      phone,
      page,
    );
    await expectNormalizedText(card, t('kid_saved', { name: kidName }));

    const saved = await kidSettingsBody(parentApi, kidId);
    expect(saved.monthly_bonus_limit_agorot).toBe(newLimit);
    expect(saved.streaks).toBe(false);

    // The kid's screen has no streaks section any more, and the other sections stay.
    await asKid(page, accounts);
    await page.goto('/rewards');
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.getByRole('heading', { name: kidT('section_streaks'), exact: true })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: kidT('section_earned'), exact: true })).toBeVisible();
    await expectPageBasics(page, accounts.kid.lang, phone);
  } finally {
    await saveKidSettingsVia(parentApi, kidId, original);
  }

  const restored = await kidSettingsBody(parentApi, kidId);
  expect(restored).toEqual(original);
  await page.goto('/rewards');
  await expect(page.getByRole('heading', { name: kidT('section_streaks'), exact: true })).toBeVisible();
});

test("switches a feature off for the whole bank, and the kid's plan screen loses it, then switches it back", async ({
  page,
  accounts,
  parentApi,
  phone,
}) => {
  const lang = accounts.parent.lang;
  const t = translator(settingsMessages, lang);
  const common = translator(commonMessages, lang);
  const extras = translator(planExtrasMessages, accounts.kid.lang);
  const kidId = await kidIdOf(parentApi, accounts.kid.username);
  const goal = await planNamed(parentApi, kidId, GOAL_PLAN_NAME[accounts.kid.lang]);
  const original = (await rewardSettings(parentApi)).bank;
  expect(original.simulator, 'the simulator starts switched on').toBe(true);
  // With the simulator off the api refuses the what-if, and the screen simply leaves the card out.
  allowFailedRequest(page, 409, '/simulation');

  try {
    await page.goto(rewardsPage('settings'));
    const bank = page.getByRole('region', { name: t('bank_heading'), exact: true });
    const simulator = bank.getByRole('switch', { name: t('simulator_name'), exact: true });
    await expect(simulator).toBeChecked();
    if (phone) await simulator.tap();
    else await simulator.setChecked(false);
    await expect(simulator).not.toBeChecked();
    await expectPageBasics(page, lang, phone);
    await press(bank.getByRole('button', { name: common('save'), exact: true }), phone, page);
    await expect(bank.getByText(t('bank_saved'), { exact: true })).toBeVisible();
    expect((await rewardSettings(parentApi)).bank.simulator).toBe(false);

    await asKid(page, accounts);
    await page.goto(`/plans/${goal.id}`);
    await expect(page.getByRole('region', { name: extras('forecast_title'), exact: true })).toBeVisible();
    await expect(page.getByRole('region', { name: extras('sim_title'), exact: true })).toHaveCount(0);
    await expectPageBasics(page, accounts.kid.lang, phone);
  } finally {
    await saveBankSettingsVia(parentApi, original);
  }

  expect((await rewardSettings(parentApi)).bank).toEqual(original);
  await page.goto(`/plans/${goal.id}`);
  await expect(page.getByRole('region', { name: extras('sim_title'), exact: true })).toBeVisible();
});

test('a streak rule at a kid minimum is refused in words; one above it is created', async ({
  page,
  accounts,
  parentApi,
  phone,
}) => {
  const lang = accounts.parent.lang;
  const t = translator(streakRulesMessages, lang);
  const common = translator(commonMessages, lang);
  const kidId = await kidIdOf(parentApi, accounts.kid.username);
  const kid = (await usersOf(parentApi)).find((user) => user.id === kidId);
  if (!kid) throw new Error('the project kid is missing');
  const nth = await positionAmongSameName(parentApi, kidId);
  const name = `${lang === 'he' ? 'חוק בדיקה' : 'Trial rule'} ${accounts.kid.username}`;
  const minimum = kid.min_saving_agorot;

  try {
    await page.goto(rewardsPage('streaks'));
    await press(page.getByRole('button', { name: t('new_rule'), exact: true }), phone, page);
    const dialog = openDialog(page);
    await expect(dialog).toBeVisible();
    await dialog.getByRole('textbox', { name: t('field_name'), exact: true }).fill(name);
    await dialog.getByRole('radio', { name: t('who_chosen_option') }).check();
    await dialog.getByRole('checkbox', { name: kid.display_name, exact: true }).nth(nth).check();
    await dialog.getByRole('textbox', { name: t('field_amount'), exact: true }).fill(shekels(minimum));
    await dialog.getByRole('textbox', { name: t('field_months'), exact: true }).fill('2');
    await dialog.getByRole('textbox', { name: t('field_bonus'), exact: true }).fill('0');
    await expectPageBasics(page, lang, phone);
    await press(dialog.getByRole('button', { name: common('save'), exact: true }), phone, page);
    await expectNormalizedText(
      dialog,
      t('amount_low', { count: 1, min: money(minimum, lang), kids: kid.display_name }),
    );
    expect(await createdRules(parentApi, name), 'nothing was created').toHaveLength(0);

    await dialog.getByRole('textbox', { name: t('field_amount'), exact: true }).fill(shekels(minimum + 100));
    await press(dialog.getByRole('button', { name: common('save'), exact: true }), phone, page);
    await expect(page.getByText(t('saved'), { exact: true })).toBeVisible();
    const created = await createdRules(parentApi, name);
    expect(created).toHaveLength(1);
    expect(created[0]?.amount_agorot).toBe(minimum + 100);
    await expectNormalizedText(
      rowWith(page.getByRole('region', { name: t('title') }), phone, name),
      money(minimum + 100, lang),
    );
    await expectPageBasics(page, lang, phone);
  } finally {
    for (const rule of await createdRules(parentApi, name)) {
      await deleteVia(parentApi, `/api/v1/rewards/streak-rules/${rule.id}`);
    }
  }
});

async function createdRules(
  api: APIRequestContext,
  name: string,
): Promise<{ id: number; amount_agorot: number }[]> {
  const response = await api.get('/api/v1/rewards/streak-rules');
  expect(response.ok()).toBe(true);
  const rules = (await response.json()) as { id: number; name: string; amount_agorot: number }[];
  return rules.filter((rule) => rule.name === name);
}

test('creates a parent-decided challenge and marks it done for a kid', async ({
  page,
  accounts,
  parentApi,
  phone,
}) => {
  const lang = accounts.parent.lang;
  const t = translator(challengesMessages, lang);
  const common = translator(commonMessages, lang);
  const kidId = await kidIdOf(parentApi, accounts.kid.username);
  const kid = (await usersOf(parentApi)).find((user) => user.id === kidId);
  if (!kid) throw new Error('the project kid is missing');
  const nth = await positionAmongSameName(parentApi, kidId);
  const goal = await planNamed(parentApi, kidId, GOAL_PLAN_NAME[accounts.kid.lang]);
  const today = (await planSummary(parentApi, goal.id)).today;
  const name = `${lang === 'he' ? 'אתגר הבית' : 'Chore challenge'} ${accounts.kid.username}`;
  let challengeId: number | null = null;

  try {
    await page.goto(rewardsPage('challenges'));
    await press(page.getByRole('button', { name: t('new_challenge'), exact: true }), phone, page);
    const dialog = openDialog(page);
    await expect(dialog).toBeVisible();
    await dialog.getByRole('textbox', { name: t('field_name'), exact: true }).fill(name);
    await dialog.getByRole('radio', { name: t('who_chosen_option') }).check();
    await dialog.getByRole('checkbox', { name: kid.display_name, exact: true }).nth(nth).check();
    await dialog.getByLabel(t('field_starts'), { exact: true }).fill(today);
    await dialog.getByLabel(t('field_ends'), { exact: true }).fill(addDays(today, 30));
    await dialog.getByRole('radio', { name: t('kind_parent_decides') }).check();
    await dialog.getByRole('textbox', { name: t('field_bonus'), exact: true }).fill('0');
    await expectPageBasics(page, lang, phone);
    await press(dialog.getByRole('button', { name: common('save'), exact: true }), phone, page);
    await expect(page.getByText(t('saved'), { exact: true })).toBeVisible();

    const list = await (await parentApi.get('/api/v1/rewards/challenges')).json();
    challengeId =
      (list as { id: number; name: string }[]).find((challenge) => challenge.name === name)?.id ?? null;
    expect(challengeId, 'the challenge exists').not.toBeNull();

    // The kid sees it open, with the days left and the words that say a parent marks it.
    const seen = translator(rewardMessages, accounts.kid.lang);
    await asKid(page, accounts);
    await page.goto('/rewards');
    const open = page.getByRole('article').filter({ has: page.getByRole('heading', { name, exact: true }) });
    await expect(open).toBeVisible();
    const daysLeft = (await kidRewards(await kidApiFor(accounts), kidId)).challenges.open.find(
      (challenge) => challenge.name === name,
    )?.days_left;
    expect(daysLeft, 'the kid has the challenge open').toBeGreaterThan(0);
    await expectNormalizedText(open, seen('challenge_days_left', { count: daysLeft ?? 0 }));
    await expectNormalizedText(open, seen('challenge_parent_marks'));
    await expectPageBasics(page, accounts.kid.lang, phone);
    await leavePage(page);
    await signInQuietly(page, accounts.parent.username, accounts.parent.password);

    await page.goto(rewardsPage('challenges'));
    const row = rowWith(page.getByRole('region', { name: t('title') }), phone, name);
    await expect(row).toBeVisible();
    await expectNormalizedText(row, t('status_running', { count: daysLeft ?? 0 }));
    await press(row.getByRole('button', { name: t('action_mark_done'), exact: true }), phone, page);
    const mark = openDialog(page);
    await expect(mark).toBeVisible();
    await press(
      mark.getByRole('button', { name: ignoringIsolates(t('mark_for', { name: kid.display_name })) }),
      phone,
      page,
    );
    await expectNormalizedText(mark, t('mark_success', { name: kid.display_name }));

    const awards = await awardsOf(parentApi, kidId);
    const done = awards.find((award) => award.source_kind === 'challenge' && award.title === name);
    expect(done, 'the kid has an award for the challenge').toBeDefined();
    expect(done?.status).toBe('no_bonus');

    // The kid sees it finished.
    await asKid(page, accounts);
    await page.goto('/rewards');
    await expect(page.locator('main')).toContainText(name);
    expect(
      (await kidRewards(await kidApiFor(accounts), kidId)).challenges.finished.map((c) => c.name),
    ).toContain(name);
    await expectPageBasics(page, accounts.kid.lang, phone);
  } finally {
    if (challengeId !== null) await deleteVia(parentApi, `/api/v1/rewards/challenges/${challengeId}`);
  }
});

test('creates a hidden parent-awarded achievement with an icon and awards it', async ({
  page,
  accounts,
  parentApi,
  phone,
}) => {
  const lang = accounts.parent.lang;
  const t = translator(achievementsMessages, lang);
  const common = translator(commonMessages, lang);
  const kidId = await kidIdOf(parentApi, accounts.kid.username);
  const kid = (await usersOf(parentApi)).find((user) => user.id === kidId);
  if (!kid) throw new Error('the project kid is missing');
  const nth = await positionAmongSameName(parentApi, kidId);
  const name = `${lang === 'he' ? 'אות הכבוד' : 'Badge of honour'} ${accounts.kid.username}`;
  let achievementId: number | null = null;

  try {
    await page.goto(rewardsPage('achievements'));
    await press(page.getByRole('button', { name: t('new_achievement'), exact: true }), phone, page);
    const dialog = openDialog(page);
    await expect(dialog).toBeVisible();
    await dialog.getByRole('textbox', { name: t('name_label'), exact: true }).fill(name);
    const star = dialog.getByRole('radio', { name: t('icon_star'), exact: true });
    if (phone) await star.tap();
    else await star.check();
    await expect(star).toBeChecked();
    await dialog.getByRole('radio', { name: t('kind_parent_awarded') }).check();
    await dialog.getByRole('textbox', { name: t('bonus_label'), exact: true }).fill('0');
    await dialog.getByRole('checkbox', { name: t('hidden_label'), exact: true }).check();
    await expectPageBasics(page, lang, phone);
    await press(dialog.getByRole('button', { name: common('save'), exact: true }), phone, page);
    await expect(page.getByText(t('saved_created'), { exact: true })).toBeVisible();

    const list = (await (await parentApi.get('/api/v1/rewards/achievements')).json()) as {
      id: number;
      name: string;
      icon: string;
      hidden: boolean;
      kind: string;
    }[];
    const made = list.find((achievement) => achievement.name === name);
    expect(made, 'the achievement exists').toBeDefined();
    expect(made?.icon).toBe('star');
    expect(made?.hidden).toBe(true);
    expect(made?.kind).toBe('parent_awarded');
    achievementId = made?.id ?? null;

    const row = rowWith(page.getByRole('region', { name: t('title') }), phone, name);
    await expect(row).toBeVisible();
    await press(row.getByRole('button', { name: t('action_award'), exact: true }), phone, page);
    const award = openDialog(page);
    await expect(award).toBeVisible();
    const kidRow = award.getByRole('group', { name: kid.display_name, exact: true }).nth(nth);
    await press(kidRow.getByRole('button', { name: t('action_award'), exact: true }), phone, page);
    await expectNormalizedText(award, t('award_done', { kid: kid.display_name }));

    const rewards = await kidRewards(await kidApiFor(accounts), kidId);
    expect(rewards.achievements.find((achievement) => achievement.id === achievementId)?.earned).toBe(true);
    await asKid(page, accounts);
    await page.goto('/rewards');
    await expect(page.locator('main')).toContainText(name);
    await expectPageBasics(page, accounts.kid.lang, phone);
  } finally {
    if (achievementId !== null) await deleteVia(parentApi, `/api/v1/rewards/achievements/${achievementId}`);
  }
});

/** A signed-in API client for the project's kid, for reading what the kid's own screens read. */
async function kidApiFor(accounts: {
  kid: { username: string; password: string };
}): Promise<APIRequestContext> {
  return apiAs(accounts.kid.username, accounts.kid.password);
}

test('records a bonus by hand from the plan screen: the preview shows the new balance and the entry appears', async ({
  page,
  accounts,
  parentApi,
  phone,
}) => {
  const lang = accounts.parent.lang;
  const t = translator(bonusFormMessages, lang);
  const plan = translator(parentPlanMessages, lang);
  const slots = translator(slotMessages, lang);
  const kindName = translator(entries, lang);
  const money_ = translator(moneyFormMessages, lang);
  const kidId = await kidIdOf(parentApi, accounts.kid.username);
  const goal = await planNamed(parentApi, kidId, GOAL_PLAN_NAME[accounts.kid.lang]);
  const before = await planSummary(parentApi, goal.id);
  const entriesBefore = await planEntries(parentApi, goal.id);
  const amount = 500;
  let recordedId: number | null = null;

  try {
    await page.goto(`/parent/plans/${goal.id}`);
    await page.getByRole('link', { name: slots('action_bonus'), exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/parent/plans/${goal.id}/bonus$`));
    await page.getByRole('textbox', { name: t('amount'), exact: true }).fill(shekels(amount));
    await continueToReview(page, lang);
    const preview = page.getByRole('region', { name: money_('preview_title'), exact: true });
    await expect
      // biome-ignore lint/performance/useDomNodeTextContent: the visible (rendered) text is what is asserted, hidden nodes must not count
      .poll(async () => normalize(await preview.innerText()))
      .toContain(`${t('new_balance')} ${money(before.balance_agorot + amount, lang)}`);
    await expectPageBasics(page, lang, phone);
    await press(page.getByRole('button', { name: t('confirm'), exact: true }), phone, page);
    await leaveReceipt(page, t('recorded'), money_('back_to_plan'));
    await expect(page).toHaveURL(new RegExp(`/parent/plans/${goal.id}$`));

    const after = await planEntries(parentApi, goal.id);
    expect(after).toHaveLength(entriesBefore.length + 1);
    const recorded = after.find((entry) => !entriesBefore.some((old) => old.id === entry.id));
    recordedId = recorded?.id ?? null;
    expect(recorded?.kind).toBe('bonus');
    expect(recorded?.amount_agorot).toBe(amount);
    expect((await planSummary(parentApi, goal.id)).balance_agorot).toBe(before.balance_agorot + amount);

    const rows = entryRows(page, plan('entries_title'));
    await expect(rows).toHaveCount(entriesBefore.length + 1);
    await expect(rows.first()).toContainText(kindName('kind_bonus'));
    await expectEntryAmount(rows.first(), amount, lang);
    await expectPageBasics(page, lang, phone);
  } finally {
    // Put the balance back the way a parent would: reverse the entry.
    if (recordedId !== null) {
      const response = await parentApi.post(`/api/v1/entries/${recordedId}/reversal`, {
        data: { note: 'e2e: undo the bonus' },
        headers: { 'Idempotency-Key': `e2e-undo-bonus-${accounts.kid.username}-${Date.now()}` },
      });
      expect(response.ok(), `reversing the bonus answered ${response.status()}`).toBe(true);
    }
  }
});

test('liability shows bonuses paid and the most that could be paid next month, equal to the API figures', async ({
  page,
  accounts,
  parentApi,
  phone,
}) => {
  const lang = accounts.parent.lang;
  const t = translator(slotMessages, lang);
  const response = await parentApi.get('/api/v1/liability');
  expect(response.ok()).toBe(true);
  const { bonuses } = (await response.json()) as {
    bonuses: {
      paid_total: number;
      paid_this_month: number;
      waiting: number;
      next_month_possible: number;
      next_month_automatic_max: number;
    };
  };
  expect(bonuses.paid_total, 'the approved bonus counts as paid').toBeGreaterThan(0);

  await page.goto('/parent/liability');
  const section = page.getByRole('region', { name: t('liability_heading'), exact: true });
  await expect(section).toBeVisible();
  // The five figures come first; the per-kid table below repeats some of their words as column headings.
  const stats = section.locator('dl').first();
  const figures: [string, number][] = [
    [t('paid_total'), bonuses.paid_total],
    [t('paid_this_month'), bonuses.paid_this_month],
    [t('waiting'), bonuses.waiting],
    [t('next_month_possible'), bonuses.next_month_possible],
    [t('next_month_automatic_max'), bonuses.next_month_automatic_max],
  ];
  for (const [label, agorot] of figures) {
    await expectNormalizedText(stats.getByText(label, { exact: true }).locator('..'), money(agorot, lang));
  }
  await expectPageBasics(page, lang, phone);
});

test('declines a waiting bonus created for this test, and the kid still sees the award as earned', async ({
  page,
  accounts,
  parentApi,
  phone,
}) => {
  const lang = accounts.parent.lang;
  const t = translator(awardsMessages, lang);
  const kidId = await kidIdOf(parentApi, accounts.kid.username);
  const goal = await planNamed(parentApi, kidId, GOAL_PLAN_NAME[accounts.kid.lang]);
  const today = (await planSummary(parentApi, goal.id)).today;
  const name = `${lang === 'he' ? 'משימה שנדחתה' : 'Declined task'} ${accounts.kid.username}`;
  const bonus = 700;
  const challenge = await createChallengeVia(parentApi, {
    name,
    kidId,
    startsOn: today,
    endsOn: addDays(today, 30),
    bonusAgorot: bonus,
    bonusPlanId: goal.id,
  });
  try {
    const award = await completeChallengeVia(parentApi, challenge.id, kidId);
    expect(award.status, 'the bonus waits for the monthly limit').toBe('waiting');

    await page.goto(rewardsPage('awards'));
    const waiting = page.getByRole('region', { name: t('waiting_title'), exact: true });
    const row = rowWith(waiting, phone, name);
    await expect(row).toBeVisible();
    await press(row.getByRole('button', { name: t('action_decline'), exact: true }), phone, page);
    const dialog = openDialog(page);
    await expect(dialog).toBeVisible();
    await expectPageBasics(page, lang, phone);
    await press(dialog.getByRole('button', { name: t('decline_confirm'), exact: true }), phone, page);
    await expect(page.getByText(t('declined_done'), { exact: true })).toBeVisible();
    await expect(rowWith(waiting, phone, name)).toHaveCount(0);

    const declined = (await awardsOf(parentApi, kidId)).find((candidate) => candidate.id === award.id);
    expect(declined?.status).toBe('declined');
    expect(declined?.ledger_entry_id).toBeNull();

    // The award is still the kid's, and the screen says it was not paid.
    await asKid(page, accounts);
    await page.goto('/rewards');
    const earned = page.getByRole('region', {
      name: translator(kidRewardsMessages, accounts.kid.lang)('section_earned'),
    });
    const shown = rowWith(earned, phone, name);
    await expect(shown).toBeVisible();
    await expectNormalizedText(shown, translator(rewardMessages, accounts.kid.lang)('bonus_declined'));
    await expectPageBasics(page, accounts.kid.lang, phone);
  } finally {
    await deleteVia(parentApi, `/api/v1/rewards/challenges/${challenge.id}`);
  }
});
