import type { APIRequestContext, Locator, Page } from '@playwright/test';
import { kidReminderMessages } from '@/features/kid-reminder/messages';
import { kidRequestsMessages } from '@/features/kid-requests/messages';
import { moneyFormMessages } from '@/features/money-forms/messages';
import { overviewMessages } from '@/features/parent-overview/messages';
import { parentRequestsMessages } from '@/features/parent-requests/messages';
import { achievementsMessages } from '@/features/parent-rewards/achievements/messages';
import { challengesMessages } from '@/features/parent-rewards/challenges/messages';
import { formatMonthName } from '@/lib/format';
import { common as commonMessages } from '@/lib/i18n/common';
import { apiAs, expectNormalizedText, expectPageBasics, signInQuietly } from '../helpers/app';
import { money, normalize } from '../helpers/checks';
import { expect, test } from '../helpers/fixtures';
import {
  continueToReview,
  createSettledKid,
  kidRow,
  leaveReceipt,
  openPlanOf,
  planSummary,
  SETTLED_PASSWORD,
  shekels,
  translator,
} from '../helpers/parent';
import {
  type ApiRequest,
  approvalPreview,
  askVia,
  pendingRequests,
  reminderOf,
  requestOptionsOf,
  requestsOf,
  sendRequest,
  wholeText,
} from '../helpers/requests';
import {
  addDays,
  deleteVia,
  ignoringIsolates,
  kidSettingsBody,
  press,
  saveKidSettingsVia,
} from '../helpers/rewards';
import type { Lang } from '../seed/seed';

// Every spec makes a kid of its own, with one Pocket plan, so nothing deposited this month and none of the seeded
// kids' figures move. The page is compared with what the API says, never with a fixed amount.

// Lets the specs run again on a stack that is already seeded (E2E_REUSE_SEED=1): the names stay unique.
const runId = Date.now().toString(36).slice(-5);

type Asker = {
  kidId: number;
  username: string;
  displayName: string;
  planId: number;
  planName: string;
  kidApi: APIRequestContext;
};

/** A settled kid with one Pocket plan (pocket money only, a monthly cap of 100.00), and an API context for the kid. */
async function newAsker(
  parentApi: APIRequestContext,
  tag: string,
  lang: Lang,
  disposables: APIRequestContext[],
): Promise<Asker> {
  const project = test.info().project.name;
  const username = `ask-${tag}-${project}-${runId}`;
  const displayName = `Asker ${tag} ${project} ${runId}`;
  const planName = `Plan ${tag} ${project}`;
  const kidId = await createSettledKid(parentApi, username, displayName, lang);
  const plan = await openPlanOf(parentApi, kidId, 'Pocket', planName, {
    name: 'A goal',
    amountAgorot: 50000,
  });
  const kidApi = await apiAs(username, SETTLED_PASSWORD);
  disposables.push(kidApi);
  return { kidId, username, displayName, planId: plan.id, planName, kidApi };
}

const disposables: APIRequestContext[] = [];
test.afterEach(async () => {
  while (disposables.length > 0) await disposables.pop()?.dispose();
});

const openDialog = (page: Page): Locator => page.getByRole('dialog');

const signInAs = async (page: Page, username: string, password: string): Promise<void> => {
  await page.goto('about:blank');
  await page.context().clearCookies();
  await signInQuietly(page, username, password);
};

/** The waiting-requests section of the overview or of a plan: the region named by its heading. */
const waitingRegion = (page: Page, heading: string): Locator =>
  page.getByRole('region', { name: ignoringIsolates(heading) });

/** The request's row inside a region, found by its unique plan name. */
const requestRow = (region: Locator, planName: string): Locator =>
  region.getByRole('listitem').filter({ hasText: planName });

const approveLink = (row: Locator): Locator => row.locator('a[href*="/approve"]');

async function waitingCount(parentApi: APIRequestContext): Promise<number> {
  return (await pendingRequests(parentApi)).length;
}

