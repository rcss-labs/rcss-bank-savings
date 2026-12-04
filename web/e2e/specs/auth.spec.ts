import { expectNormalizedText, expectPageBasics, signIn, signOut } from '../helpers/app';
import { allowFailedRequest, expectDirection } from '../helpers/checks';
import { expect, test } from '../helpers/fixtures';

const TEXT = {
  he: {
    signInTitle: 'כניסה',
    homeTitle: 'החיסכון שלי',
    wrongPassword: 'שם המשתמש או הסיסמה שגויים.',
    forcedTitle: 'בחירת סיסמה חדשה',
    policyFailed: 'הסיסמה לא עומדת בכללי הסיסמאות.',
    ruleLower: 'לפחות אות קטנה אחת באנגלית',
    notMet: '(לא מתקיים)',
    met: '(מתקיים)',
    accountTitle: 'החשבון שלי',
    switchTo: { he: 'עברית', en: 'English' },
  },
  en: {
    signInTitle: 'Sign in',
    homeTitle: 'My savings',
    wrongPassword: 'The username or password is wrong.',
    forcedTitle: 'Choose a new password',
    policyFailed: 'That password does not meet the password rules.',
    ruleLower: 'At least one lowercase English letter',
    notMet: '(not met)',
    met: '(met)',
    accountTitle: 'My account',
    switchTo: { he: 'עברית', en: 'English' },
  },
} as const;

const otherLanguage = { he: 'en', en: 'he' } as const;

test('@smoke sign-in is Hebrew and right-to-left by default, and the switch turns it to English and back', async ({
  page,
  phone,
}) => {
  await page.goto('/sign-in');
  await expectDirection(page, 'he');
  await expect(page.locator('h1')).toHaveText(TEXT.he.signInTitle);
  await expectPageBasics(page, 'he', phone);

  await page.getByRole('button', { name: 'English' }).click();
  await expectDirection(page, 'en');
  await expect(page.locator('h1')).toHaveText(TEXT.en.signInTitle);
  await expectPageBasics(page, 'en', phone);

  await page.getByRole('button', { name: 'עברית' }).click();
  await expectDirection(page, 'he');
  await expect(page.locator('h1')).toHaveText(TEXT.he.signInTitle);
});

test('a wrong password is refused with a translated message', async ({ page, accounts, phone }) => {
  const lang = accounts.kid.lang;
  allowFailedRequest(page, 401);
  await page.goto('/sign-in');
  await page.getByRole('button', { name: lang === 'he' ? 'עברית' : 'English' }).click();
  await signInWithoutNavigating(page, accounts.kid.username, 'definitely-wrong-1');

  await expect(page.getByRole('alert')).toContainText(TEXT[lang].wrongPassword);
  await expect(page).toHaveURL(/\/sign-in/);
  await expectPageBasics(page, lang, phone);
});

test('a new kid must choose a password before seeing anything, sees the rules, and lands on their home afterwards', async ({
  page,
  accounts,
  phone,
}) => {
  const { fresh } = accounts;
  const t = TEXT[fresh.lang];
  allowFailedRequest(page, 422); // the server refusing the first, weak password is the point of this test
  await signIn(page, fresh.username, fresh.password);
  await expect(page).toHaveURL(/\/change-password$/);
  await expect(page.locator('h1')).toHaveText(t.forcedTitle);

  // Typing the home address does not get past the change.
  await page.goto('/');
  await expect(page).toHaveURL(/\/change-password$/);
  await expectPageBasics(page, fresh.lang, phone);

  const lowerRule = page.getByRole('listitem').filter({ hasText: t.ruleLower });
  await expect(lowerRule).toBeVisible();

  const [newPassword, repeat] = await page.locator('input[autocomplete="new-password"]').all();
  await page.locator('input[autocomplete="current-password"]').fill(fresh.password);
  // Digits only: it fails the lowercase-letter rule.
  await newPassword?.fill('12345678');
  await repeat?.fill('12345678');
  await page.locator('form button[type="submit"]').click();
  await expect(page.getByRole('alert')).toContainText(t.policyFailed);
  await expect(lowerRule).toContainText(t.notMet);
  await expect(page).toHaveURL(/\/change-password$/);

  await newPassword?.fill('sunshine42');
  await repeat?.fill('sunshine42');
  await expect(lowerRule).toContainText(t.met);
  await page.locator('form button[type="submit"]').click();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('h1')).toHaveText(t.homeTitle);
  await expectPageBasics(page, fresh.lang, phone);
});

test("signing in applies the user's saved language whatever the sign-in screen showed", async ({
  page,
  accounts,
}) => {
  const lang = accounts.kid.lang;
  const wrong = otherLanguage[lang];
  await page.goto('/sign-in');
  await page.getByRole('button', { name: wrong === 'he' ? 'עברית' : 'English' }).click();
  await expectDirection(page, wrong);

  await signInWithoutNavigating(page, accounts.kid.username, accounts.kid.password);
  await expect(page.locator('h1')).toHaveText(TEXT[lang].homeTitle);
  await expectDirection(page, lang);
});

test('signing out returns to sign-in, and the back button does not show the bank again', async ({
  page,
  accounts,
}) => {
  const lang = accounts.kid.lang;
  allowFailedRequest(page, 401);
  await signIn(page, accounts.kid.username, accounts.kid.password);
  await expect(page.locator('h1')).toHaveText(TEXT[lang].homeTitle);

  await signOut(page);
  await expect(page.locator('h1')).toHaveText(TEXT[lang].signInTitle);

  await page.goBack();
  await expect(page).toHaveURL(/\/sign-in/);
  await expect(page.locator('h1')).toHaveText(TEXT[lang].signInTitle);
  await expect(page.getByText(TEXT[lang].homeTitle)).toHaveCount(0);
});

test('changing the language on the account screen flips the direction and is kept after signing in again', async ({
  page,
  accounts,
  kidApi,
}) => {
  const lang = accounts.kid.lang;
  const flipped = otherLanguage[lang];
  try {
    await signIn(page, accounts.kid.username, accounts.kid.password);
    await expect(page.locator('h1')).toHaveText(TEXT[lang].homeTitle);
    await page.goto('/account');
    await expect(page.locator('h1')).toHaveText(TEXT[lang].accountTitle);

    await page.getByRole('button', { name: flipped === 'he' ? 'עברית' : 'English' }).click();
    await expectDirection(page, flipped);
    await expect(page.locator('h1')).toHaveText(TEXT[flipped].accountTitle);

    await signOut(page);
    await expectDirection(page, flipped);
    await signIn(page, accounts.kid.username, accounts.kid.password);
    await expect(page.locator('h1')).toHaveText(TEXT[flipped].homeTitle);
    await expectDirection(page, flipped);
    await expectNormalizedText(page.locator('main'), TEXT[flipped].homeTitle);
  } finally {
    // The bank is shared by every test: put the kid's saved language back.
    const restored = await kidApi.patch('/api/v1/me', { data: { language: lang } });
    expect(restored.ok(), 'restoring the kid language').toBe(true);
  }
});

/** Fills the sign-in form on the page that is already open, and submits. */
async function signInWithoutNavigating(
  page: import('@playwright/test').Page,
  username: string,
  password: string,
) {
  await page.locator('input[autocomplete="username"]').fill(username);
  await page.locator('input[autocomplete="current-password"]').fill(password);
  await page.locator('form button[type="submit"]').click();
}
