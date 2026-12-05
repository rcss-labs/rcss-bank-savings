import type { Locator, Page } from '@playwright/test';
import { kidReminderMessages } from '@/features/kid-reminder/messages';
import { kidRequestsMessages } from '@/features/kid-requests/messages';
import {
  expectNormalizedText,
  expectPageBasics,
  type HomePlanFacts,
  homeOf,
  kidIdOf,
  readPlan,
} from '../helpers/app';
import { money, normalize, shortDate } from '../helpers/checks';
import { expect, test } from '../helpers/fixtures';
import { translator } from '../helpers/parent';
import type { Lang } from '../seed/seed';

const TEXT = {
  he: {
    homeTitle: 'החיסכון שלי',
    totalSaved: 'סך הכול נחסך',
    interestEarned: 'הכסף שלי הרוויח לבד',
    left: 'נשאר',
    goalProgress: 'התקדמות למטרה',
    readyToCollect: 'הכסף מוכן לאיסוף',
    statusMatured: 'מוכנה לאיסוף',
    maturedHint: 'התוכנית הסתיימה והכסף מוכן לאיסוף.',
    planInterest: 'ריבית בסך הכול',
    ending: 'אם התוכנית הייתה מסתיימת היום',
    receive: 'הסכום שיגיע אליך',
    termsTitle: 'התנאים בקצרה',
    taxSentence: 'מס של 25% על הרווח',
    penaltySentence: 'משיכה מוקדמת עולה בריבית של 3 החודשים האחרונים',
    bonusRate: '79.59% בשנה עד',
    thenBase: 'ואחר כך 4% בשנה',
    entriesCaption: 'הרשומות של התוכנית, מהחדשה לישנה',
    kindDeposit: 'הפקדה',
    sourcePocket: 'דמי כיס',
    selectedPoint: 'נקודה נבחרת',
    colDate: 'תאריך',
    colAmount: 'סכום',
    colNote: 'הערה',
    goalPlan: 'חיסכון לאופניים',
    oldPlan: 'החיסכון מהשנה שעברה',
  },
  en: {
    homeTitle: 'My savings',
    totalSaved: 'Total saved',
    interestEarned: 'Your money earned by itself',
    left: 'Left',
    goalProgress: 'Progress to the goal',
    readyToCollect: 'Ready to collect',
    statusMatured: 'Ready to collect',
    maturedHint: 'The plan has ended and the money is ready to collect.',
    planInterest: 'Interest in total',
    ending: 'If the plan ended today',
    receive: 'You would receive',
    termsTitle: 'The terms in plain words',
    taxSentence: 'Tax of 25% on profit',
    penaltySentence: 'Leaving early costs the last 3 months of interest',
    bonusRate: '79.59% a year until',
    thenBase: 'then 4% a year',
    entriesCaption: 'Plan entries, newest first',
    kindDeposit: 'Deposit',
    sourcePocket: 'Pocket money',
    selectedPoint: 'Selected point',
    colDate: 'Date',
    colAmount: 'Amount',
    colNote: 'Note',
    goalPlan: 'Bike savings',
    oldPlan: "Last year's savings",
  },
} as const;

type Entry = { kind: string; amount_agorot: number; effective_date: string; note: string };
type Summary = {
  balance_agorot: number;
  interest_earned_agorot: number;
  net_if_ended_today_agorot: number;
  goal_remaining_agorot: number | null;
};
type Series = {
  history: { date: string; balance: number }[];
  projection: { date: string; balance: number }[];
};

/** The kid's home figures and the two plans the seed gave every kid a story with. */
async function kidFacts(parentApi: Parameters<typeof kidIdOf>[0], username: string, lang: Lang) {
  const home = await homeOf(parentApi, await kidIdOf(parentApi, username));
  const goal = home.plans.find((plan) => plan.name === TEXT[lang].goalPlan);
  const matured = home.plans.find((plan) => plan.name === TEXT[lang].oldPlan);
  if (!goal || !matured)
    throw new Error('the seeded goal plan and matured plan are missing from the kid home');
  return { home, goal, matured };
}