/** What the approve screen shows and does, from the parent's overview row to the confirm. */
async function approveFromOverview(
  page: Page,
  parentApi: APIRequestContext,
  asker: Asker,
  request: ApiRequest,
  lang: Lang,
  phone: boolean,
): Promise<void> {
  const t = translator(parentRequestsMessages, lang);
  await page.goto('/parent');
  const region = waitingRegion(page, t('waiting_heading', { count: await waitingCount(parentApi) }));
  const row = requestRow(region, asker.planName);
  await expect(row).toBeVisible();
  await press(approveLink(row), phone, page);
  await expect(page).toHaveURL(new RegExp(`/parent/requests/${request.id}/approve`));
  await expect(page.locator('main input, main textarea, main select'), 'nothing to edit').toHaveCount(0);
  const preview = await approvalPreview(parentApi, request.id);
  await expectNormalizedText(page.locator('main'), money(preview.balance_after_agorot, lang));
  await expectPageBasics(page, lang, phone);
  await press(page.getByRole('button', { name: t('approve_confirm'), exact: true }), phone, page);
  await expectPageBasics(page, lang, phone);
  await leaveReceipt(page, t('approved_title'), t('approve_back_overview'));
  await expect(page).toHaveURL(/\/parent$/);
}

test('@smoke a kid asks from the reminder card', async ({ page, accounts, parentApi, phone }) => {
  const lang = accounts.kid.lang;
  const reminderText = translator(kidReminderMessages, lang);
  const t = translator(kidRequestsMessages, lang);
  const asker = await newAsker(parentApi, 'card', lang, disposables);
  const balanceBefore = (await planSummary(parentApi, asker.planId)).balance_agorot;
  const reminder = await reminderOf(asker.kidApi, asker.kidId);
  expect(reminder.show, 'a kid with nothing deposited gets the reminder').toBe(true);
  expect(reminder.state).toBe('ask');
  expect(reminder.plan_id).toBe(asker.planId);

  await signInQuietly(page, asker.username, SETTLED_PASSWORD);
  await page.goto('/');
  const card = page.getByTestId('kid-home-reminder');
  await expect(card).toBeVisible();
  await expectNormalizedText(card, money(reminder.amount_agorot, lang));
  await expectPageBasics(page, lang, phone);

  await press(card.getByRole('link', { name: reminderText('ask_button'), exact: true }), phone, page);
  await expect(page).toHaveURL(new RegExp(`/plans/${asker.planId}/ask`));
  const amount = page.getByRole('textbox', { name: t('amount_label'), exact: true });
  await expect(amount).toHaveValue(shekels(reminder.amount_agorot));
  await expectNormalizedText(page.locator('main'), asker.planName);
  await expectPageBasics(page, lang, phone);
  await sendRequest(page, lang, phone);

  // The plan shows the request as waiting; nothing moved in the balance.
  await expect(page).toHaveURL(new RegExp(`/plans/${asker.planId}$`));
  const waiting = page.getByRole('list', { name: t('waiting_caption') });
  await expect(waiting).toBeVisible();
  await expectNormalizedText(waiting, money(reminder.amount_agorot, lang));
  await expectPageBasics(page, lang, phone);
  expect((await planSummary(parentApi, asker.planId)).balance_agorot).toBe(balanceBefore);

  await page.goto('/');
  const after = await reminderOf(asker.kidApi, asker.kidId);
  expect(after.state).toBe('waiting');
  await expectNormalizedText(
    page.getByTestId('kid-home-reminder'),
    normalize(reminderText('waiting', { amount: money(after.amount_agorot, lang) })),
  );
  await expectPageBasics(page, lang, phone);
});

