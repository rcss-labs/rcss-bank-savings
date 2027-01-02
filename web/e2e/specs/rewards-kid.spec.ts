import type { APIRequestContext, Page } from '@playwright/test';
import { kidHomeStripMessages } from '@/features/kid-home-strip/messages';
import { planExtrasMessages } from '@/features/kid-plan-extras/messages';
import { kidRewardsMessages } from '@/features/kid-rewards/messages';
import { LOCALE } from '@/lib/i18n/messages';
import { rewardMessages } from '@/rewards/messages';
import { recapMessages } from '@/rewards/recapMessages';
import { expectNormalizedText, expectPageBasics, kidIdOf } from '../helpers/app';
import { money, normalize, shortDate } from '../helpers/checks';
import { expect, test } from '../helpers/fixtures';
import {
  GOAL_PLAN_NAME,
  planEntries,
  planNamed,
  REACHABLE_GOAL_PLAN_NAME,
  translator,
} from '../helpers/parent';
import {
  createAchievementVia,
  deleteVia,
  grantAchievementVia,
  kidRewards,
  recapsOf,
  rowWith,
  seededStreakAward,
  streakRuleName,
} from '../helpers/rewards';
import { type Lang, makeRecapsUnseen, type ProjectAccounts } from '../seed/seed';

test.beforeEach(async ({ kidReady: _ready }) => {});

/** "November 2026" the way the recap dialog titles a month. */
const monthTitle = (month: string, lang: Lang): string =>
  new Intl.DateTimeFormat(LOCALE[lang], { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    Date.parse(month),
  );

test.describe('the monthly recap', () => {
  test.use({ showRecaps: true });

  test('@smoke the first visit after a month closed shows the recap once', async ({
    page,
    accounts,
    kidApi,
    parentApi,
    phone,
  }) => {
    const lang = accounts.kid.lang;
    const strip = translator(kidHomeStripMessages, lang);
    const recap = translator(recapMessages, lang);
    const t = translator(kidRewardsMessages, lang);
    const kidId = await kidIdOf(parentApi, accounts.kid.username);
    // The WebKit smoke run shares the phone-he kid, whose recaps the Chromium run already dismissed.
    if ((await recapsOf(kidApi, kidId)).every((candidate) => candidate.seen)) makeRecapsUnseen(kidId);
    const unseen = (await recapsOf(kidApi, kidId)).filter((candidate) => !candidate.seen);
    expect(unseen.length, 'the seed leaves closed months with unseen recaps').toBeGreaterThan(0);
    const newest = [...unseen].sort((a, b) => b.month.localeCompare(a.month))[0];
    if (!newest) throw new Error('no unseen recap');

    await page.goto('/');
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { level: 2 })).toHaveText(
      strip('recap_title', { month: monthTitle(newest.month, lang) }),
    );
    await expect(dialog).toContainText(recap('recap_intro'));
    await expectDirectionAndTargets(page, lang, phone);

    const gotIt = dialog.getByRole('button', { name: strip('recap_got_it'), exact: true });
    if (phone) await gotIt.tap();
    else await gotIt.click();
    await expect(dialog).toHaveCount(0);
    await expect
      .poll(async () => (await recapsOf(kidApi, kidId)).filter((candidate) => !candidate.seen).length, {
        message: 'dismissing the recap marks it seen',
      })
      .toBe(0);

    await page.reload();
    await expect(page.locator('h1')).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // It is still there in the list of past recaps, and opening it from there marks nothing.
    await page.goto('/rewards');
    const opener = page.getByRole('button', {
      name: t('recap_open_named', { month: monthTitle(newest.month, lang) }),
      exact: true,
    });
    await expect(opener).toBeVisible();
    await opener.scrollIntoViewIfNeeded();
    await expectPageBasics(page, lang, phone);
  });
});

/** Direction, sideways scroll and (on phones) touch targets, for a page with a dialog open. */
async function expectDirectionAndTargets(page: Page, lang: Lang, phone: boolean): Promise<void> {
  await expect(page.locator('html')).toHaveAttribute('dir', lang === 'he' ? 'rtl' : 'ltr');
  const widths = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(widths.scroll).toBeLessThanOrEqual(widths.client);
  if (phone) {
    const small = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('dialog[open] button, dialog[open] a')]
        .filter((element) => element.checkVisibility())
        .map((element) => ({ box: element.getBoundingClientRect(), label: element.textContent ?? '' }))
        .filter(({ box }) => box.width < 43.5 || box.height < 43.5)
        .map(({ box, label }) => `${label.trim()} ${Math.round(box.width)}x${Math.round(box.height)}`),
    );
    expect(small, 'dialog controls smaller than 44 px').toEqual([]);
  }
}