const planCard = (page: Page, plan: HomePlanFacts): Locator =>
  page.locator(`a[href="/plans/${plan.plan_id}"]`);

/** The figure sitting next to a label in a stat block. */
const statNear = (page: Page, label: string): Locator => page.getByText(label, { exact: true }).locator('..');

test.beforeEach(async ({ kidReady: _ready }) => {});

/** The plan's growth chart: the first chart on the screen (the what-if simulator draws its own below it, with sliders of its own). */
const chartOf = (page: Page): Locator => page.locator('main div[role="slider"]').first();

test('@smoke home shows the totals and a card for each plan', async ({
  page,
  accounts,
  parentApi,
  phone,
}) => {
  const lang = accounts.kid.lang;
  const { home } = await kidFacts(parentApi, accounts.kid.username, lang);
  await page.goto('/');
  await expect(page.locator('h1')).toHaveText(TEXT[lang].homeTitle);

  await expectNormalizedText(statNear(page, TEXT[lang].totalSaved), money(home.total_saved, lang));
  await expectNormalizedText(
    statNear(page, TEXT[lang].interestEarned),
    money(home.total_interest_earned, lang),
  );

  // The seed gives each kid four plans: the goal plan, the camera goal plan, the matured plan and the long-named Gift plan.
  expect(home.plans.length).toBe(4);
  await expect(page.locator('main a[href^="/plans/"]')).toHaveCount(home.plans.length);
  for (const plan of home.plans) {
    await expectNormalizedText(planCard(page, plan), plan.name);
    await expectNormalizedText(planCard(page, plan), money(plan.balance, lang));
  }
  await expectPageBasics(page, lang, phone);
});

test('the goal plan shows progress and the amount left', async ({ page, accounts, parentApi, phone }) => {
  const lang = accounts.kid.lang;
  const { goal } = await kidFacts(parentApi, accounts.kid.username, lang);
  const summary = await readPlan<Summary>(parentApi, goal.plan_id, 'summary');
  expect(goal.goal_amount).toBe(90000);
  expect(goal.goal_remaining).toBe(90000 - summary.balance_agorot);

  await page.goto('/');
  const card = planCard(page, goal);
  const bar = card.getByRole('progressbar');
  await expect(bar).toHaveAttribute('aria-valuenow', String(goal.balance));
  await expect(bar).toHaveAttribute('aria-valuemax', '90000');
  await expectNormalizedText(card, `${TEXT[lang].left} ${money(goal.goal_remaining ?? 0, lang)}`);
  await expectPageBasics(page, lang, phone);

  await card.click();
  await expect(page).toHaveURL(new RegExp(`/plans/${goal.plan_id}$`));
  const progress = page.locator('main').getByRole('progressbar');
  await expect(progress).toHaveAttribute('aria-valuenow', String(summary.balance_agorot));
  await expectNormalizedText(page.locator('main'), `${TEXT[lang].goalProgress}`);
  await expectNormalizedText(page.locator('main'), `${money(goal.goal_remaining ?? 0, lang)}`);
  await expectPageBasics(page, lang, phone);
});

test('the matured plan says ready to collect', async ({ page, accounts, parentApi, phone }) => {
  const lang = accounts.kid.lang;
  const { matured } = await kidFacts(parentApi, accounts.kid.username, lang);
  expect(matured.status).toBe('matured');

  await page.goto('/');
  await expectNormalizedText(planCard(page, matured), TEXT[lang].readyToCollect);
  await expectPageBasics(page, lang, phone);

  await planCard(page, matured).click();
  await expect(page).toHaveURL(new RegExp(`/plans/${matured.plan_id}$`));
  await expect(page.locator('main')).toContainText(TEXT[lang].maturedHint);
  await expect(page.locator('main').getByText(TEXT[lang].statusMatured, { exact: true })).toBeVisible();
  await expectPageBasics(page, lang, phone);
});