test('@smoke a parent approves the request as asked', async ({ page, accounts, parentApi, phone }) => {
  const lang = accounts.parent.lang;
  const t = translator(parentRequestsMessages, lang);
  const kidWords = translator(kidRequestsMessages, accounts.kid.lang);
  const asker = await newAsker(parentApi, 'approve', accounts.kid.lang, disposables);
  const reminder = await reminderOf(asker.kidApi, asker.kidId);
  const note = 'for a new book';
  const request = await askVia(asker.kidApi, asker.planId, reminder.amount_agorot, 'pocket_money', note);
  const balanceBefore = (await planSummary(parentApi, asker.planId)).balance_agorot;

  await signInQuietly(page, accounts.parent.username, accounts.parent.password);
  await page.goto('/parent');
  const region = waitingRegion(page, t('waiting_heading', { count: await waitingCount(parentApi) }));
  const row = requestRow(region, asker.planName);
  await expect(row).toBeVisible();
  await expectNormalizedText(row, asker.displayName);
  await expectNormalizedText(row, money(request.amount_agorot, lang));
  await expectNormalizedText(row, note);
  expect(request.approve_by, 'a waiting request carries the approve-by day').not.toBeNull();
  const approveBy = request.approve_by ?? '';
  await expectNormalizedText(
    row,
    normalize(
      t('approve_by', {
        day: String(Number(approveBy.slice(8))),
        month: formatMonthName(approveBy, lang, false),
      }),
    ),
  );
  await expectPageBasics(page, lang, phone);

  await approveFromOverview(page, parentApi, asker, request, lang, phone);

  // The request left the list; the balance and the month's progress match the API.
  expect((await pendingRequests(parentApi)).map((pending) => pending.id)).not.toContain(request.id);
  const balance = (await planSummary(parentApi, asker.planId)).balance_agorot;
  expect(balance).toBe(balanceBefore + request.amount_agorot);
  await page.waitForLoadState('networkidle');
  await expect(
    page.getByRole('list', { name: t('waiting_caption') }).filter({ hasText: asker.planName }),
  ).toHaveCount(0);
  const overview = (await (await parentApi.get('/api/v1/overview')).json()) as {
    kids: { kid_id: number; pocket_money_deposited: number; min_saving: number }[];
  };
  const facts = overview.kids.find((kid) => kid.kid_id === asker.kidId);
  expect(facts?.pocket_money_deposited).toBe(request.amount_agorot);
  const month = kidRow(page, asker.kidId, lang)
    .locator('p')
    .filter({ hasText: translator(overviewMessages, lang)('col_month') });
  await expectNormalizedText(month, money(facts?.pocket_money_deposited ?? -1, lang));
  await expectNormalizedText(month, money(facts?.min_saving ?? -1, lang));

  // The kid sees it deposited, and the reminder is gone.
  await signInAs(page, asker.username, SETTLED_PASSWORD);
  await page.goto('/rewards');
  const mine = page.getByRole('region', { name: kidWords('my_heading'), exact: true });
  await expectNormalizedText(mine, kidWords('status_deposited'));
  await expectPageBasics(page, accounts.kid.lang, phone);
  await page.goto('/');
  await expect(page.locator('h1')).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(page.getByTestId('kid-home-reminder')).toHaveCount(0);
  await expectPageBasics(page, accounts.kid.lang, phone);
  expect((await reminderOf(asker.kidApi, asker.kidId)).show).toBe(false);
});

