import { screen } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { FlashProvider } from '@/app/flash';
import { RouteParamsContext } from '@/app/params';
import { renderScreen } from '@/test/render';
import { planFixture, summaryFixture, usersFixture } from './fixtures';

type ScreenOptions = NonNullable<Parameters<typeof renderScreen>[1]>;

/** Mounts a money form at /parent/plans/7/... with the plan and its summary answered. */
export function renderMoneyForm(
  form: ReactElement,
  options: {
    plan?: object;
    summary?: object;
    params?: Record<string, string>;
    api?: ScreenOptions['api'];
  } & Pick<ScreenOptions, 'lang' | 'viewport'> = {},
) {
  return renderScreen(
    <FlashProvider>
      <RouteParamsContext value={{ planId: '7', ...options.params }}>{form}</RouteParamsContext>
    </FlashProvider>,
    {
      lang: options.lang ?? 'en',
      viewport: options.viewport ?? 'desktop',
      api: {
        'GET /api/v1/plans/7': { body: { ...planFixture, ...options.plan } },
        'GET /api/v1/plans/7/summary': { body: { ...summaryFixture, ...options.summary } },
        'GET /api/v1/users': { body: usersFixture },
        ...options.api,
      },
    },
  );
}

/** From the details step to the review: Continue waits for the dry run of what was typed. */
export async function toReview(user: UserEvent) {
  await user.click(await screen.findByRole('button', { name: 'Continue to review' }));
  await screen.findByRole('button', { name: 'Back to details' }, { timeout: 3000 });
}
