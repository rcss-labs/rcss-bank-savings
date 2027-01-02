import type { APIRequestContext, Locator, Page } from '@playwright/test';
import { paths } from '@/app/paths';
import { openPlanMessages } from '@/features/parent-open-plan/messages';
import { planStampMessages } from '@/features/plan-stamp/messages';
import { common as commonMessages } from '@/lib/i18n/common';
import { apiAs, expectPageBasics, signInQuietly } from '../helpers/app';
import { expectNoSidewaysScroll } from '../helpers/checks';
import { expect, test } from '../helpers/fixtures';
import { createSettledKid, kidRow, openPlanOf, SETTLED_PASSWORD, translator } from '../helpers/parent';
import { press } from '../helpers/rewards';
import type { Lang } from '../seed/seed';

// Every spec makes kids and plans of its own, so none of the seeded kids' figures move. The plan names hold no
// word that picks a stamp (bike, trip), so the automatic stamp of these goal plans is the target.

const runId = Date.now().toString(36).slice(-5);

const disposables: APIRequestContext[] = [];
test.afterEach(async () => {
  while (disposables.length > 0) await disposables.pop()?.dispose();
});

async function newSaver(parentApi: APIRequestContext, tag: string, lang: Lang) {
  const project = test.info().project.name;
  const username = `st-${tag}-${project}-${runId}`;
  const planName = `Stamp ${tag} ${project} ${runId}`;
  const kidId = await createSettledKid(parentApi, username, `Saver ${tag} ${project} ${runId}`, lang);
  const plan = await openPlanOf(parentApi, kidId, 'Pocket', planName, {
    name: 'A goal',
    amountAgorot: 50000,
  });
  const kidApi = await apiAs(username, SETTLED_PASSWORD);
  disposables.push(kidApi);
  return { kidId, username, planId: plan.id, kidApi };
}

const stampIn = (scope: Page | Locator, emblem: string): Locator =>
  scope.locator(`svg[data-emblem="${emblem}"]`).first();

/** Opens the dialog and chooses a stamp by its name, without saving. */
async function chooseStamp(page: Page, lang: Lang, phone: boolean, label: string): Promise<Locator> {
  const t = translator(planStampMessages, lang);
  await press(page.getByRole('button', { name: t('change'), exact: true }), phone, page);
  const dialog = page.getByRole('dialog', { name: t('title'), exact: true });
  await dialog.getByRole('radio', { name: label, exact: true }).check();
  return dialog;
}

async function changeStamp(page: Page, lang: Lang, phone: boolean, label: string): Promise<void> {
  const dialog = await chooseStamp(page, lang, phone, label);
  await press(
    dialog.getByRole('button', { name: translator(commonMessages, lang)('save'), exact: true }),
    phone,
    page,
  );
  await expect(dialog).toBeHidden();
  await expect(page.getByText(translator(planStampMessages, lang)('saved'))).toBeVisible();
}

/** The open dialog on a 360 px phone: four full-size tiles in a row, whole words, Save in view. */
async function expectPickerFitsPhone(page: Page, lang: Lang): Promise<void> {
  const dialog = page.getByRole('dialog');
  const tiles = await dialog
    .getByRole('radiogroup')
    .locator('label')
    .evaluateAll((labels) =>
      labels.map((label) => {
        const box = label.getBoundingClientRect();
        const text = label.querySelector(':scope > span');
        if (!text) throw new Error('a tile has no name');
        const range = document.createRange();
        range.selectNodeContents(text);
        const name = text.textContent ?? '';
        return {
          name,
          width: box.width,
          height: box.height,
          top: box.top,
          overflows: range.getBoundingClientRect().width > box.width + 0.5,
          // A word broken in the middle takes more lines than the name has words.
          broken:
            new Set([...range.getClientRects()].map((line) => Math.round(line.top))).size >
            name.split(' ').length,
        };
      }),
    );
  expect(tiles).toHaveLength(21);
  expect(
    tiles.filter((tile) => tile.width < 44 || tile.height < 44),
    'tiles under 44 px',
  ).toEqual([]);
  expect(
    tiles.filter((tile) => Math.abs(tile.top - (tiles[0]?.top ?? 0)) < 1),
    'tiles in the first row',
  ).toHaveLength(4);
  expect(
    tiles.filter((tile) => tile.overflows || tile.broken).map((tile) => tile.name),
    'names that do not fit',
  ).toEqual([]);
  await expectNoSidewaysScroll(page);
  const scrollers = await dialog.evaluate((element) =>
    [element, ...element.querySelectorAll('*')]
      .filter(
        (node) => getComputedStyle(node).overflowX !== 'visible' && node.scrollWidth > node.clientWidth + 1,
      )
      .map((node) => node.className),
  );
  expect(scrollers, 'parts of the dialog that scroll sideways').toEqual([]);
  await expect(
    dialog.getByRole('button', { name: translator(commonMessages, lang)('save'), exact: true }),
  ).toBeInViewport({ ratio: 1 });
}