test('a wrong amount is declined with a reason and asked again', async ({
  page,
  accounts,
  parentApi,
  phone,
}) => {
  const lang = accounts.parent.lang;
  const t = translator(parentRequestsMessages, lang);
  const kidWords = translator(kidRequestsMessages, accounts.kid.lang);
  const asker = await newAsker(parentApi, 'decline', accounts.kid.lang, disposables);
  const wrong = await askVia(asker.kidApi, asker.planId, 500, 'pocket_money', 'a typo');
  const reason = lang === 'he' ? 'בבקשה 20 שקלים' : 'Please ask for 20.00';
  const balanceBefore = (await planSummary(parentApi, asker.planId)).balance_agorot;

  await signInQuietly(page, accounts.parent.username, accounts.parent.password);
  await page.goto('/parent');
  const row = requestRow(
    waitingRegion(page, t('waiting_heading', { count: await waitingCount(parentApi) })),
    asker.planName,
  );
  await expect(row).toBeVisible();
  // The button's name is the catalog's decline label; match it up to the kid's name.
  const declinePrefix = t('decline_label', { kid: '\u0000', amount: '' }).split('\u0000')[0] ?? '';
  await press(row.getByRole('button', { name: declinePrefix.trim() }), phone, page);
  const dialog = openDialog(page);
  await expect(dialog).toBeVisible();
  await expectNormalizedText(dialog, money(wrong.amount_agorot, lang));
  await dialog.getByRole('textbox', { name: t('decline_reason'), exact: false }).fill(reason);
  await expectPageBasics(page, lang, phone);
  await press(dialog.getByRole('button', { name: t('decline_confirm'), exact: true }), phone, page);
  await expect(page.getByText(t('declined_notice'), { exact: true })).toBeVisible();
  const declined = (await requestsOf(asker.kidApi, asker.kidId)).find((request) => request.id === wrong.id);
  expect(declined?.status).toBe('declined');
  expect(declined?.decline_reason).toBe(reason);

  // The kid sees it declined with the reason, then asks again with another amount from the form.
  await signInAs(page, asker.username, SETTLED_PASSWORD);
  await page.goto('/rewards');
  const mine = page.getByRole('region', { name: kidWords('my_heading'), exact: true });
  await expectNormalizedText(mine, kidWords('status_declined'));
  await expectNormalizedText(mine, reason);
  await expectPageBasics(page, accounts.kid.lang, phone);

  const right = 2000;
  await page.goto(`/plans/${asker.planId}/ask`);
  await page.getByRole('textbox', { name: kidWords('amount_label'), exact: true }).fill(shekels(right));
  await expectPageBasics(page, accounts.kid.lang, phone);
  await sendRequest(page, accounts.kid.lang, phone);
  await expect(page).toHaveURL(new RegExp(`/plans/${asker.planId}$`));
  const again = (await requestsOf(asker.kidApi, asker.kidId)).find((request) => request.status === 'pending');
  expect(again?.amount_agorot).toBe(right);

  // The parent approves the new one; the balance is the new amount only.
  await signInAs(page, accounts.parent.username, accounts.parent.password);
  if (!again) throw new Error('the second request was not made');
  await approveFromOverview(page, parentApi, asker, again, lang, phone);
  expect((await planSummary(parentApi, asker.planId)).balance_agorot).toBe(balanceBefore + right);
});

test('a kid cancels a waiting request and the parent no longer sees it', async ({
  page,
  accounts,
  parentApi,
  phone,
}) => {
  const lang = accounts.kid.lang;
  const t = translator(kidRequestsMessages, lang);
  const asker = await newAsker(parentApi, 'cancel', lang, disposables);
  const request = await askVia(asker.kidApi, asker.planId, 800);

  await signInQuietly(page, asker.username, SETTLED_PASSWORD);
  await page.goto(`/plans/${asker.planId}`);
  const waiting = page.getByRole('list', { name: t('waiting_caption') });
  await expect(waiting).toBeVisible();
  await expectNormalizedText(waiting, money(request.amount_agorot, lang));
  await press(waiting.getByRole('button', { name: t('cancel_request'), exact: true }), phone, page);
  const dialog = openDialog(page);
  await expect(dialog).toBeVisible();
  await expectNormalizedText(dialog, money(request.amount_agorot, lang));
  await expectPageBasics(page, lang, phone);
  await press(dialog.getByRole('button', { name: t('cancel_confirm'), exact: true }), phone, page);
  await expect(waiting).toHaveCount(0);
  expect((await requestsOf(asker.kidApi, asker.kidId)).find((r) => r.id === request.id)?.status).toBe(
    'cancelled',
  );
  expect((await pendingRequests(parentApi)).map((pending) => pending.id)).not.toContain(request.id);

  await signInAs(page, accounts.parent.username, accounts.parent.password);
  await page.goto('/parent');
  await expect(page.locator('h1')).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(
    page
      .getByRole('list', {
        name: translator(parentRequestsMessages, accounts.parent.lang)('waiting_caption'),
      })
      .filter({ hasText: asker.planName }),
  ).toHaveCount(0);
  await expect(page.locator('main a[href*="/approve"]')).toHaveCount(
    (await pendingRequests(parentApi)).length,
  );
  await expectPageBasics(page, accounts.parent.lang, phone);
});

