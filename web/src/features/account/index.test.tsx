import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { apiError } from '@/test/mockApi';
import { renderApp, TEST_KID, TEST_PARENT } from '@/test/render';

// The app header has its own language switch and sign out; these are the account page's.
const page = () => within(screen.getByRole('main'));
const ready = () => screen.findByRole('heading', { name: 'My account' });

describe('account', () => {
  it('shows the name and username read-only and links to the password change', async () => {
    renderApp({ path: '/account', me: TEST_PARENT, lang: 'en' });
    expect(await screen.findByRole('heading', { name: 'My account' })).toBeInTheDocument();
    expect(screen.getByText('dana')).toBeInTheDocument();
    expect(screen.getAllByText('Dana').length).toBeGreaterThan(0);
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Change password' })).toHaveAttribute('href', '/change-password');
  });

  it('changing the language saves it and flips the direction', async () => {
    const { user, api } = renderApp({
      path: '/account',
      me: TEST_KID,
      lang: 'en',
      api: { 'PATCH /api/v1/me': { body: { language: 'he' } } },
    });
    await ready();
    await user.click(page().getByRole('button', { name: 'עברית' }));
    expect(document.documentElement).toHaveAttribute('dir', 'rtl');
    expect(await screen.findByRole('heading', { name: 'החשבון שלי' })).toBeInTheDocument();
    expect(api.calls.find((call) => call.method === 'PATCH')?.body).toEqual({ language: 'he' });
    expect(localStorage.getItem('bank.lang')).toBe('he');
  });

  it('shows the failure when the language cannot be saved', async () => {
    const { user } = renderApp({
      path: '/account',
      me: TEST_KID,
      lang: 'en',
      api: { 'PATCH /api/v1/me': 'network-error' },
    });
    await ready();
    await user.click(page().getByRole('button', { name: 'עברית' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('There was no answer from the server');
  });

  it('sign out returns to sign-in', async () => {
    const { user, api } = renderApp({
      path: '/account',
      me: TEST_PARENT,
      lang: 'en',
      api: { 'POST /api/v1/auth/logout': { status: 204 } },
    });
    await ready();
    await user.click(page().getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(api.calls.some((call) => call.path === '/api/v1/auth/logout')).toBe(true);
    expect(screen.queryByText('You were signed out. Sign in to continue.')).not.toBeInTheDocument();
  });

  it('shows an error when sign out fails', async () => {
    const { user } = renderApp({
      path: '/account',
      me: TEST_PARENT,
      lang: 'en',
      api: { 'POST /api/v1/auth/logout': apiError(500, 'internal') },
    });
    await ready();
    await user.click(page().getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'My account' })).toBeInTheDocument();
  });
});
