import { expect, type Page } from '@playwright/test';
import type { Lang } from '../seed/seed';

/** The same figure the app shows for an amount, as page text (bidi marks gone, no-break spaces as spaces). */
export function money(agorot: number, lang: Lang, signed = false): string {
  const locale = lang === 'he' ? 'he-IL' : 'en-IL';
  const text = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'ILS',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    signDisplay: signed ? 'exceptZero' : 'auto',
  }).format(agorot / 100);
  return normalize(text);
}

/** Page text with direction marks removed and no-break spaces turned into spaces, for comparing. */
export function normalize(text: string): string {
  return text.replace(/[‎‏؜‪-‮⁦-⁩]/g, '').replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim();
}

/** A calendar date as the app writes it (day, month, year in that order), for comparing with API dates. */
export function shortDate(iso: string, lang: Lang): string {
  const [year, month, day] = iso.split('-').map(Number) as [number, number, number];
  const text = new Intl.DateTimeFormat(lang === 'he' ? 'he-IL' : 'en-IL', {
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(Date.UTC(year, month - 1, day));
  return normalize(text);
}

export async function expectDirection(page: Page, lang: Lang): Promise<void> {
  const html = page.locator('html');
  await expect(html).toHaveAttribute('lang', lang);
  await expect(html).toHaveAttribute('dir', lang === 'he' ? 'rtl' : 'ltr');
}

export async function expectNoSidewaysScroll(page: Page): Promise<void> {
  const widths = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(
    widths.scroll,
    `the page is ${widths.scroll}px wide in a ${widths.client}px window`,
  ).toBeLessThanOrEqual(widths.client);
}

const TOUCH_MIN = 44;

/** Every visible control in the page area and the navigation is at least 44 px in both directions. */
export async function expectTouchTargets(page: Page): Promise<void> {
  const { tooSmall, checked } = await page.evaluate((min) => {
    const selector = 'a, button, input, select, textarea, [role=button]';
    const found: string[] = [];
    let checked = 0;
    for (const scope of document.querySelectorAll('main, nav')) {
      for (const element of scope.querySelectorAll<HTMLElement>(selector)) {
        if (element.hasAttribute('data-inline-link')) continue;
        const style = getComputedStyle(element);
        if (style.visibility === 'hidden' || style.display === 'none') continue;
        const box = element.getBoundingClientRect();
        if (box.width === 0 && box.height === 0) continue;
        checked += 1;
        if (box.width < min - 0.5 || box.height < min - 0.5) {
          const label = (element.getAttribute('aria-label') ?? element.textContent ?? '').trim().slice(0, 30);
          found.push(
            `${element.tagName.toLowerCase()} "${label}" ${Math.round(box.width)}x${Math.round(box.height)}`,
          );
        }
      }
    }
    return { tooSmall: found, checked };
  }, TOUCH_MIN);
  expect(checked, 'the page has controls to measure').toBeGreaterThan(0);
  expect(tooSmall, 'controls smaller than 44 x 44 px').toEqual([]);
}

type Watch = { problems: string[]; allowed: { status: number; urlPart: string }[] };
const watching = new WeakMap<Page, Watch>();

/** Starts collecting console errors and Content-Security-Policy violations on a page. */
export async function watchConsole(page: Page): Promise<void> {
  const watch: Watch = { problems: [], allowed: [] };
  watching.set(page, watch);
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      console.error(`CSP violation: ${event.violatedDirective} ${event.blockedURI}`);
    });
  });
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const text = message.text();
    // The browser logs every failed request; "not signed in" on /auth/me is how the app finds out it is signed out.
    const failedRequest = /Failed to load resource: the server responded with a status of (\d+)/.exec(text);
    if (failedRequest) {
      const status = Number(failedRequest[1]);
      const url = message.location().url;
      if (url.includes('/api/v1/auth/me') && status === 401) return;
      if (watch.allowed.some((rule) => rule.status === status && url.includes(rule.urlPart))) return;
    }
    watch.problems.push(text);
  });
  page.on('pageerror', (error) => watch.problems.push(`page error: ${error.message}`));
}

/** A test that deliberately makes the API refuse something (a wrong password, a plan that is not theirs). */
export function allowFailedRequest(page: Page, status: number, urlPart: string): void {
  watching.get(page)?.allowed.push({ status, urlPart });
}

export function expectNoConsoleErrors(page: Page): void {
  expect(watching.get(page)?.problems ?? [], 'console errors or CSP reports').toEqual([]);
}