test('the form says how much can still be asked and refuses more', async ({
  page,
  accounts,
  parentApi,
  phone,
}) => {
  const lang = accounts.kid.lang;
  const t = translator(kidRequestsMessages, lang);
  const asker = await newAsker(parentApi, 'cap', lang, disposables);
  // A waiting request already uses part of the room, so the hint is net of it.
  await askVia(asker.kidApi, asker.planId, 3000);
  const options = await requestOptionsOf(asker.kidApi, asker.planId);
  expect(options.max_agorot, 'the Pocket plan has a monthly cap').not.toBeNull();
  const max = options.max_agorot ?? 0;
  expect(options.pending_agorot).toBe(3000);

  await signInQuietly(page, asker.username, SETTLED_PASSWORD);
  await page.goto(`/plans/${asker.planId}/ask`);
  await expectNormalizedText(page.locator('main'), normalize(t('max_hint', { max: money(max, lang) })));
  const amount = page.getByRole('textbox', { name: t('amount_label'), exact: true });
  // The hint ("... up to X this month") starts with the same words, so the error is matched whole.
  const overText = page.getByText(wholeText(normalize(t('amount_over', { max: money(max, lang) }))));
  const send = page.getByRole('button', { name: t('send'), exact: true });
  await amount.fill(shekels(max + 100));
  await expect(overText).toBeVisible();
  // Continue is never disabled; over the cap it lists the problem and there is nothing to send.
  await page
    .getByRole('button', { name: translator(moneyFormMessages, lang)('continue'), exact: true })
    .click();
  await expect(overText.filter({ visible: true })).toHaveCount(2);
  await expect(send).toHaveCount(0);
  await expectPageBasics(page, lang, phone);
  await amount.fill(shekels(max));
  await expect(overText).toHaveCount(0);
  await continueToReview(page, lang);
  await expect(send).toBeEnabled();
  await expectPageBasics(page, lang, phone);
  expect(await requestsOf(asker.kidApi, asker.kidId), 'nothing was sent').toHaveLength(1);
});

test('a parent sees who has not asked yet, and the name goes once the kid asks', async ({
  page,
  accounts,
  parentApi,
  phone,
}) => {
  const lang = accounts.parent.lang;
  const t = translator(parentRequestsMessages, lang);
  const asker = await newAsker(parentApi, 'silent', accounts.kid.lang, disposables);
  const silentList = () => page.getByRole('list', { name: t('hasnt_asked_caption') });
  const overviewKid = async () =>
    (
      (await (await parentApi.get('/api/v1/overview')).json()) as {
        kids: { kid_id: number; hasnt_asked: boolean }[];
      }
    ).kids.find((kid) => kid.kid_id === asker.kidId);

  await signInQuietly(page, accounts.parent.username, accounts.parent.password);
  expect((await overviewKid())?.hasnt_asked).toBe(true);
  await page.goto('/parent');
  await expect(silentList().getByText(asker.displayName, { exact: true })).toBeVisible();
  await expectPageBasics(page, lang, phone);

  await askVia(asker.kidApi, asker.planId, 700);
  expect((await overviewKid())?.hasnt_asked).toBe(false);
  await page.goto('/parent');
  await expect(page.locator('h1')).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(silentList().getByText(asker.displayName, { exact: true })).toHaveCount(0);
  await expectPageBasics(page, lang, phone);
});

