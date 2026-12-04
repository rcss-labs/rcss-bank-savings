import { kidIdOf, readPlans } from '../helpers/app';
import { allowFailedRequest, expectDirection } from '../helpers/checks';
import { expect, test } from '../helpers/fixtures';

const TEXT = {
  he: { homeTitle: 'החיסכון שלי', notFound: 'לא מצאנו את זה', signInTitle: 'כניסה', overviewTitle: 'סקירה' },
  en: {
    homeTitle: 'My savings',
    notFound: "We can't find that",
    signInTitle: 'Sign in',
    overviewTitle: 'Overview',
  },
} as const;

test('a kid who types a parent address is taken back to their own home', async ({
  page,
  accounts,
  kidReady: _ready,
}) => {
  const lang = accounts.kid.lang;
  for (const address of ['/parent', '/parent/people', '/parent/plan-types', '/parent/liability']) {
    await page.goto(address);
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator('h1')).toHaveText(TEXT[lang].homeTitle);
    await expectDirection(page, lang);
  }
});

test("a kid who types another kid's plan address sees not found", async ({
  page,
  accounts,
  parentApi,
  kidApi,
  kidReady: _ready,
}) => {
  const lang = accounts.kid.lang;
  const otherKidId = await kidIdOf(parentApi, accounts.otherKid.username);
  const [otherPlan] = await readPlans(parentApi, otherKidId);
  if (!otherPlan) throw new Error('the other kid has no plan');
  allowFailedRequest(page, 404);

  const direct = await kidApi.get(`/api/v1/plans/${otherPlan.id}`);
  expect(direct.status()).toBe(404);

  const answer = page.waitForResponse(
    (response) => new URL(response.url()).pathname === `/api/v1/plans/${otherPlan.id}`,
  );
  await page.goto(`/plans/${otherPlan.id}`);
  expect((await answer).status()).toBe(404);
  await expect(page.locator('h1')).toHaveText(TEXT[lang].notFound);
  await expectDirection(page, lang);
});

test('a signed-out visit to any app address lands on sign-in and returns there after signing in', async ({
  page,
  accounts,
  kidApi,
}) => {
  const ownPlan = (await (await kidApi.get('/api/v1/plans')).json()) as { id: number }[];
  const kidAddresses = ['/', '/account', `/plans/${ownPlan[0]?.id}`];
  const parentAddresses = ['/parent', '/parent/people', '/parent/liability'];

  for (const [account, addresses] of [
    [accounts.kid, kidAddresses],
    [accounts.parent, parentAddresses],
  ] as const) {
    for (const address of addresses) {
      await page.context().clearCookies();
      await page.goto(address);
      await expect(page).toHaveURL(/\/sign-in/);
      // The sign-in screen speaks the device's language (Hebrew until someone signed in here), not the account's.
      await expect(page.locator('h1')).toHaveText(/^(כניסה|Sign in)$/);

      await signInAt(page, account.username, account.password);
      await expect(page).toHaveURL((url) => url.pathname === address);
      await expect(page.locator('h1')).toBeVisible();
      // The screen's own requests must be over before the cookies go: a late answer would set the session cookie again.
      await page.waitForLoadState('networkidle');
    }
  }
});

test('a signed-out visit to a parent address by a kid goes to the kid home after signing in', async ({
  page,
  accounts,
}) => {
  const lang = accounts.kid.lang;
  await page.goto('/parent/people');
  await expect(page).toHaveURL(/\/sign-in/);
  await signInAt(page, accounts.kid.username, accounts.kid.password);
  await expect(page).toHaveURL((url) => url.pathname === '/');
  await expect(page.locator('h1')).toHaveText(TEXT[lang].homeTitle);
});

/** Fills the sign-in form on the page that is already open (the address to return to is in the URL). */
async function signInAt(page: import('@playwright/test').Page, username: string, password: string) {
  await page.locator('input[autocomplete="username"]').fill(username);
  await page.locator('input[autocomplete="current-password"]').fill(password);
  await page.locator('form button[type="submit"]').click();
}
