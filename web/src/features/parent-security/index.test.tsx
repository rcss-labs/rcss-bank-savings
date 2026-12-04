import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Policy } from '@/lib/api';
import { apiError, type MockReply } from '@/test/mockApi';
import { renderScreen, TEST_PARENT } from '@/test/render';
import ParentSecurity from './index';

const parentPolicy: Policy = {
  role: 'parent',
  min_length: 12,
  require_lower: true,
  require_upper: false,
  require_digit: true,
  require_symbol: false,
  allow_username: false,
  expiry_days: 0,
  max_failed_attempts: 5,
  lock_minutes: 15,
};
const kidPolicy: Policy = {
  role: 'kid',
  min_length: 8,
  require_lower: true,
  require_upper: false,
  require_digit: false,
  require_symbol: false,
  allow_username: false,
  expiry_days: 0,
  max_failed_attempts: 5,
  lock_minutes: 5,
};

const policiesRoute = (saveReply?: MockReply) => ({
  'GET /api/v1/security/password-policies': { body: [parentPolicy, kidPolicy] },
  ...(saveReply ? { 'PUT /api/v1/security/password-policies/parent': saveReply } : {}),
});

function renderSecurity(lang: 'he' | 'en', viewport: 'phone' | 'desktop' = 'desktop', api = policiesRoute()) {
  return renderScreen(<ParentSecurity />, { me: TEST_PARENT, lang, viewport, api, path: '/parent/security' });
}

const section = (name: string) => screen.findByRole('region', { name });

