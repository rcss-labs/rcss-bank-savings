import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Policy } from '@/lib/api';
import { apiError } from '@/test/mockApi';
import { renderApp, TEST_KID, TEST_PARENT } from '@/test/render';

const policy: Policy = {
  role: 'parent',
  min_length: 8,
  require_lower: true,
  require_upper: false,
  require_digit: true,
  require_symbol: false,
  allow_username: false,
  expiry_days: 0,
  max_failed_attempts: 5,
  lock_minutes: 15,
};
const kidPolicy: Policy = { ...policy, role: 'kid' };

const LOWER_RULE = /At least one lowercase English letter/;

const policyRoute = (value: Policy) => ({ 'GET /api/v1/security/password-policy': { body: value } });

async function fillPasswords(
  user: ReturnType<typeof renderApp>['user'],
  values: { current?: string; next?: string; repeat?: string },
) {
  const currentField = await screen.findByLabelText('Current password');
  if (values.current) await user.type(currentField, values.current);
  if (values.next) await user.type(screen.getByLabelText('New password'), values.next);
  if (values.repeat) await user.type(screen.getByLabelText('Repeat the new password'), values.repeat);
}

const ruleItem = (text: string | RegExp) => screen.getByText(text).closest('li') as HTMLElement;

describe('change-password', () => {
  it('lists the policy rules and ticks them as the password is typed', async () => {
    const { user } = renderApp({
      path: '/change-password',
      me: TEST_PARENT,
      lang: 'en',
      api: policyRoute(policy),
    });
    await screen.findByText('At least 8 characters');
    for (const rule of ['At least 8 characters', LOWER_RULE, 'At least one digit']) {
      expect(within(ruleItem(rule)).getByText('(not met)')).toBeInTheDocument();
    }
    expect(screen.queryByText('At least one uppercase', { exact: false })).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('New password'), 'kayak2026');
    expect(within(ruleItem('At least 8 characters')).getByText('(met)')).toBeInTheDocument();
    expect(within(ruleItem(LOWER_RULE)).getByText('(met)')).toBeInTheDocument();
    expect(within(ruleItem('At least one digit')).getByText('(met)')).toBeInTheDocument();
    expect(
      within(ruleItem('The password cannot contain the username')).getByText('(met)'),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText('New password'), 'dana');
    expect(
      within(ruleItem('The password cannot contain the username')).getByText('(not met)'),
    ).toBeInTheDocument();
  });

  it('tells a kid that the lowercase rule needs an English letter', async () => {
    renderApp({ path: '/change-password', me: TEST_KID, lang: 'en', api: policyRoute(kidPolicy) });
    expect(await screen.findByText(LOWER_RULE)).toBeInTheDocument();
    expect(screen.getByText(/switch to the English keyboard/i)).toBeInTheDocument();
  });

  it('does not show the keyboard note to a parent', async () => {
    renderApp({ path: '/change-password', me: TEST_PARENT, lang: 'en', api: policyRoute(policy) });
    await screen.findByText(LOWER_RULE);
    expect(screen.queryByText(/switch to the English keyboard/i)).not.toBeInTheDocument();
  });

  it('the two new passwords must match before submit', async () => {
    const { user, api } = renderApp({
      path: '/change-password',
      me: TEST_PARENT,
      lang: 'en',
      api: policyRoute(policy),
    });
    await fillPasswords(user, { current: 'old-password', next: 'kayak2026x', repeat: 'kayak2026' });
    expect(await screen.findByText('The two passwords do not match')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save password' }));
    expect(api.calls.some((call) => call.path === '/api/v1/me/password')).toBe(false);
  });

  it('asks to repeat the new password when the repeat field is empty', async () => {
    const { user, api } = renderApp({
      path: '/change-password',
      me: TEST_PARENT,
      lang: 'en',
      api: policyRoute(policy),
    });
    await fillPasswords(user, { current: 'old-password', next: 'kayak2026x' });
    await user.click(screen.getByRole('button', { name: 'Save password' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Repeat the new password');
    expect(screen.queryByText('The two passwords do not match')).not.toBeInTheDocument();
    expect(api.calls.some((call) => call.path === '/api/v1/me/password')).toBe(false);
  });

  it('asks for the current password before sending', async () => {
    const { user, api } = renderApp({
      path: '/change-password',
      me: TEST_PARENT,
      lang: 'en',
      api: policyRoute(policy),
    });
    await fillPasswords(user, { next: 'kayak2026x', repeat: 'kayak2026x' });
    await user.click(screen.getByRole('button', { name: 'Save password' }));
    expect(await screen.findByText('Enter your current password')).toBeInTheDocument();
    expect(api.calls.some((call) => call.path === '/api/v1/me/password')).toBe(false);
  });

  it('policy failures from the server mark the failed rules', async () => {
    const { user } = renderApp({
      path: '/change-password',
      me: TEST_PARENT,
      lang: 'en',
      api: {
        ...policyRoute(policy),
        'POST /api/v1/me/password': apiError(400, 'password_policy_failed', { rules: ['digit'] }),
      },
    });
    await fillPasswords(user, { current: 'old-password', next: 'kayak2026x', repeat: 'kayak2026x' });
    expect(within(ruleItem('At least one digit')).getByText('(met)')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save password' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'That password does not meet the password rules.',
    );
    expect(within(ruleItem('At least one digit')).getByText('(not met)')).toBeInTheDocument();
    expect(within(ruleItem('At least 8 characters')).getByText('(met)')).toBeInTheDocument();

    await user.type(screen.getByLabelText('New password'), '1');
    expect(within(ruleItem('At least one digit')).getByText('(met)')).toBeInTheDocument();
    expect(screen.queryByText('That password does not meet the password rules.')).not.toBeInTheDocument();
  });

  it('a wrong current password is shown on that field', async () => {
    const { user } = renderApp({
      path: '/change-password',
      me: TEST_PARENT,
      lang: 'en',
      api: { ...policyRoute(policy), 'POST /api/v1/me/password': apiError(401, 'invalid_credentials') },
    });
    await fillPasswords(user, { current: 'wrong', next: 'kayak2026x', repeat: 'kayak2026x' });
    await user.click(screen.getByRole('button', { name: 'Save password' }));
    expect(await screen.findByText('The current password is wrong.')).toBeInTheDocument();
    expect(screen.getByLabelText('Current password')).toHaveAccessibleDescription(
      'The current password is wrong.',
    );
  });

  it('shows the unchanged and locked failures', async () => {
    const { user } = renderApp({
      path: '/change-password',
      me: TEST_PARENT,
      lang: 'en',
      api: {
        ...policyRoute(policy),
        'POST /api/v1/me/password': (request) =>
          (request.body as { new_password: string }).new_password === 'same-password1'
            ? apiError(400, 'password_unchanged')
            : apiError(423, 'account_locked'),
      },
    });
    await fillPasswords(user, {
      current: 'same-password1',
      next: 'same-password1',
      repeat: 'same-password1',
    });
    await user.click(screen.getByRole('button', { name: 'Save password' }));
    expect(await screen.findByText(/same as the current one/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('New password'), 'x');
    await user.type(screen.getByLabelText('Repeat the new password'), 'x');
    await user.click(screen.getByRole('button', { name: 'Save password' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('locked');
  });

  it('success refreshes the session and leaves the screen', async () => {
    let changed = false;
    const { user, api } = renderApp({
      path: '/change-password',
      me: { ...TEST_PARENT, password_change_required: true },
      lang: 'en',
      api: {
        ...policyRoute(policy),
        'GET /api/v1/auth/me': () => ({ body: { ...TEST_PARENT, password_change_required: !changed } }),
        'POST /api/v1/me/password': () => {
          changed = true;
          return { status: 204 };
        },
        'GET /api/v1/overview': { body: { kids: [] } },
      },
    });
    await fillPasswords(user, { current: 'temporary-1', next: 'kayak2026x', repeat: 'kayak2026x' });
    await user.click(screen.getByRole('button', { name: 'Save password' }));
    expect(await screen.findByRole('heading', { name: 'Overview' })).toBeInTheDocument();
    expect(screen.getByText('Your password was changed.')).toBeInTheDocument();
    expect(api.calls.find((call) => call.path === '/api/v1/me/password')?.body).toEqual({
      current_password: 'temporary-1',
      new_password: 'kayak2026x',
    });
  });

  it('when forced, there is no navigation except sign out', async () => {
    const { user } = renderApp({
      path: '/',
      me: { ...TEST_KID, password_change_required: true },
      lang: 'en',
      api: { ...policyRoute(kidPolicy), 'POST /api/v1/auth/logout': { status: 204 } },
    });
    expect(await screen.findByText('You need to choose a new password')).toBeInTheDocument();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(
      screen.queryAllByRole('link').filter((link) => !link.getAttribute('href')?.startsWith('#')),
    ).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('a voluntary change shows the shell and a back link', async () => {
    renderApp({ path: '/change-password', me: TEST_PARENT, lang: 'en', api: policyRoute(policy) });
    expect(await screen.findByRole('heading', { name: 'Change password' })).toBeInTheDocument();
    expect(screen.getByRole('navigation')).toBeInTheDocument();
    // The app header signs out; the page itself offers it only when the change is forced.
    expect(
      within(screen.getByRole('main')).queryByRole('button', { name: 'Sign out' }),
    ).not.toBeInTheDocument();
  });
});
