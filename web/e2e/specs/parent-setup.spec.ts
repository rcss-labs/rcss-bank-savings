import type { Page } from '@playwright/test';
import { changePasswordMessages } from '@/features/change-password/messages';
import { kidHomeMessages } from '@/features/kid-home/messages';
import { openPlanMessages } from '@/features/parent-open-plan/messages';
import { peopleMessages } from '@/features/parent-people/messages';
import { parentPlanMessages } from '@/features/parent-plan/messages';
import { planTypesMessages } from '@/features/parent-plan-types/messages';
import { securityMessages } from '@/features/parent-security/messages';
import { errors } from '@/lib/i18n/errors';
import { terms } from '@/lib/i18n/terms';
import { expectNormalizedText, expectPageBasics, kidIdOf, signInQuietly } from '../helpers/app';
import { shortDate } from '../helpers/checks';
import { expect, test } from '../helpers/fixtures';
import { createKid, TEMPORARY_PASSWORD, translator } from '../helpers/parent';

test.beforeEach(async ({ page, accounts }) => {
  await signInQuietly(page, accounts.parent.username, accounts.parent.password);
});

/** A signed-out browser for the next person: the parent's cookie is dropped. */
async function leaveAsParent(page: Page): Promise<void> {
  await page.context().clearCookies();
}

test('adds a kid, who then has to choose a password', async ({ page, accounts, parentApi, phone }) => {
  const lang = accounts.parent.lang;
  const people = translator(peopleMessages, lang);
  const username = `added-${test.info().project.name}`;
  const displayName = `Kid ${test.info().project.name}`;

  await page.goto('/parent/people');
  await page.getByRole('button', { name: people('add_person'), exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: people('username'), exact: true }).fill(username);
  await dialog.getByRole('textbox', { name: people('display_name'), exact: true }).fill(displayName);
  await dialog
    .getByRole('textbox', { name: people('temporary_password'), exact: true })
    .fill(TEMPORARY_PASSWORD);
  await dialog.getByRole('button', { name: people('add_submit'), exact: true }).click();
  await expect(dialog).toBeHidden();

  const kidId = await kidIdOf(parentApi, username);
  const row = page.locator(`a[href="/parent/kids/${kidId}"]`);
  await expect(row).toBeVisible();
  await expect(page.locator('main')).toContainText(people('must_choose'));
  await expectPageBasics(page, lang, phone);

  // The new kid's language is the bank's default until a parent changes it, so read what the account says.
  const created = (await (await parentApi.get('/api/v1/users')).json()) as {
    id: number;
    language: 'he' | 'en';
  }[];
  const kidLang = created.find((user) => user.id === kidId)?.language ?? 'he';
  const forced = translator(changePasswordMessages, kidLang);
  const home = translator(kidHomeMessages, kidLang);

  await leaveAsParent(page);
  await page.goto('/sign-in');
  await page.locator('input[autocomplete="username"]').fill(username);
  await page.locator('input[autocomplete="current-password"]').fill(TEMPORARY_PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/change-password$/);
  await expect(page.locator('h1')).toHaveText(forced('title_forced'));
  await page.goto('/');
  await expect(page).toHaveURL(/\/change-password$/);

  const [newPassword, repeat] = await page.locator('input[autocomplete="new-password"]').all();
  await page.locator('input[autocomplete="current-password"]').fill(TEMPORARY_PASSWORD);
  await newPassword?.fill('sunshine42');
  await repeat?.fill('sunshine42');
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('h1')).toHaveText(home('title'));
  await expectPageBasics(page, kidLang, phone);
});

test('creates a plan type and stops offering it', async ({ page, accounts, phone }) => {
  const lang = accounts.parent.lang;
  const list = translator(planTypesMessages, lang);
  const term = translator(terms, lang);
  const openPlan = translator(openPlanMessages, lang);
  const typeName = `Type ${test.info().project.name}`;

  await page.goto('/parent/plan-types');
  await page.getByRole('link', { name: list('new_button'), exact: true }).click();
  await expect(page).toHaveURL(/\/parent\/plan-types\/new$/);
  await page.getByRole('textbox', { name: list('name_label'), exact: true }).fill(typeName);
  await page
    .getByRole('textbox', { name: list('description_label'), exact: true })
    .fill('Made by the e2e run');
  await page.getByRole('textbox', { name: term('label_base_rate_bp'), exact: true }).fill('3.5');
  await expectPageBasics(page, lang, phone);
  await page.getByRole('button', { name: list('save'), exact: true }).click();
  await expect(page).toHaveURL(/\/parent\/plan-types$/);

  // A card on a phone, a table row on a desktop.
  const card = page.locator('main li, main tr').filter({ hasText: typeName }).first();
  await expect(card).toContainText(list('offered'));
  await expectPageBasics(page, lang, phone);

  // While it is offered, the open-a-plan screen lists it.
  await page.goto('/parent/open-plan');
  await expect(page.getByRole('radio', { name: typeName })).toBeVisible();

  await page.goto('/parent/plan-types');
  await page
    .getByRole('button', { name: list('stop_offering_named', { name: typeName }), exact: true })
    .click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: list('stop_offering'), exact: true })
    .click();
  await expect(card).toContainText(list('not_offered'));
  await expect(
    page.getByRole('button', { name: list('offer_again_named', { name: typeName }), exact: true }),
  ).toBeVisible();

  await page.goto('/parent/open-plan');
  await expect(page.getByRole('radiogroup', { name: openPlan('type_legend') })).toBeVisible();
  await expect(page.getByRole('radio', { name: typeName })).toHaveCount(0);
  await expectPageBasics(page, lang, phone);
});