describe('parent security', () => {
  describe.each(['he', 'en'] as const)('in %s', (lang) => {
    describe.each(['phone', 'desktop'] as const)('on a %s', (viewport) => {
      it('shows the heading, both forms and every field and action', async () => {
        renderSecurity(lang, viewport);
        expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
        expect(document.documentElement.dir).toBe(lang === 'he' ? 'rtl' : 'ltr');

        for (const name of lang === 'he' ? ['הורים', 'ילדים'] : ['Parents', 'Kids']) {
          const form = within(await section(name));
          expect(form.getByLabelText(/Minimum length|אורך מינימלי/)).toBeInTheDocument();
          expect(form.getAllByRole('checkbox')).toHaveLength(5);
          expect(form.getByLabelText(/Expiry in days|תוקף בימים/)).toBeInTheDocument();
          expect(form.getByLabelText(/Failed attempts before the lock|ניסיונות כושלים/)).toBeInTheDocument();
          expect(form.getByLabelText(/Lock time in minutes|משך הנעילה/)).toBeInTheDocument();
          expect(form.getByRole('button', { name: /Save policy|שמירת מדיניות/ })).toBeInTheDocument();
        }
      });
    });
  });

  it('loads both policies into their forms', async () => {
    renderSecurity('en');
    const parents = within(await section('Parents'));
    expect(parents.getByLabelText('Minimum length')).toHaveValue('12');
    expect(parents.getByLabelText('Expiry in days')).toHaveValue('0');
    expect(parents.getByLabelText('Failed attempts before the lock')).toHaveValue('5');
    expect(parents.getByLabelText('Lock time in minutes')).toHaveValue('15');
    expect(parents.getByLabelText('Lowercase English letter (a–z)')).toBeChecked();
    expect(parents.getByLabelText('Digit')).toBeChecked();
    expect(parents.getByLabelText('Uppercase English letter (A–Z)')).not.toBeChecked();

    const kids = within(await section('Kids'));
    expect(kids.getByLabelText('Minimum length')).toHaveValue('8');
    expect(kids.getByLabelText('Lock time in minutes')).toHaveValue('5');
    expect(kids.getByLabelText('Digit')).not.toBeChecked();
    expect(kids.getByLabelText('Lowercase English letter (a–z)')).toBeChecked();
    expect(kids.getByRole('button', { name: 'Save policy' })).toBeDisabled();
  });

  it('saves every field of the edited policy and leaves the other alone', async () => {
    const { api, user } = renderSecurity(
      'en',
      'desktop',
      policiesRoute({ body: { ...parentPolicy, min_length: 14, expiry_days: 90 } }),
    );
    const parents = within(await section('Parents'));
    const save = parents.getByRole('button', { name: 'Save policy' });

    await user.clear(parents.getByLabelText('Minimum length'));
    await user.type(parents.getByLabelText('Minimum length'), '14');
    await user.click(parents.getByLabelText('Uppercase English letter (A–Z)'));
    await user.click(parents.getByLabelText('The password may contain the username'));
    await user.clear(parents.getByLabelText('Expiry in days'));
    await user.type(parents.getByLabelText('Expiry in days'), '90');
    await user.clear(parents.getByLabelText('Failed attempts before the lock'));
    await user.type(parents.getByLabelText('Failed attempts before the lock'), '3');
    await user.clear(parents.getByLabelText('Lock time in minutes'));
    await user.type(parents.getByLabelText('Lock time in minutes'), '30');
    await user.click(save);

    const puts = api.calls.filter((call) => call.method === 'PUT');
    expect(puts).toHaveLength(1);
    expect(puts[0]?.path).toBe('/api/v1/security/password-policies/parent');
    expect(puts[0]?.body).toEqual({
      min_length: 14,
      require_lower: true,
      require_upper: true,
      require_digit: true,
      require_symbol: false,
      allow_username: true,
      expiry_days: 90,
      max_failed_attempts: 3,
      lock_minutes: 30,
    });
    expect(await within(await section('Parents')).findByText('Policy saved.')).toBeInTheDocument();
    expect(within(await section('Kids')).queryByText('Policy saved.')).not.toBeInTheDocument();
  });

  it('refuses out-of-range values at the field', async () => {
    const { api, user } = renderSecurity('en');
    const parents = within(await section('Parents'));

    await user.clear(parents.getByLabelText('Minimum length'));
    await user.type(parents.getByLabelText('Minimum length'), '3');
    await user.click(parents.getByRole('button', { name: 'Save policy' }));

    expect(await parents.findByText('Enter a whole number from 4 to 128.')).toBeInTheDocument();
    expect(parents.getByLabelText('Minimum length')).toHaveAttribute('aria-invalid', 'true');
    expect(api.calls.filter((call) => call.method === 'PUT')).toHaveLength(0);
  });

  it('shows the plain-words rules as the form changes', async () => {
    const { user } = renderSecurity('en');
    const parents = within(await section('Parents'));
    const rules = within(parents.getByRole('list', { name: 'Password rules' }));

    expect(rules.getByText('At least 12 characters')).toBeInTheDocument();
    expect(rules.getByText(/At least one digit/)).toBeInTheDocument();
    expect(rules.queryByText(/At least one symbol/)).not.toBeInTheDocument();

    await user.clear(parents.getByLabelText('Minimum length'));
    await user.type(parents.getByLabelText('Minimum length'), '10');
    await user.click(parents.getByLabelText('Digit'));
    await user.click(parents.getByLabelText('Symbol'));
    await user.click(parents.getByLabelText('The password may contain the username'));

    expect(rules.getByText('At least 10 characters')).toBeInTheDocument();
    expect(rules.queryByText(/At least one digit/)).not.toBeInTheDocument();
    expect(rules.getByText(/At least one symbol/)).toBeInTheDocument();
    expect(rules.queryByText('The password cannot contain the username')).not.toBeInTheDocument();
  });

  it('explains what tightening does', async () => {
    renderSecurity('en');
    expect(
      await screen.findByText(
        'A user whose password no longer meets the rules must choose a new one at the next sign-in.',
      ),
    ).toBeInTheDocument();
  });

  it('says that 0 days means the password never expires', async () => {
    renderSecurity('en');
    const parents = within(await section('Parents'));
    const kids = within(await section('Kids'));
    expect(parents.getByText('0 means the password never expires')).toBeInTheDocument();
    expect(kids.getByText('0 means the password never expires')).toBeInTheDocument();
    expect(parents.getByLabelText('Expiry in days')).toHaveAccessibleDescription(
      '0 means the password never expires',
    );
  });

  it('reports a failed save in words and keeps the edit', async () => {
    const { user } = renderSecurity('en', 'desktop', policiesRoute(apiError(500, 'internal')));
    const parents = within(await section('Parents'));
    await user.clear(parents.getByLabelText('Minimum length'));
    await user.type(parents.getByLabelText('Minimum length'), '14');
    await user.click(parents.getByRole('button', { name: 'Save policy' }));

    expect(await parents.findByRole('alert')).toHaveTextContent(/.+/);
    expect(parents.getByLabelText('Minimum length')).toHaveValue('14');
    expect(parents.getByRole('button', { name: 'Save policy' })).toBeEnabled();
  });
});
