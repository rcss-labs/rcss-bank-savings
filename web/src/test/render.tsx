import { type RenderOptions, render } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { App } from '@/app/App';
import { SessionContext, type SessionState } from '@/app/session';
import type { Me } from '@/lib/api';
import { LanguageProvider } from '@/lib/i18n/LanguageProvider';
import type { Lang } from '@/lib/i18n/messages';
import { RouterProvider } from '@/lib/router';
import { apiError, type MockApi, mockApi } from './mockApi';
import { setViewport } from './viewport';

export { render } from '@testing-library/react';

export const TEST_PARENT: Me = {
  id: 1,
  role: 'parent',
  username: 'dana',
  display_name: 'Dana',
  language: 'en',
  password_change_required: false,
};

export const TEST_KID: Me = {
  id: 2,
  role: 'kid',
  username: 'noa',
  display_name: 'Noa',
  language: 'en',
  password_change_required: false,
};

/** Renders inside a LanguageProvider fixed to the given language (Hebrew by default). */
export function renderWithLang(ui: ReactElement, lang: Lang = 'he', options?: RenderOptions) {
  return render(ui, {
    wrapper: ({ children }) => <LanguageProvider initial={lang}>{children}</LanguageProvider>,
    ...options,
  });
}

type RenderOptionsForApp = {
  path: string;
  /** The signed-in user; `GET /auth/me` answers 401 when it is null or left out. */
  me?: Me | null;
  /** The device language before sign-in; a signed-in user's saved language is set to it too. */
  lang?: Lang;
  viewport?: 'phone' | 'desktop';
  api?: Parameters<typeof mockApi>[0];
};

/** Mounts the whole App on an in-memory route. */
export function renderApp(options: RenderOptionsForApp): { api: MockApi; user: UserEvent } {
  setViewport(options.viewport ?? 'desktop');
  const me = options.me ? { ...options.me, ...(options.lang ? { language: options.lang } : {}) } : null;
  const api = mockApi({
    'GET /api/v1/auth/me': me ? { body: me } : apiError(401, 'unauthenticated'),
    ...options.api,
  });
  const user = userEvent.setup();
  render(<App initialPath={options.path} {...(options.lang ? { initialLang: options.lang } : {})} />);
  return { api, user };
}

type ScreenOptions = {
  path?: string;
  me?: Me;
  lang?: Lang;
  viewport?: 'phone' | 'desktop';
  api?: Parameters<typeof mockApi>[0];
  session?: Partial<SessionState>;
};

/** Mounts one screen inside the providers, without the shell, as a signed-in user. */
export function renderScreen(
  ui: ReactElement,
  options: ScreenOptions = {},
): { api: MockApi; user: UserEvent } {
  setViewport(options.viewport ?? 'desktop');
  const api = mockApi(options.api ?? {});
  const user = userEvent.setup();
  const session: SessionState = {
    status: 'signed-in',
    me: options.me ?? TEST_PARENT,
    notice: null,
    error: null,
    retry: () => {},
    signIn: async () => {},
    signOut: async () => {},
    refresh: async () => {},
    ...options.session,
  };
  render(
    <RouterProvider initialPath={options.path ?? '/'}>
      <LanguageProvider initial={options.lang ?? 'en'}>
        <SessionContext value={session}>{ui}</SessionContext>
      </LanguageProvider>
    </RouterProvider>,
  );
  return { api, user };
}
