import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Policy } from '@/lib/api';
import { apiError, type MockReply, type MockRequest } from '@/test/mockApi';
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

const policiesRoute = (saveReply?: MockReply | ((request: MockRequest) => MockReply)) => ({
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

  describe.each([
    { label: 'Minimum length', min: 4, max: 128, below: '3', above: '129' },
    { label: 'Expiry in days', min: 0, max: 3650, below: '-1', above: '3651' },
    { label: 'Failed attempts before the lock', min: 1, max: 100, below: '0', above: '101' },
    { label: 'Lock time in minutes', min: 1, max: 1440, below: '0', above: '1441' },
  ])('$label', ({ label, min, max, below, above }) => {
    it.each([below, above])('refuses %s at the field and sends nothing', async (value) => {
      const { api, user } = renderSecurity('en');
      const parents = within(await section('Parents'));
      await user.clear(parents.getByLabelText(label));
      await user.type(parents.getByLabelText(label), value);
      await user.click(parents.getByRole('button', { name: 'Save policy' }));

      expect(await parents.findByText(`Enter a whole number from ${min} to ${max}.`)).toBeInTheDocument();
      expect(parents.getByLabelText(label)).toHaveAttribute('aria-invalid', 'true');
      expect(api.calls.filter((call) => call.method === 'PUT')).toHaveLength(0);
    });
  });

  it('sends every field at its lowest and highest allowed values', async () => {
    const { api, user } = renderSecurity(
      'en',
      'desktop',
      policiesRoute((request) => ({ body: request.body })),
    );
    const parents = within(await section('Parents'));
    const setField = async (label: string, value: string) => {
      await user.clear(parents.getByLabelText(label));
      await user.type(parents.getByLabelText(label), value);
    };

    await setField('Minimum length', '4');
    await setField('Expiry in days', '0');
    await setField('Failed attempts before the lock', '100');
    await setField('Lock time in minutes', '1440');
    await user.click(parents.getByRole('button', { name: 'Save policy' }));
    expect(await parents.findByText('Policy saved.')).toBeInTheDocument();

    await setField('Minimum length', '128');
    await setField('Expiry in days', '3650');
    await setField('Failed attempts before the lock', '1');
    await setField('Lock time in minutes', '1');
    await user.click(parents.getByRole('button', { name: 'Save policy' }));
    await waitFor(() => expect(api.calls.filter((call) => call.method === 'PUT')).toHaveLength(2));

    const bodies = api.calls.filter((call) => call.method === 'PUT').map((call) => call.body);
    expect(bodies[0]).toMatchObject({
      min_length: 4,
      expiry_days: 0,
      max_failed_attempts: 100,
      lock_minutes: 1440,
    });
    expect(bodies[1]).toMatchObject({
      min_length: 128,
      expiry_days: 3650,
      max_failed_attempts: 1,
      lock_minutes: 1,
    });
  });

  it('keeps the saved length in the rules while the typed length is out of range', async () => {
    const { user } = renderSecurity('en');
    const parents = within(await section('Parents'));
    const rules = within(parents.getByRole('list', { name: 'Password rules' }));

    await user.clear(parents.getByLabelText('Minimum length'));
    await user.type(parents.getByLabelText('Minimum length'), '3');

    expect(rules.getByText('At least 12 characters')).toBeInTheDocument();
    expect(rules.queryByText('At least 3 characters')).not.toBeInTheDocument();
  });

  it('keeps the username option out of the character-type group', async () => {
    renderSecurity('en');
    const parents = within(await section('Parents'));
    const types = within(parents.getByRole('group', { name: 'Required character types' }));

    expect(types.queryByLabelText('The password may contain the username')).not.toBeInTheDocument();
    expect(parents.getByLabelText('The password may contain the username')).toBeInTheDocument();
  });

  it('locks the inputs while a save is pending', async () => {
    const { user } = renderSecurity(
      'en',
      'desktop',
      policiesRoute({ body: { ...parentPolicy, min_length: 14 }, delayMs: 200 }),
    );
    const parents = within(await section('Parents'));
    await user.clear(parents.getByLabelText('Minimum length'));
    await user.type(parents.getByLabelText('Minimum length'), '14');
    await user.click(parents.getByRole('button', { name: 'Save policy' }));

    expect(parents.getByLabelText('Minimum length')).toHaveAttribute('readonly');
    expect(parents.getByLabelText('Digit')).toBeDisabled();
    expect(await parents.findByText('Policy saved.')).toBeInTheDocument();
    expect(parents.getByLabelText('Minimum length')).not.toHaveAttribute('readonly');
  });

  it('shows an error in place of a form whose policy is missing from the response', async () => {
    renderSecurity('en', 'desktop', {
      'GET /api/v1/security/password-policies': { body: [parentPolicy] },
    });
    const parents = within(await section('Parents'));
    expect(parents.getByLabelText('Minimum length')).toBeInTheDocument();
    expect(await screen.findByText('This policy could not be loaded.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Kids' })).not.toBeInTheDocument();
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