test('@smoke a kid changes the stamp of their own plan', async ({ page, accounts, parentApi, phone }) => {
  const lang = accounts.kid.lang;
  const t = translator(planStampMessages, lang);
  const saver = await newSaver(parentApi, 'kid', lang);
  await signInQuietly(page, saver.username, SETTLED_PASSWORD);

  await page.goto(paths.kidPlan(saver.planId));
  await expect(stampIn(page, 'target')).toBeVisible();
  const dialog = await chooseStamp(page, lang, phone, t('stamp_rocket'));
  if (phone) await expectPickerFitsPhone(page, lang);
  await press(
    dialog.getByRole('button', { name: translator(commonMessages, lang)('save'), exact: true }),
    phone,
    page,
  );
  await expect(dialog).toBeHidden();
  await expect(page.getByText(t('saved'))).toBeVisible();
  await expect(stampIn(page, 'rocket')).toBeVisible();
  await expectPageBasics(page, lang, phone);

  // WebKit reports a request cut off by leaving the page as a page error, so let each page finish loading first.
  const leaveWhenIdle = async (leave: () => Promise<unknown>) => {
    await page.waitForLoadState('networkidle');
    await leave();
    await expect(stampIn(page, 'rocket')).toBeVisible();
  };
  await leaveWhenIdle(() => page.reload());
  await leaveWhenIdle(() => page.goto(paths.kidHome()));
  await leaveWhenIdle(() => page.reload());
  await page.waitForLoadState('networkidle');
});

test('a parent sets and clears a stamp', async ({ page, accounts, parentApi, phone }) => {
  const lang = accounts.parent.lang;
  const t = translator(planStampMessages, lang);
  const form = translator(openPlanMessages, lang);
  const common = translator(commonMessages, lang);
  const project = test.info().project.name;
  const kidId = await createSettledKid(
    parentApi,
    `st-par-${project}-${runId}`,
    `Saver par ${project} ${runId}`,
    lang,
  );
  const planName = `Stamp par ${project} ${runId}`;
  const sent: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/v1/plans') {
      sent.push(request.postData() ?? '');
    }
  });
  await signInQuietly(page, accounts.parent.username, accounts.parent.password);

  await page.goto(paths.parentOpenPlan(kidId));
  await page.getByRole('radio', { name: /^Pocket/ }).check();
  await page.getByLabel(form('name_label'), { exact: true }).fill(planName);
  await page.getByLabel(form('goal_amount_label'), { exact: true }).fill('500');

  // The form is complete, so anything inside the dialog that submitted it would open the plan.
  let dialog = await chooseStamp(page, lang, phone, t('stamp_plane'));
  await dialog.getByRole('radio', { name: t('stamp_plane'), exact: true }).press('Enter');
  await expect(dialog).toBeVisible();
  await press(dialog.getByRole('button', { name: common('cancel'), exact: true }), phone, page);
  await expect(dialog).toBeHidden();
  dialog = await chooseStamp(page, lang, phone, t('stamp_plane'));
  await press(dialog.getByRole('button', { name: common('save'), exact: true }), phone, page);
  await expect(dialog).toBeHidden();
  await expect(page.locator('main form svg[data-emblem="plane"]'), 'the row and the summary').toHaveCount(2);
  await expect(page).toHaveURL(/\/parent\/open-plan/);
  expect(sent, 'the dialog did not send the form').toEqual([]);

  await press(page.getByRole('button', { name: form('submit'), exact: true }), phone, page);
  await expect(page).toHaveURL(/\/parent\/plans\/\d+$/);
  expect(sent).toHaveLength(1);
  expect(JSON.parse(sent[0] ?? '{}')).toMatchObject({ emblem: 'plane' });
  const planId = Number(page.url().split('/').pop());
  await expect(stampIn(page, 'plane')).toBeVisible();

  await changeStamp(page, lang, phone, t('stamp_guitar'));
  await expect(stampIn(page, 'guitar')).toBeVisible();

  await page.goto(paths.parentOverview());
  await expect(stampIn(kidRow(page, kidId, lang), 'guitar')).toBeVisible();
  await page.goto(paths.parentKid(kidId));
  await expect(stampIn(page.locator('main'), 'guitar')).toBeVisible();
  await page.goto(paths.parentDeposit(planId));
  await expect(page.locator('main aside[data-emblem="guitar"]')).toBeVisible();

  await page.goto(paths.parentPlan(planId));
  await changeStamp(page, lang, phone, t('stamp_auto'));
  await expect(stampIn(page, 'target')).toBeVisible();
  await page.reload();
  await expect(stampIn(page, 'target')).toBeVisible();
  await expectPageBasics(page, lang, phone);
});

test("a kid cannot change another kid's stamp", async ({ accounts, parentApi }) => {
  const lang = accounts.kid.lang;
  const mine = await newSaver(parentApi, 'own', lang);
  const other = await newSaver(parentApi, 'oth', lang);

  // The same request on the kid's own plan works, so the 404 is about whose plan it is.
  const own = await mine.kidApi.put(`/api/v1/plans/${mine.planId}/emblem`, { data: { emblem: 'rocket' } });
  expect(own.status()).toBe(200);
  const foreign = await mine.kidApi.put(`/api/v1/plans/${other.planId}/emblem`, {
    data: { emblem: 'rocket' },
  });
  expect(foreign.status()).toBe(404);
  const plan = (await (await parentApi.get(`/api/v1/plans/${other.planId}`)).json()) as { emblem: unknown };
  expect(plan.emblem).toBeNull();
});