test('the rewards screen shows the streak with months in a row and what this month still needs', async ({
  page,
  accounts,
  kidApi,
  parentApi,
  phone,
}) => {
  const lang = accounts.kid.lang;
  const t = translator(rewardMessages, lang);
  const kidId = await kidIdOf(parentApi, accounts.kid.username);
  const rewards = await kidRewards(kidApi, kidId);
  const name = streakRuleName(accounts.kid.username, lang);
  const streak = rewards.streaks.find((candidate) => candidate.name === name);
  if (!streak) throw new Error(`the kid's rewards hold no streak named ${name}`);
  expect(streak.run, 'the seeded months leave a run of 2').toBe(2);

  await page.goto('/rewards');
  const card = page.getByRole('article').filter({ has: page.getByRole('heading', { name, exact: true }) });
  await expect(card).toBeVisible();
  await expectNormalizedText(
    card,
    t('streak_sentence', {
      run: streak.run,
      months: t('months_count', { count: streak.months }),
      amount: money(streak.amount_agorot, lang),
    }),
  );
  await expectNormalizedText(card, t('streak_so_far', { soFar: money(streak.month_so_far_agorot, lang) }));
  const stillNeeds =
    streak.needed_agorot <= 0
      ? t('streak_counts')
      : t(streak.run === 0 ? 'streak_needed_first' : 'streak_needed', {
          needed: money(streak.needed_agorot, lang),
        });
  await expectNormalizedText(card, stillNeeds);
  // One mark per month of the rule: the counted ones are named in words for people who cannot see the shapes.
  await expect(card.getByRole('listitem')).toHaveCount(streak.months);
  // The first `run` marks are counted and the rest are not, so the counted ones add up to the run.
  for (let month = 1; month <= streak.months; month += 1) {
    await expect(card.getByText(t('mark_counted', { n: month }))).toHaveCount(month <= streak.run ? 1 : 0);
  }
  await expectPageBasics(page, lang, phone);
});

test('the plan screen says what the money earned by itself, and the Home strip points to the rewards', async ({
  page,
  accounts,
  kidApi,
  parentApi,
  phone,
}) => {
  const lang = accounts.kid.lang;
  const t = translator(planExtrasMessages, lang);
  const strip = translator(kidHomeStripMessages, lang);
  const kidId = await kidIdOf(parentApi, accounts.kid.username);
  const goal = await planNamed(parentApi, kidId, GOAL_PLAN_NAME[lang]);
  const response = await kidApi.get(`/api/v1/kids/${kidId}/earnings`);
  expect(response.ok(), `earnings answered ${response.status()}`).toBe(true);
  const earnings = (await response.json()) as {
    interest_this_month: number;
    plans: {
      plan_id: number;
      interest_this_month: number;
      interest_total: number;
      interest_on_interest_total: number;
    }[];
  };
  const row = earnings.plans.find((candidate) => candidate.plan_id === goal.id);
  if (!row) throw new Error('the goal plan has no earnings row');
  expect(row.interest_total, 'the seeded months credited interest').toBeGreaterThan(0);

  await page.goto(`/plans/${goal.id}`);
  const card = page.getByRole('region', { name: t('earnings_title'), exact: true });
  await expect(card).toBeVisible();
  const figureOf = (label: string) => card.getByText(label, { exact: true }).locator('..');
  await expectNormalizedText(figureOf(t('earnings_month')), money(row.interest_this_month, lang));
  await expectNormalizedText(figureOf(t('earnings_total')), money(row.interest_total, lang));
  await expectNormalizedText(
    figureOf(t('earnings_on_interest')),
    money(row.interest_on_interest_total, lang),
  );
  await expectPageBasics(page, lang, phone);

  // Home carries a short strip of the same, with the way to the whole screen.
  await page.goto('/');
  const home = page.getByRole('region', { name: strip('strip_heading'), exact: true });
  await expect(home).toBeVisible();
  await expectNormalizedText(home, streakRuleName(accounts.kid.username, lang));
  if (earnings.interest_this_month > 0) {
    await expectNormalizedText(
      home,
      `${strip('strip_interest')}: ${money(earnings.interest_this_month, lang)}`,
    );
  }
  await expectPageBasics(page, lang, phone);
  await home.getByRole('link', { name: strip('strip_all'), exact: true }).click();
  await expect(page).toHaveURL(/\/rewards$/);
});

