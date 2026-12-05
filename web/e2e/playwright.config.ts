import { defineConfig } from '@playwright/test';

const port = process.env.E2E_PORT ?? '58080';
const phone = { viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true } as const;
const desktop = { viewport: { width: 1280, height: 800 } } as const;

// All projects share one bank (one seeded database), so tests run one at a time.
export default defineConfig({
  testDir: './specs',
  outputDir: '../test-results',
  globalSetup: './global-setup.ts',
  globalTeardown: './global-teardown.ts',
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 30_000,
  expect: { timeout: 7_000 },
  reporter: [['list'], ['html', { outputFolder: '../playwright-report', open: 'never' }]],
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'phone-he', use: { browserName: 'chromium', ...phone } },
    { name: 'phone-en', use: { browserName: 'chromium', ...phone } },
    { name: 'desktop-he', use: { browserName: 'chromium', ...desktop } },
    { name: 'desktop-en', use: { browserName: 'chromium', ...desktop } },
    // Kids' phones are often iPhones: the smoke tests also run in WebKit.
    { name: 'phone-he-webkit', grep: /@smoke/, use: { browserName: 'webkit', ...phone } },
  ],
});
