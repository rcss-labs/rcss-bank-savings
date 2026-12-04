import { act, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { getHome } from '@/lib/api';
import { LanguageProvider, useLanguage } from '@/lib/i18n/LanguageProvider';
import { RouterProvider } from '@/lib/router';
import { apiError, mockApi } from '@/test/mockApi';
import { TEST_KID, TEST_PARENT } from '@/test/render';
import { SessionProvider, useMe, useSession } from './session';

function Probe() {
  const session = useSession();
  const { lang } = useLanguage();
  return (
    <div>
      <p data-testid="status">{session.status}</p>
      <p data-testid="name">{session.me?.display_name ?? '-'}</p>
      <p data-testid="notice">{session.notice ?? '-'}</p>
      <p data-testid="lang">{lang}</p>
      <button type="button" onClick={() => session.signIn('noa', 'pw').catch(() => undefined)}>
        sign in
      </button>
      <button type="button" onClick={() => session.signOut()}>
        sign out
      </button>
    </div>
  );
}

function NeedsMe() {
  useMe();
  return null;
}

function mount(me: Parameters<typeof mockApi>[0]) {
  mockApi(me);
  render(
    <RouterProvider initialPath="/">
      <LanguageProvider initial="he">
        <SessionProvider>
          <Probe />
        </SessionProvider>
      </LanguageProvider>
    </RouterProvider>,
  );
}

const status = () => screen.getByTestId('status').textContent;

describe('session', () => {
  it('is loading until GET /auth/me answers, then signed out on 401', async () => {
    mount({
      'GET /api/v1/auth/me': {
        status: 401,
        body: { error: { code: 'unauthenticated', message: 'unauthenticated' } },
        delayMs: 20,
      },
    });
    expect(status()).toBe('loading');
    await screen.findByText('signed-out');
    expect(screen.getByTestId('notice')).toHaveTextContent('-');
    expect(screen.getByTestId('lang')).toHaveTextContent('he');
  });

  it("restores a signed-in user and applies the user's saved language", async () => {
    mount({ 'GET /api/v1/auth/me': { body: TEST_PARENT } });
    await screen.findByText('signed-in');
    expect(screen.getByTestId('name')).toHaveTextContent('Dana');
    expect(screen.getByTestId('lang')).toHaveTextContent('en');
    expect(localStorage.getItem('bank.lang')).toBe('en');
  });

  it('signIn stores the user; signOut clears them', async () => {
    mount({
      'GET /api/v1/auth/me': apiError(401, 'unauthenticated'),
      'POST /api/v1/auth/login': { body: TEST_KID },
      'POST /api/v1/auth/logout': { status: 204 },
    });
    await screen.findByText('signed-out');
    await act(async () => screen.getByText('sign in').click());
    await screen.findByText('signed-in');
    expect(screen.getByTestId('name')).toHaveTextContent('Noa');
    await act(async () => screen.getByText('sign out').click());
    await screen.findByText('signed-out');
    expect(screen.getByTestId('notice')).toHaveTextContent('-');
  });

  it('an unauthenticated failure while signed in ends the session with the expired notice', async () => {
    mount({
      'GET /api/v1/auth/me': { body: TEST_PARENT },
      'GET /api/v1/home': apiError(401, 'unauthenticated'),
    });
    await screen.findByText('signed-in');
    await act(async () => {
      await getHome().catch(() => undefined);
    });
    expect(status()).toBe('signed-out');
    expect(screen.getByTestId('notice')).toHaveTextContent('expired');
  });

  it('a password_change_required failure refreshes the user', async () => {
    let current = TEST_KID;
    mount({
      'GET /api/v1/auth/me': () => ({ body: current }),
      'GET /api/v1/home': apiError(403, 'password_change_required'),
    });
    await screen.findByText('signed-in');
    current = { ...TEST_KID, display_name: 'Noa after refresh' };
    await act(async () => {
      await getHome().catch(() => undefined);
    });
    await screen.findByText('Noa after refresh');
  });

  it('useMe throws outside a signed-in tree', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => render(<NeedsMe />)).toThrow();
    vi.restoreAllMocks();
  });
});