test('a bonus waiting for a parent is shown as waiting', async ({
  page,
  accounts,
  kidApi,
  parentApi,
  phone,
}) => {
  const lang = accounts.kid.lang;
  const t = translator(rewardMessages, lang);
  const kidId = await kidIdOf(parentApi, accounts.kid.username);
  const award = await seededStreakAward(parentApi, kidId, accounts.kid.username, lang);
  expect(award.status, 'the default monthly limit of 0 holds the bonus back').toBe('waiting');
  const shown = (await kidRewards(kidApi, kidId)).awards.find((candidate) => candidate.id === award.id);
  expect(shown?.bonus_status).toBe('waiting');

  await page.goto('/rewards');
  const earned = page.getByRole('region', { name: translator(kidRewardsMessages, lang)('section_earned') });
  const row = rowWith(earned, phone, award.title);
  await expect(row).toBeVisible();
  await expectNormalizedText(row, t('bonus_waiting'));
  await expectNormalizedText(row, money(award.bonus_agorot, lang));
  await expectPageBasics(page, lang, phone);
});

type ForecastScope = {
  page: Page;
  accounts: ProjectAccounts;
  kidApi: APIRequestContext;
  parentApi: APIRequestContext;
  phone: boolean;
};

type Forecast = {
  goal_amount: number;
  average_monthly_deposit: number;
  already_reached: boolean;
  reach_date: string | null;
  extra: number;
  days_sooner: number;
  reachable_before_end: boolean;
  monthly_needed: number | null;
  window_months: number;
  matures_on: string;
};

/** Which of the card's three stories the seed is built to tell on a plan. */
type Branch = 'reachable' | 'unreachable';

/**
 * Opens a seeded goal plan, checks the forecast the API gives is in the branch the seed was built for (so a seed
 * that drifts fails here, not as a vague text mismatch) and checks the card says what the API says.
 */
async function expectForecastCard(
  { page, accounts, kidApi, parentApi, phone }: ForecastScope,
  planName: string,
  branch: Branch,
): Promise<void> {
  const lang = accounts.kid.lang;
  const t = translator(planExtrasMessages, lang);
  const kidId = await kidIdOf(parentApi, accounts.kid.username);
  const goal = await planNamed(parentApi, kidId, planName);
  const response = await kidApi.get(`/api/v1/plans/${goal.id}/forecast`);
  expect(response.ok(), `forecast answered ${response.status()}`).toBe(true);
  const forecast = (await response.json()) as Forecast;
  expect(forecast.already_reached, 'the seeded goal is not reached yet').toBe(false);
  expect(forecast.reachable_before_end, `the seed is built so the ${planName} plan is ${branch}`).toBe(
    branch === 'reachable',
  );

  await page.goto(`/plans/${goal.id}`);
  const card = page.getByRole('region', { name: t('forecast_title'), exact: true });
  await expect(card).toBeVisible();
  const endDate = shortDate(forecast.matures_on, lang);
  if (branch === 'reachable') {
    if (!forecast.reach_date) throw new Error('a reachable forecast carries a reach date');
    await expectNormalizedText(
      card,
      t('forecast_pace', {
        average: money(forecast.average_monthly_deposit, lang),
        goal: money(forecast.goal_amount, lang),
        date: shortDate(forecast.reach_date, lang),
      }),
    );
    expect(forecast.days_sooner, 'a little more a month brings the date forward').toBeGreaterThan(0);
    const days = forecast.days_sooner;
    const time =
      days >= 14 ? t('sooner_weeks', { count: Math.round(days / 7) }) : t('sooner_days', { count: days });
    await expectNormalizedText(card, t('forecast_sooner', { extra: money(forecast.extra, lang), time }));
    await expectNormalizedText(card, endDate);
  } else {
    if (forecast.monthly_needed === null)
      throw new Error('the seeded unreachable goal can be reached with more');
    // The seeded saving pace does not reach the goal before the plan ends: the card names the end date and the
    // monthly amount that would.
    await expectNormalizedText(card, t('forecast_unreachable', { date: endDate }));
    await expectNormalizedText(card, t('forecast_needed', { needed: money(forecast.monthly_needed, lang) }));
  }
  await expect(card.getByText(t('forecast_estimate'), { exact: true })).toBeVisible();
  await expectPageBasics(page, lang, phone);
}

test('the forecast on a goal out of reach names the end date and what would do', async ({
  page,
  accounts,
  kidApi,
  parentApi,
  phone,
}) => {
  const scope = { page, accounts, kidApi, parentApi, phone };
  await expectForecastCard(scope, GOAL_PLAN_NAME[accounts.kid.lang], 'unreachable');
});

test('the forecast on a goal within reach names a date and what a little more would do', async ({
  page,
  accounts,
  kidApi,
  parentApi,
  phone,
}) => {
  const scope = { page, accounts, kidApi, parentApi, phone };
  await expectForecastCard(scope, REACHABLE_GOAL_PLAN_NAME[accounts.kid.lang], 'reachable');
});

