import { cleanup, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Lang } from '@/lib/i18n';
import { errors, translate } from '@/lib/i18n';
import { apiError, type MockReply } from '@/test/mockApi';
import { renderApp, TEST_KID } from '@/test/render';
import { signInMessages } from './messages';

const tx = (lang: Lang, key: Parameters<typeof translate<keyof typeof signInMessages.en>>[2]) =>
  translate(signInMessages, lang, key);
const unauthenticated = { 'GET /api/v1/auth/me': apiError(401, 'unauthenticated') };

async function fillAndSubmit(
  user: ReturnType<typeof renderApp>['user'],
  lang: Lang,
  values = { username: 'noa', password: 'wrong-password' },
) {
  await user.type(await screen.findByLabelText(tx(lang, 'username')), values.username);
  await user.type(screen.getByLabelText(tx(lang, 'password')), values.password);
  await user.click(screen.getByRole('button', { name: tx(lang, 'submit') }));
}

describe('sign-in', () => {
  it('shows the form in Hebrew, right-to-left, by default', async () => {
    renderApp({ path: '/sign-in' });
    expect(await screen.findByRole('heading', { name: 'כניסה' })).toBeInTheDocument();
    expect(document.documentElement).toHaveAttribute('dir', 'rtl');
    expect(document.documentElement).toHaveAttribute('lang', 'he');
    const username = screen.getByLabelText('שם משתמש');
    expect(username).toHaveAttribute('autocomplete', 'username');
    expect(username).toHaveAttribute('autocapitalize', 'none');
    const password = screen.getByLabelText('סיסמה');
    expect(password).toHaveAttribute('autocomplete', 'current-password');
    expect(password).toHaveAttribute('autocapitalize', 'none');
    expect(password).toHaveAttribute('type', 'password');
  });

  it.each([
    [
      'he',
      'בנק החיסכון שהמשפחה מנהלת בבית',
      'ההורים פותחים תוכניות, רושמים הפקדות ומאשרים בקשות. הילדים רואים את היתרה, כמה היא הרוויחה וכמה נשאר עד היעד.',
    ],
    [
      'en',
      'The savings bank our family runs at home',
      'Parents open plans, record deposits and approve requests. Kids see their balance, what it earned and how close their goal is.',
    ],
  ] as const)(
    'shows the art text in both languages and hides the stamps from assistive tech (%s)',
    async (lang, line, text) => {
      renderApp({ path: '/sign-in', lang, api: unauthenticated });
      expect(await screen.findByText(line)).toBeInTheDocument();
      expect(screen.getByText(text)).toBeInTheDocument();
      // The four savings stamps, 60 by 72 units each.
      const stamps = document.querySelectorAll('main svg[viewBox="0 0 60 72"]');
      expect(stamps).toHaveLength(4);
      for (const stamp of stamps) expect(stamp.closest('[aria-hidden="true"]')).not.toBeNull();
    },
  );

  it('shows and hides the password', async () => {
    const { user } = renderApp({ path: '/sign-in', lang: 'en', api: unauthenticated });
    await user.click(await screen.findByRole('button', { name: 'Show password' }));
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'text');
    await user.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password');
  });

  it('the language switch changes text and direction at once and survives a reload', async () => {
    const { user, api } = renderApp({ path: '/sign-in' });
    await user.click(await screen.findByRole('button', { name: 'English' }));
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(document.documentElement).toHaveAttribute('dir', 'ltr');
    expect(screen.getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'true');
    expect(api.calls.filter((call) => call.method !== 'GET')).toEqual([]);

    cleanup();
    renderApp({ path: '/sign-in' });
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(document.documentElement).toHaveAttribute('dir', 'ltr');
  });

  it("signs in and applies the user's saved language", async () => {
    const { user, api } = renderApp({
      path: '/sign-in',
      lang: 'en',
      api: {
        'POST /api/v1/auth/login': { body: { ...TEST_KID, language: 'he' } },
        'GET /api/v1/home': { body: { total_saved: 0, total_interest_earned: 0, plans: [] } },
      },
    });
    await fillAndSubmit(user, 'en', { username: 'noa', password: 'kidpass123' });
    expect(await screen.findByRole('heading', { name: 'החיסכון שלי' })).toBeInTheDocument();
    expect(document.documentElement).toHaveAttribute('dir', 'rtl');
    expect(localStorage.getItem('bank.lang')).toBe('he');
    expect(api.calls.find((call) => call.path === '/api/v1/auth/login')?.body).toEqual({
      username: 'noa',
      password: 'kidpass123',
    });
  });

  describe.each(['he', 'en'] as const)('in %s', (lang) => {
    it('wrong password shows the translated message and keeps the username', async () => {
      const { user } = renderApp({
        path: '/sign-in',
        lang,
        api: { ...unauthenticated, 'POST /api/v1/auth/login': apiError(401, 'invalid_credentials') },
      });
      await fillAndSubmit(user, lang);
      expect(await screen.findByRole('alert')).toHaveTextContent(
        translate(errors, lang, 'invalid_credentials'),
      );
      expect(screen.getByLabelText(tx(lang, 'username'))).toHaveValue('noa');
    });

    it('a locked account shows the lock message', async () => {
      const { user } = renderApp({
        path: '/sign-in',
        lang,
        api: { ...unauthenticated, 'POST /api/v1/auth/login': apiError(423, 'account_locked') },
      });
      await fillAndSubmit(user, lang);
      expect(await screen.findByRole('alert')).toHaveTextContent(tx(lang, 'locked'));
    });

    it('a dropped connection shows the network message', async () => {
      const { user } = renderApp({
        path: '/sign-in',
        lang,
        api: { ...unauthenticated, 'POST /api/v1/auth/login': 'network-error' },
      });
      await fillAndSubmit(user, lang);
      expect(await screen.findByRole('alert')).toHaveTextContent(translate(errors, lang, 'network'));
    });
  });

  it('the button is pending during the request and cannot be pressed twice', async () => {
    let release: () => void = () => {};
    const held = new Promise<MockReply>((resolve) => {
      release = () => resolve(apiError(401, 'invalid_credentials'));
    });
    const { user, api } = renderApp({
      path: '/sign-in',
      lang: 'en',
      api: { 'POST /api/v1/auth/login': () => held },
    });
    await fillAndSubmit(user, 'en');
    const button = screen.getByRole('button', { name: 'Signing in…' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    await user.click(button);
    release();
    await screen.findByRole('alert');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled());
    expect(api.calls.filter((call) => call.path === '/api/v1/auth/login')).toHaveLength(1);
  });
});