test('the plan screen states the terms in words, the interest earned and the after-tax amount', async ({
  page,
  accounts,
  parentApi,
  phone,
}) => {
  const lang = accounts.kid.lang;
  const t = TEXT[lang];
  const { goal } = await kidFacts(parentApi, accounts.kid.username, lang);
  const summary = await readPlan<Summary>(parentApi, goal.plan_id, 'summary');
  const taxPaid = summary.balance_agorot - summary.net_if_ended_today_agorot;
  expect(summary.interest_earned_agorot).toBeGreaterThan(0);
  expect(taxPaid).toBeGreaterThan(0);

  await page.goto(`/plans/${goal.plan_id}`);
  const main = page.locator('main');
  await expectNormalizedText(main, t.termsTitle);
  const terms = main.locator('section, div').filter({ hasText: t.termsTitle }).last();
  await expectNormalizedText(terms, t.bonusRate);
  await expectNormalizedText(terms, t.thenBase);
  await expectNormalizedText(terms, t.penaltySentence);
  await expectNormalizedText(terms, t.taxSentence);

  await expectNormalizedText(statNear(page, t.planInterest), money(summary.interest_earned_agorot, lang));
  const ending = main.locator('div').filter({ hasText: t.ending }).last();
  await expectNormalizedText(ending, `${t.receive}`);
  await expectNormalizedText(ending, money(summary.net_if_ended_today_agorot, lang));
  await expectNormalizedText(ending, money(-taxPaid, lang, true));
  await expectPageBasics(page, lang, phone);
});

test('@smoke the chart can be inspected by tap', async ({ page, accounts, parentApi, phone }) => {
  const lang = accounts.kid.lang;
  const { goal } = await kidFacts(parentApi, accounts.kid.username, lang);
  const series = await readPlan<Series>(parentApi, goal.plan_id, 'series');
  await page.goto(`/plans/${goal.plan_id}`);

  const plot = chartOf(page);
  await plot.scrollIntoViewIfNeeded();
  const box = await plot.boundingBox();
  if (!box) throw new Error('the chart has no box');
  const target = { x: box.width * 0.55, y: box.height * 0.5 };
  if (phone) await plot.locator('svg').tap({ position: target });
  else await plot.locator('svg').click({ position: target });

  await expectSelectedPointMatchesSeries(page, lang, series);
  await expectPageBasics(page, lang, phone);
});

test('the chart can be inspected by keyboard', async ({ page, accounts, parentApi, phone }) => {
  test.skip(phone, 'the keyboard half is for the desktop projects');
  const lang = accounts.kid.lang;
  const { goal } = await kidFacts(parentApi, accounts.kid.username, lang);
  const series = await readPlan<Series>(parentApi, goal.plan_id, 'series');
  await page.goto(`/plans/${goal.plan_id}`);

  const plot = chartOf(page);
  await plot.focus();
  const before = await plot.getAttribute('aria-valuenow');
  await page.keyboard.press('ArrowLeft');
  await expect(plot).not.toHaveAttribute('aria-valuenow', before ?? '');
  await expectSelectedPointMatchesSeries(page, lang, series);

  const earlier = await page.getByTestId('chart-readout').first().textContent();
  await page.keyboard.press('Home');
  await expect(plot).toHaveAttribute('aria-valuenow', '0');
  const first = series.history[0];
  if (!first) throw new Error('the series has no history');
  await expectNormalizedText(page.getByTestId('chart-readout').first(), shortDate(first.date, lang));
  await expectNormalizedText(page.getByTestId('chart-readout').first(), money(first.balance, lang));
  expect(normalize((await page.getByTestId('chart-readout').first().textContent()) ?? '')).not.toBe(
    normalize(earlier ?? ''),
  );
  await expectPageBasics(page, lang, phone);
});

