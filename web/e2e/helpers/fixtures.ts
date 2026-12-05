import { type APIRequestContext, test as base, expect } from '@playwright/test';
import { accountsFor, apiAs, type ProjectAccounts, type ProjectName } from '../seed/seed';
import { signInQuietly } from './app';
import { expectNoConsoleErrors, watchConsole } from './checks';

type Fixtures = {
  /**
   * Whether the kid's unseen monthly recaps open as a dialog on Home. The seed leaves closed months with unseen
   * recaps, and an open dialog is modal: it would block every other test that visits Home. So by default the
   * page is shown the recaps as already seen (the server's records are untouched); the recap test turns it on.
   */
  showRecaps: boolean;
  accounts: ProjectAccounts;
  phone: boolean;
  /** The project's kid, already signed in in the browser. */
  kidReady: undefined;
  /** API contexts for reading the figures the pages must show. */
  kidApi: APIRequestContext;
  parentApi: APIRequestContext;
};

/** `phone-he-webkit` uses the same accounts as `phone-he`. */
const projectOf = (name: string): ProjectName => name.replace(/-webkit$/, '') as ProjectName;

export const test = base.extend<Fixtures>({
  showRecaps: [false, { option: true }],
  // Every test watches the console; a stray error or CSP report fails it.
  page: async ({ page, showRecaps }, use) => {
    await watchConsole(page);
    if (!showRecaps) {
      // Patched inside the page rather than by intercepting the request: interception slows every request a little,
      // enough to expose races in older specs that type into a form the moment it appears.
      await page.addInitScript(() => {
        const original = window.fetch.bind(window);
        const recapList = /\/api\/v1\/kids\/\d+\/recaps$/;
        window.fetch = async (input, init) => {
          const response = await original(input, init);
          const url = new URL(input instanceof Request ? input.url : String(input), location.href);
          const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
          if (method !== 'GET' || !recapList.test(url.pathname) || !response.ok) return response;
          const recaps = (await response.clone().json()) as { seen: boolean }[];
          return new Response(JSON.stringify(recaps.map((recap) => ({ ...recap, seen: true }))), {
            status: response.status,
            headers: response.headers,
          });
        };
      });
    }
    await use(page);
    expectNoConsoleErrors(page);
  },
  // biome-ignore lint/correctness/noEmptyPattern: Playwright reads fixture dependencies from this pattern
  accounts: async ({}, use, testInfo) => {
    await use(accountsFor(projectOf(testInfo.project.name)));
  },
  // biome-ignore lint/correctness/noEmptyPattern: Playwright reads fixture dependencies from this pattern
  phone: async ({}, use, testInfo) => {
    await use(testInfo.project.name.startsWith('phone'));
  },
  kidReady: async ({ page, accounts }, use) => {
    await signInQuietly(page, accounts.kid.username, accounts.kid.password);
    await use(undefined);
  },
  kidApi: async ({ accounts }, use) => {
    const context = await apiAs(accounts.kid.username, accounts.kid.password);
    await use(context);
    await context.dispose();
  },
  parentApi: async ({ accounts }, use) => {
    const context = await apiAs(accounts.parent.username, accounts.parent.password);
    await use(context);
    await context.dispose();
  },
});

export { expect };