test('opens a plan with one adjusted term and sees the adjusted and the inherited terms on the plan', async ({
  page,
  accounts,
  parentApi,
  phone,
}) => {
  const lang = accounts.parent.lang;
  const project = test.info().project.name;
  const form = translator(openPlanMessages, lang);
  const term = translator(terms, lang);
  const plan = translator(parentPlanMessages, lang);
  const kidId = await createKid(parentApi, `adjusted-${project}`, `Adjusted ${project}`, lang);

  await page.goto(`/parent/open-plan?kid=${kidId}`);
  await page.getByRole('radio', { name: 'Pocket' }).check();
  const baseRate = page.getByRole('textbox', { name: term('label_base_rate_bp'), exact: true });
  await expect(baseRate).toHaveValue('4.00');
  await baseRate.fill('5');
  await page.getByRole('textbox', { name: form('name_label'), exact: true }).fill(`Adjusted plan ${project}`);
  await page.getByRole('textbox', { name: form('goal_name_label'), exact: true }).fill('A telescope');
  await page.getByRole('textbox', { name: form('goal_amount_label'), exact: true }).fill('300');
  await expectPageBasics(page, lang, phone);
  await page.getByRole('button', { name: form('submit'), exact: true }).click();

  await expect(page).toHaveURL(/\/parent\/plans\/\d+$/);
  const planId = Number(page.url().split('/').pop());
  const stored = (await (await parentApi.get(`/api/v1/plans/${planId}`)).json()) as {
    base_rate_bp: number;
    bonus_rate_bp: number;
    tax_rate_bp: number;
    monthly_cap_agorot: number;
    bonus_until: string;
  };
  expect(stored.base_rate_bp, 'the adjusted term').toBe(500);
  expect(stored.bonus_rate_bp, 'inherited from the type').toBe(7959);
  expect(stored.tax_rate_bp, 'inherited from the type').toBe(2500);
  expect(stored.monthly_cap_agorot, 'inherited from the type').toBe(10000);

  const main = page.locator('main');
  await expect(page.locator('h1')).toHaveText(`Adjusted plan ${project}`);
  const rate = plan('rate_bonus', { rate: '79.59%', date: shortDate(stored.bonus_until, lang), base: '5%' });
  await expectNormalizedText(main, rate);
  await expectNormalizedText(main, term('sentence_tax', { rate: '25%' }));
  await expectNormalizedText(main, term('sentence_penalty', { count: 3 }));
  await expectPageBasics(page, lang, phone);
});

test("changes the kids' password policy and sees the new rule on a kid's change-password screen", async ({
  page,
  accounts,
  parentApi,
  phone,
}) => {
  const lang = accounts.parent.lang;
  const security = translator(securityMessages, lang);
  const rules = translator(errors, lang);
  const original = (await (await parentApi.get('/api/v1/security/password-policies')).json()) as {
    role: string;
    min_length: number;
  }[];
  const kidPolicy = original.find((policy) => policy.role === 'kid');
  if (!kidPolicy) throw new Error('the bank has no kid password policy');
  const newLength = kidPolicy.min_length + 1;

  try {
    await page.goto('/parent/security');
    const kids = page.getByRole('region', { name: security('kids'), exact: true });
    const length = kids.getByRole('textbox', { name: security('min_length'), exact: true });
    await length.fill(String(newLength));
    await expect(kids.getByRole('list', { name: security('rules_title') })).toContainText(
      rules('rule_min_length', { count: newLength }),
    );
    await kids.getByRole('button', { name: security('save'), exact: true }).click();
    await expect(kids.getByText(security('saved'), { exact: true })).toBeVisible();
    await expectPageBasics(page, lang, phone);

    // The rule shows on a kid's own screen, in the kid's language.
    await leaveAsParent(page);
    await signInQuietly(page, accounts.kid.username, accounts.kid.password);
    await page.goto('/change-password');
    const kidRules = translator(errors, accounts.kid.lang);
    await expect(
      page.getByRole('listitem').filter({ hasText: kidRules('rule_min_length', { count: newLength }) }),
    ).toBeVisible();
    await expectPageBasics(page, accounts.kid.lang, phone);
  } finally {
    const restore = await parentApi.put('/api/v1/security/password-policies/kid', {
      data: { ...kidPolicy, role: undefined },
    });
    expect(restore.ok(), `restoring the kid policy answered ${restore.status()}`).toBe(true);
  }
  const after = (await (await parentApi.get('/api/v1/security/password-policies')).json()) as typeof original;
  expect(after.find((policy) => policy.role === 'kid')?.min_length).toBe(kidPolicy.min_length);
});