test('switching requests off for one kid hides the button and the card; a request already waiting can still be approved', async ({
  page,
  accounts,
  parentApi,
  phone,
}) => {
  const lang = accounts.kid.lang;
  const reminderWords = translator(kidReminderMessages, lang);
  const t = translator(kidRequestsMessages, lang);
  const asker = await newAsker(parentApi, 'off', lang, disposables);
  const request = await askVia(asker.kidApi, asker.planId, 900);
  const original = await kidSettingsBody(parentApi, asker.kidId);
  const balanceBefore = (await planSummary(parentApi, asker.planId)).balance_agorot;

  try {
    await saveKidSettingsVia(parentApi, asker.kidId, { ...original, requests: false });
    expect((await reminderOf(asker.kidApi, asker.kidId)).show).toBe(false);
    expect((await requestOptionsOf(asker.kidApi, asker.planId)).can_ask).toBe(false);

    await signInQuietly(page, asker.username, SETTLED_PASSWORD);
    await page.goto('/');
    await expect(page.locator('h1')).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expect(page.getByTestId('kid-home-reminder')).toHaveCount(0);
    await expectPageBasics(page, lang, phone);
    await page.goto(`/plans/${asker.planId}`);
    await expect(page.locator('h1')).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('link', { name: t('ask_button'), exact: true })).toHaveCount(0);
    await expect(page.getByRole('link', { name: reminderWords('ask_button'), exact: true })).toHaveCount(0);
    await expectPageBasics(page, lang, phone);

    // A request already waiting is still the parent's to decide.
    await signInAs(page, accounts.parent.username, accounts.parent.password);
    await approveFromOverview(page, parentApi, asker, request, accounts.parent.lang, phone);
    expect((await planSummary(parentApi, asker.planId)).balance_agorot).toBe(balanceBefore + 900);
  } finally {
    await saveKidSettingsVia(parentApi, asker.kidId, original);
  }

  // Switched back on, the kid can ask again.
  expect((await requestOptionsOf(asker.kidApi, asker.planId)).can_ask).toBe(true);
  await signInAs(page, asker.username, SETTLED_PASSWORD);
  await page.goto(`/plans/${asker.planId}`);
  await expect(page.getByRole('link', { name: t('ask_button'), exact: true })).toBeVisible();
  await expectPageBasics(page, lang, phone);
});

test('a parent creates an on-time achievement and an ask-every-month challenge', async ({
  page,
  accounts,
  parentApi,
  phone,
}) => {
  const lang = accounts.parent.lang;
  const achievementWords = translator(achievementsMessages, lang);
  const challengeWords = translator(challengesMessages, lang);
  const common = translator(commonMessages, lang);
  const asker = await newAsker(parentApi, 'rewards', accounts.kid.lang, disposables);
  const project = test.info().project.name;
  const achievementName = `${lang === 'he' ? 'בקשות בזמן' : 'Asking on time'} ${project} ${runId}`;
  const challengeName = `${lang === 'he' ? 'מבקשים כל חודש' : 'Ask every month'} ${project} ${runId}`;
  const today = (await planSummary(parentApi, asker.planId)).today;
  let achievementId: number | null = null;
  let challengeId: number | null = null;

  await signInQuietly(page, accounts.parent.username, accounts.parent.password);
  try {
    await page.goto('/parent/rewards?tab=achievements');
    await press(
      page.getByRole('button', { name: achievementWords('new_achievement'), exact: true }),
      phone,
      page,
    );
    const achievement = openDialog(page);
    await expect(achievement).toBeVisible();
    await achievement
      .getByRole('textbox', { name: achievementWords('name_label'), exact: true })
      .fill(achievementName);
    await achievement.getByRole('radio', { name: achievementWords('kind_requests_on_time') }).check();
    await achievement.getByLabel(achievementWords('on_time_count_label'), { exact: true }).fill('2');
    await achievement.getByLabel(achievementWords('day_label'), { exact: true }).fill('20');
    await achievement.getByRole('textbox', { name: achievementWords('bonus_label'), exact: true }).fill('0');
    await expectPageBasics(page, lang, phone);
    await press(achievement.getByRole('button', { name: common('save'), exact: true }), phone, page);
    await expect(page.getByText(achievementWords('saved_created'), { exact: true })).toBeVisible();
    const achievements = (await (await parentApi.get('/api/v1/rewards/achievements')).json()) as {
      id: number;
      name: string;
      kind: string;
      target_count: number;
      day_of_month: number;
    }[];
    const madeAchievement = achievements.find((candidate) => candidate.name === achievementName);
    expect(madeAchievement).toMatchObject({ kind: 'requests_on_time', target_count: 2, day_of_month: 20 });
    achievementId = madeAchievement?.id ?? null;

    await page.goto('/parent/rewards?tab=challenges');
    await press(
      page.getByRole('button', { name: challengeWords('new_challenge'), exact: true }),
      phone,
      page,
    );
    const challenge = openDialog(page);
    await expect(challenge).toBeVisible();
    await challenge
      .getByRole('textbox', { name: challengeWords('field_name'), exact: true })
      .fill(challengeName);
    await challenge.getByRole('radio', { name: challengeWords('who_chosen_option') }).check();
    await challenge.getByRole('checkbox', { name: asker.displayName, exact: true }).check();
    await challenge.getByRole('radio', { name: challengeWords('kind_requests_every_month') }).check();
    await challenge.getByLabel(challengeWords('field_day'), { exact: true }).fill('20');
    await challenge.getByRole('textbox', { name: challengeWords('field_bonus'), exact: true }).fill('0');
    // A period that holds no full calendar month is refused in words.
    await challenge.getByLabel(challengeWords('field_starts'), { exact: true }).fill(today);
    await challenge.getByLabel(challengeWords('field_ends'), { exact: true }).fill(addDays(today, 10));
    await press(challenge.getByRole('button', { name: common('save'), exact: true }), phone, page);
    await expect(challenge.getByText(challengeWords('no_full_month'), { exact: true })).toBeVisible();
    await expectPageBasics(page, lang, phone);
    // Seventy days always hold a full month.
    await challenge.getByLabel(challengeWords('field_ends'), { exact: true }).fill(addDays(today, 70));
    await press(challenge.getByRole('button', { name: common('save'), exact: true }), phone, page);
    await expect(page.getByText(challengeWords('saved'), { exact: true })).toBeVisible();
    const challenges = (await (await parentApi.get('/api/v1/rewards/challenges')).json()) as {
      id: number;
      name: string;
      kind: string;
      day_of_month: number;
    }[];
    const madeChallenge = challenges.find((candidate) => candidate.name === challengeName);
    expect(madeChallenge).toMatchObject({ kind: 'requests_every_month', day_of_month: 20 });
    challengeId = madeChallenge?.id ?? null;
    await expect(page.getByRole('region', { name: challengeWords('title') })).toContainText(challengeName);
  } finally {
    if (challengeId !== null) await deleteVia(parentApi, `/api/v1/rewards/challenges/${challengeId}`);
    if (achievementId !== null) await deleteVia(parentApi, `/api/v1/rewards/achievements/${achievementId}`);
  }
});

