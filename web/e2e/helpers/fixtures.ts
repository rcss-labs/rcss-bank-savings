import { type APIRequestContext, test as base, expect } from '@playwright/test';
import { accountsFor, apiAs, type ProjectAccounts, type ProjectName } from '../seed/seed';
import { signInQuietly } from './app';
import { expectNoConsoleErrors, watchConsole } from './checks';

type Fixtures = {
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
  // Every test watches the console; a stray error or CSP report fails it.
  page: async ({ page }, use) => {
    await watchConsole(page);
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