test('@smoke the simulator redraws when a slider moves and saves nothing', async ({
  page,
  accounts,
  kidApi,
  parentApi,
  phone,
}) => {
  const lang = accounts.kid.lang;
  const t = translator(planExtrasMessages, lang);
  const kidId = await kidIdOf(parentApi, accounts.kid.username);
  const goal = await planNamed(parentApi, kidId, GOAL_PLAN_NAME[lang]);
  const entriesBefore = (await planEntries(parentApi, goal.id)).length;
  const requests: { method: string; url: string }[] = [];
  page.on('request', (request) => requests.push({ method: request.method(), url: request.url() }));

  await page.goto(`/plans/${goal.id}`);
  const card = page.getByRole('region', { name: t('sim_title'), exact: true });
  await expect(card).toBeVisible();
  const deposit = card.getByRole('slider', { name: t('sim_deposit_label'), exact: true });
  const months = card.getByRole('slider', { name: t('sim_months_label'), exact: true });
  await expect(card.getByRole('textbox', { name: t('sim_deposit_exact'), exact: true })).toBeVisible();
  await expect(card.getByRole('spinbutton', { name: t('sim_months_exact'), exact: true })).toBeVisible();
  // biome-ignore lint/performance/useDomNodeTextContent: the visible (rendered) text is what is asserted, hidden nodes must not count
  const resultOf = async () => normalize(await card.locator('p[aria-busy]').innerText());
  // The line under the sliders and the totals below it are drawn from the same answer.
  await expect(card.locator('p[aria-busy="false"]'), 'the first answer is drawn').toBeVisible();
  await expect(card.locator('[aria-busy="true"]')).toHaveCount(0);
  const before = await resultOf();

  const moveToTheEnds = async () => {
    if (phone) {
      // A tap near the far end and then near the near end of each track, as a thumb would.
      for (const slider of [deposit, months]) {
        const box = await slider.boundingBox();
        if (!box) throw new Error('a slider has no box');
        const start = await slider.inputValue();
        await slider.tap({ position: { x: box.width * 0.95, y: box.height / 2 } });
        if ((await slider.inputValue()) === start) {
          await slider.tap({ position: { x: box.width * 0.05, y: box.height / 2 } });
        }
        expect(await slider.inputValue(), 'a tap moved the slider').not.toBe(start);
      }
    } else {
      await deposit.focus();
      await page.keyboard.press('End');
      await months.focus();
      await page.keyboard.press('Home');
    }
  };
  await moveToTheEnds();

  // The line under the sliders follows the position, and it is the API's own answer for that position.
  const depositAgorot = Number(await deposit.inputValue()) * 100;
  const monthsChosen = Number(await months.inputValue());
  const answer = await kidApi.get(
    `/api/v1/plans/${goal.id}/simulation?monthly_deposit_agorot=${depositAgorot}&months=${monthsChosen}`,
  );
  expect(answer.ok(), `simulation answered ${answer.status()}`).toBe(true);
  const simulation = (await answer.json()) as { final_balance: number; deposits_added: number };
  await expectNormalizedText(card, t('sim_result_final', { amount: money(simulation.final_balance, lang) }));
  expect(await resultOf()).not.toBe(before);
  await expectPageBasics(page, lang, phone);

  // Nothing was saved, and the page only ever read.
  expect(await planEntries(parentApi, goal.id)).toHaveLength(entriesBefore);
  const writes = requests.filter((request) => request.method !== 'GET');
  expect(writes, 'requests that were not reads').toEqual([]);
});

test('a hidden achievement is nowhere on the kid screens until a parent awards it', async ({
  page,
  accounts,
  parentApi,
  phone,
}) => {
  const lang = accounts.kid.lang;
  const kidId = await kidIdOf(parentApi, accounts.kid.username);
  const name = `${lang === 'he' ? 'הישג סודי' : 'Secret feat'} ${accounts.kid.username}`;
  const goal = await planNamed(parentApi, kidId, GOAL_PLAN_NAME[lang]);
  const screens = ['/', '/rewards', `/plans/${goal.id}`];
  const achievement = await createAchievementVia(parentApi, { name, icon: 'crown', hidden: true });
  try {
    for (const path of screens) {
      await page.goto(path);
      await expect(page.locator('h1')).toBeVisible();
      await page.waitForLoadState('networkidle');
      await expectPageBasics(page, lang, phone);
      // biome-ignore lint/performance/useDomNodeTextContent: the visible (rendered) text is what is asserted, hidden nodes must not count
      expect(normalize(await page.locator('body').innerText()), `${path} before the award`).not.toContain(
        name,
      );
    }
    await grantAchievementVia(parentApi, achievement.id, kidId);
    await page.goto('/rewards');
    await expect(page.locator('main')).toContainText(name);
    await expectPageBasics(page, lang, phone);
  } finally {
    // What was earned stays visible after the achievement is retired, so the kid keeps it.
    await deleteVia(parentApi, `/api/v1/rewards/achievements/${achievement.id}`);
  }
});