/** The read-out names a date and a balance, and the pair is one of the API's own points. */
async function expectSelectedPointMatchesSeries(page: Page, lang: Lang, series: Series): Promise<void> {
  const readout = page.getByTestId('chart-readout').first();
  await expect(readout).toContainText(TEXT[lang].selectedPoint);
  const text = normalize((await readout.textContent()) ?? '');
  const dateText = /\d{1,2}[./]\d{1,2}[./]\d{4}/.exec(text)?.[0];
  expect(dateText, `a date in "${text}"`).toBeDefined();
  const point = [...series.history, ...series.projection].find(
    (candidate) => shortDate(candidate.date, lang) === dateText,
  );
  expect(point, `a series point dated ${dateText}`).toBeDefined();
  expect(text).toContain(money(point?.balance ?? -1, lang));
}

test('the entries list shows date, kind, amount and note for every entry', async ({
  page,
  accounts,
  parentApi,
  phone,
}) => {
  const lang = accounts.kid.lang;
  const t = TEXT[lang];
  const { goal } = await kidFacts(parentApi, accounts.kid.username, lang);
  const entries = await readPlan<Entry[]>(parentApi, goal.plan_id, 'entries');
  await page.goto(`/plans/${goal.plan_id}`);

  const section = page.locator('section[aria-labelledby="entries-heading"]');
  const rows = phone ? section.getByRole('listitem') : section.locator('tbody tr');
  await expect(rows).toHaveCount(entries.length);

  const deposit = entries.find((entry) => entry.kind === 'deposit' && entry.note !== '');
  if (!deposit) throw new Error('the seeded goal plan has no deposit with a note');
  const row = rows
    .filter({ hasText: deposit.note })
    .filter({ hasText: shortDate(deposit.effective_date, lang) })
    .first();
  await expect(row).toBeVisible();
  for (const expected of [
    shortDate(deposit.effective_date, lang),
    t.kindDeposit,
    money(deposit.amount_agorot, lang, true),
    deposit.note,
  ]) {
    await expectNormalizedText(row, expected);
  }
  if (phone) {
    // The phone layout is a card per entry: nothing is dropped, every column keeps its caption.
    for (const caption of [t.colDate, t.colAmount, t.colNote]) {
      await expect(row.getByText(caption, { exact: true })).toBeVisible();
    }
    // The kind is the card's own heading rather than a captioned pair.
    await expect(row.getByRole('heading')).toContainText(t.kindDeposit);
  } else {
    await expect(section.getByRole('columnheader')).toHaveCount(4);
  }
  await expect(section.getByRole(phone ? 'list' : 'table', { name: t.entriesCaption })).toBeVisible();
  await expectPageBasics(page, lang, phone);
});

test('a kid sees no control that changes money', async ({ page, accounts, parentApi, phone }) => {
  const lang = accounts.kid.lang;
  const { goal } = await kidFacts(parentApi, accounts.kid.username, lang);
  const reminderWords = translator(kidReminderMessages, lang);
  const kidRequestsWords = translator(kidRequestsMessages, lang);
  const allowed = [
    reminderWords('ask_button'),
    kidRequestsWords('ask_button'),
    kidRequestsWords('cancel_request'),
    kidRequestsWords('cancel_confirm'),
  ];
  const forbidden =
    /\b(deposit|withdraw|withdrawal|pay ?out|move|roll ?over|reverse|open)\b|הפקד|משיכ|פדיון|העבר|ביטול|פתיח|פתח/i;
  for (const path of ['/', `/plans/${goal.plan_id}`, '/rewards']) {
    await page.goto(path);
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator('main a, main button').first()).toBeVisible();
    const names = await page
      .locator('main a, main button, nav a, nav button, [role="button"]')
      .evaluateAll((elements) =>
        elements.map((element) => (element.getAttribute('aria-label') ?? element.textContent ?? '').trim()),
      );
    expect(names.length).toBeGreaterThan(0);
    // The only controls that name a deposit or a cancellation are the four that ask a parent or take the ask back;
    // none of them moves money (a parent still has to approve).
    expect(
      names.filter((name) => forbidden.test(name) && !allowed.includes(name)),
      `controls on ${path} (${lang})`,
    ).toEqual([]);
    await expectPageBasics(page, lang, phone);
  }
});