test("the parent plan screen lists that plan's waiting request with both actions", async ({
  page,
  accounts,
  parentApi,
  phone,
}) => {
  const lang = accounts.parent.lang;
  const t = translator(parentRequestsMessages, lang);
  const asker = await newAsker(parentApi, 'plan', accounts.kid.lang, disposables);
  const request = await askVia(asker.kidApi, asker.planId, 1100, 'pocket_money', 'plan note');

  await signInQuietly(page, accounts.parent.username, accounts.parent.password);
  await page.goto(`/parent/plans/${asker.planId}`);
  const region = waitingRegion(page, t('plan_waiting_heading', { count: 1 }));
  await expect(region).toBeVisible();
  const rows = region.getByRole('listitem').filter({ hasText: 'plan note' });
  await expect(rows).toHaveCount(1);
  await expectNormalizedText(rows, money(request.amount_agorot, lang));
  await expect(approveLink(rows)).toBeVisible();
  await expect(rows.getByRole('button')).toBeVisible();
  await expectPageBasics(page, lang, phone);

  // Approving from here returns to this plan.
  await press(approveLink(rows), phone, page);
  await expect(page).toHaveURL(/\/approve/);
  const confirm = page.getByRole('button', { name: t('approve_confirm'), exact: true });
  await expect(confirm).toBeVisible();
  await expectPageBasics(page, lang, phone);
  await press(confirm, phone, page);
  await leaveReceipt(page, t('approved_title'), t('approve_back_plan'));
  await expect(page).toHaveURL(new RegExp(`/parent/plans/${asker.planId}$`));
  await expect(page.locator('h1')).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(waitingRegion(page, t('plan_waiting_heading', { count: 1 }))).toHaveCount(0);
  await expectPageBasics(page, lang, phone);
});
