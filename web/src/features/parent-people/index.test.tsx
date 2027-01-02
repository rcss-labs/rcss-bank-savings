import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Lang, Policy, User } from '@/lib/api';
import { DIR, translate } from '@/lib/i18n';
import { isolate } from '@/lib/i18n/isolate';
import { apiError } from '@/test/mockApi';
import { renderApp, renderWithLang, TEST_PARENT } from '@/test/render';
import { AddPersonDialog, ResetPasswordDialog } from './dialogs';
import { peopleMessages } from './messages';

const dana: User = {
  id: 1,
  role: 'parent',
  username: 'dana',
  display_name: 'Dana',
  language: 'en',
  pocket_money_agorot: 0,
  min_saving_agorot: 0,
  active: true,
  must_change_password: false,
};
const yuval: User = {
  id: 3,
  role: 'parent',
  username: 'yuval',
  display_name: 'Yuval',
  language: 'he',
  pocket_money_agorot: 0,
  min_saving_agorot: 0,
  active: true,
  must_change_password: false,
};
const noa: User = {
  id: 2,
  role: 'kid',
  username: 'noa',
  display_name: 'Noa',
  language: 'he',
  pocket_money_agorot: 5000,
  min_saving_agorot: 1000,
  active: true,
  must_change_password: true,
};
const lior: User = {
  id: 4,
  role: 'kid',
  username: 'lior',
  display_name: 'Lior',
  language: 'en',
  pocket_money_agorot: 0,
  min_saving_agorot: 0,
  active: false,
  must_change_password: false,
};

const parentPolicy: Policy = {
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
const kidPolicy: Policy = {
  ...parentPolicy,
  role: 'kid',
  min_length: 6,
  require_digit: false,
};

type Options = {
  lang?: Lang;
  viewport?: 'phone' | 'desktop';
  users?: User[];
  api?: Parameters<typeof renderApp>[0]['api'];
};

function renderPeople(options: Options = {}) {
  return renderApp({
    path: '/parent/people',
    me: TEST_PARENT,
    lang: options.lang ?? 'en',
    viewport: options.viewport ?? 'desktop',
    api: {
      'GET /api/v1/users': { body: options.users ?? [dana, yuval, noa, lior] },
      'GET /api/v1/security/password-policies': { body: [parentPolicy, kidPolicy] },
      ...options.api,
    },
  });
}

const t = (lang: Lang, key: Parameters<typeof translate<keyof typeof peopleMessages.en>>[2], params = {}) =>
  translate(peopleMessages, lang, key, params);

/** Waits for the data, not just the heading: the loading state already has the heading. */
async function loaded(lang: Lang = 'en') {
  return screen.findByRole('button', { name: t(lang, 'add_person') });
}

const parentsTable = () => screen.getByRole('list', { name: 'Parents' });
const kidsTable = () => screen.getByRole('list', { name: 'Kids' });
const rowOf = (list: HTMLElement, name: string) =>
  within(list)
    .getAllByRole('listitem')
    .find((row) => row.textContent?.includes(name)) as HTMLElement;

describe.each(['he', 'en'] as Lang[])('the people screen in %s', (lang) => {
  describe.each(['phone', 'desktop'] as const)('at %s width', (viewport) => {
    it('shows the heading, direction, both lists, every figure and every action', async () => {
      renderPeople({ lang, viewport });
      await loaded(lang);
      const page = within(screen.getByRole('main'));
      expect(document.documentElement.dir).toBe(DIR[lang]);

      for (const name of ['Dana', 'Yuval', 'Noa', 'Lior']) {
        expect(page.getByText(name)).toBeInTheDocument();
      }
      expect(page.getByText('dana')).toBeInTheDocument();
      expect(page.getByText(t(lang, 'status_deactivated'))).toBeInTheDocument();
      expect(page.getByText(t(lang, 'must_choose'))).toBeInTheDocument();
      expect(page.getByRole('button', { name: t(lang, 'add_person') })).toBeInTheDocument();
      expect(page.getAllByRole('button', { name: t(lang, 'edit') })).toHaveLength(2);
      expect(page.getAllByRole('button', { name: t(lang, 'reset') })).toHaveLength(3);
      expect(page.getAllByRole('button', { name: t(lang, 'deactivate') })).toHaveLength(3);
      expect(page.getByRole('button', { name: t(lang, 'reactivate') })).toBeInTheDocument();
      expect(page.getByRole('link', { name: t(lang, 'change_password') })).toBeInTheDocument();
    });
  });
});

describe('the people screen', () => {
  it('lists parents and kids with status', async () => {
    renderPeople();
    await loaded();
    expect(within(parentsTable()).getByText('Dana')).toBeInTheDocument();
    expect(within(parentsTable()).getByText('Yuval')).toBeInTheDocument();
    expect(within(kidsTable()).getByText('Noa')).toBeInTheDocument();
    expect(within(kidsTable()).getByText('Lior')).toBeInTheDocument();
    expect(within(rowOf(kidsTable(), 'Lior')).getByText('Deactivated')).toBeInTheDocument();
    expect(within(rowOf(kidsTable(), 'Noa')).getByText('Must choose a new password')).toBeInTheDocument();
    expect(within(rowOf(parentsTable(), 'Dana')).getByText('Active')).toBeInTheDocument();
  });

  it('adding a kid sends role, username, display name and password', async () => {
    const { api, user } = renderPeople({
      api: { 'POST /api/v1/users': { status: 201, body: { ...noa, id: 9, username: 'tamar' } } },
    });
    await loaded();
    await user.click(screen.getByRole('button', { name: 'Add a person' }));
    const dialog = screen.getByRole('dialog', { name: 'Add a person' });
    await user.type(within(dialog).getByLabelText('Username'), 'tamar');
    await user.type(within(dialog).getByLabelText('Display name'), 'Tamar');
    await user.clear(within(dialog).getByLabelText('Temporary password'));
    await user.type(within(dialog).getByLabelText('Temporary password'), 'river-Lamp-5521');
    await user.click(within(dialog).getByRole('button', { name: 'Add person' }));

    await waitFor(() =>
      expect(api.calls.find((call) => call.method === 'POST')?.body).toEqual({
        role: 'kid',
        username: 'tamar',
        display_name: 'Tamar',
        password: 'river-Lamp-5521',
      }),
    );
  });

  it('the rules shown follow the chosen role', async () => {
    const { user } = renderPeople();
    await loaded();
    await user.click(screen.getByRole('button', { name: 'Add a person' }));
    const dialog = screen.getByRole('dialog', { name: 'Add a person' });
    expect(within(dialog).getByText('At least 6 characters')).toBeInTheDocument();
    expect(within(dialog).queryByText('At least one digit')).not.toBeInTheDocument();

    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Role' }), 'parent');
    expect(within(dialog).getByText('At least 8 characters')).toBeInTheDocument();
    expect(within(dialog).queryByText('At least 6 characters')).not.toBeInTheDocument();
    expect(within(dialog).getByText('At least one digit')).toBeInTheDocument();
  });

  it('a taken username is reported on the field', async () => {
    const { user } = renderPeople({
      api: { 'POST /api/v1/users': apiError(409, 'username_taken') },
    });
    await loaded();
    await user.click(screen.getByRole('button', { name: 'Add a person' }));
    const dialog = screen.getByRole('dialog', { name: 'Add a person' });
    await user.type(within(dialog).getByLabelText('Username'), 'dana');
    await user.type(within(dialog).getByLabelText('Display name'), 'Dana two');
    await user.click(within(dialog).getByRole('button', { name: 'Add person' }));

    const username = await within(dialog).findByLabelText('Username');
    await waitFor(() => expect(username).toHaveAttribute('aria-invalid', 'true'));
    expect(username).toHaveAccessibleDescription(/already taken/);
  });

  it('failed policy rules are marked', async () => {
    const { user } = renderPeople({
      api: {
        'POST /api/v1/users': apiError(422, 'password_policy_failed', { rules: ['min_length', 'digit'] }),
      },
    });
    await loaded();
    await user.click(screen.getByRole('button', { name: 'Add a person' }));
    const dialog = screen.getByRole('dialog', { name: 'Add a person' });
    await user.type(within(dialog).getByLabelText('Username'), 'tamar');
    await user.type(within(dialog).getByLabelText('Display name'), 'Tamar');
    await user.click(within(dialog).getByRole('button', { name: 'Add person' }));

    await within(dialog).findByText('At least 6 characters');
    expect(within(dialog).getByText('At least 6 characters').closest('li')).toHaveTextContent('(not met)');
    expect(
      within(dialog)
        .getByText('At least one lowercase English letter (a–z).', { exact: false })
        .closest('li'),
    ).not.toHaveTextContent('(not met)');
  });

  it('your own row cannot be deactivated and says why', async () => {
    renderPeople();
    await loaded();
    const own = within(rowOf(parentsTable(), 'Dana')).getByRole('button', { name: 'Deactivate' });
    expect(own).toBeDisabled();
    expect(own).toHaveAccessibleDescription('You cannot deactivate your own account.');
  });

  it('your own row links to changing your password instead of resetting it', async () => {
    renderPeople();
    await loaded();
    const danaRow = rowOf(parentsTable(), 'Dana');
    expect(within(danaRow).getByRole('link', { name: 'Change password' })).toHaveAttribute(
      'href',
      '/change-password',
    );
    expect(within(danaRow).queryByRole('button', { name: 'Reset password' })).not.toBeInTheDocument();
  });

  it('last_parent is explained in words', async () => {
    const { user } = renderPeople({
      api: { 'PATCH /api/v1/users/3': apiError(409, 'last_parent') },
    });
    await loaded();
    await user.click(within(rowOf(parentsTable(), 'Yuval')).getByRole('button', { name: 'Deactivate' }));
    const dialog = screen.getByRole('dialog', { name: `Deactivate the account of ${isolate('Yuval')}?` });
    await user.click(within(dialog).getByRole('button', { name: 'Deactivate' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'At least one active parent must remain.',
    );
  });

  it('deactivating another parent asks first', async () => {
    const { api, user } = renderPeople({
      api: { 'PATCH /api/v1/users/3': { body: { ...yuval, active: false } } },
    });
    await loaded();
    await user.click(within(rowOf(parentsTable(), 'Yuval')).getByRole('button', { name: 'Deactivate' }));
    const dialog = screen.getByRole('dialog', { name: `Deactivate the account of ${isolate('Yuval')}?` });
    expect(api.calls.some((call) => call.method === 'PATCH')).toBe(false);

    await user.click(within(dialog).getByRole('button', { name: 'Deactivate' }));
    await waitFor(() =>
      expect(api.calls.find((call) => call.method === 'PATCH')?.body).toEqual({ active: false }),
    );
  });

  it("resetting someone's password reports success and that they must change it", async () => {
    const { api, user } = renderPeople({
      api: { 'POST /api/v1/users/2/password': { status: 204 } },
    });
    await loaded();
    await user.click(within(rowOf(kidsTable(), 'Noa')).getByRole('button', { name: 'Reset password' }));
    const dialog = screen.getByRole('dialog', { name: `Reset the password of ${isolate('Noa')}` });
    await user.type(within(dialog).getByLabelText('New temporary password'), 'river-Lamp-5521');
    await user.click(within(dialog).getByRole('button', { name: 'Reset the password' }));

    expect(await screen.findByText(new RegExp(`${isolate('Noa')}'s password was reset`))).toBeInTheDocument();
    expect(api.calls.find((call) => call.method === 'POST')?.body).toEqual({ password: 'river-Lamp-5521' });
  });

  it('kids link to their page', async () => {
    renderPeople();
    await loaded();
    expect(within(kidsTable()).getByRole('link', { name: 'Noa' })).toHaveAttribute('href', '/parent/kids/2');
  });
  it('closing a dialog returns focus to the button that opened it', async () => {
    const { user } = renderPeople({
      api: { 'POST /api/v1/users/2/password': { status: 204 } },
    });
    await loaded();
    const resetNoa = within(rowOf(kidsTable(), 'Noa')).getByRole('button', { name: 'Reset password' });

    // A browser moves focus into a modal dialog when it opens; jsdom does not, so do it here.
    await user.click(resetNoa);
    const opened = screen.getByRole('dialog', { name: `Reset the password of ${isolate('Noa')}` });
    await user.click(within(opened).getByLabelText('New temporary password'));
    await user.keyboard('{Escape}');
    expect(resetNoa).toHaveFocus();

    await user.click(resetNoa);
    const dialog = screen.getByRole('dialog', { name: `Reset the password of ${isolate('Noa')}` });
    await user.click(within(dialog).getByLabelText('New temporary password'));
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(resetNoa).toHaveFocus();

    await user.click(resetNoa);
    const reopened = screen.getByRole('dialog', { name: `Reset the password of ${isolate('Noa')}` });
    await user.click(within(reopened).getByLabelText('New temporary password'));
    await user.type(within(reopened).getByLabelText('New temporary password'), 'river-Lamp-5521');
    await user.click(within(reopened).getByRole('button', { name: 'Reset the password' }));
    await waitFor(() => expect(resetNoa).toHaveFocus());
  });

  it('the add dialog returns focus to Add a person on Escape', async () => {
    const { user } = renderPeople();
    await loaded();
    const addButton = screen.getByRole('button', { name: 'Add a person' });
    await user.click(addButton);
    await user.click(within(screen.getByRole('dialog', { name: 'Add a person' })).getByLabelText('Username'));
    await user.keyboard('{Escape}');
    expect(addButton).toHaveFocus();
  });

  it('a username over 64 characters is refused before anything is sent', async () => {
    const { api, user } = renderPeople();
    await loaded();
    await user.click(screen.getByRole('button', { name: 'Add a person' }));
    const dialog = screen.getByRole('dialog', { name: 'Add a person' });
    await user.type(within(dialog).getByLabelText('Username'), 'a'.repeat(65));
    await user.type(within(dialog).getByLabelText('Display name'), 'Tamar');
    await user.click(within(dialog).getByRole('button', { name: 'Add person' }));

    expect(within(dialog).getByLabelText('Username')).toHaveAccessibleDescription(/Up to 64 characters/);
    expect(api.calls.some((call) => call.method === 'POST')).toBe(false);
  });

  it('a display name that is blank after trimming is refused before anything is sent', async () => {
    const { api, user } = renderPeople();
    await loaded();
    await user.click(screen.getByRole('button', { name: 'Add a person' }));
    const dialog = screen.getByRole('dialog', { name: 'Add a person' });
    await user.type(within(dialog).getByLabelText('Username'), 'tamar');
    await user.type(within(dialog).getByLabelText('Display name'), '   ');
    await user.click(within(dialog).getByRole('button', { name: 'Add person' }));

    expect(within(dialog).getByLabelText('Display name')).toHaveAccessibleDescription(
      /This field is required/,
    );
    expect(api.calls.some((call) => call.method === 'POST')).toBe(false);
  });

  it('the display name limit counts characters, not UTF-16 units', async () => {
    const { api, user } = renderPeople();
    await loaded();
    await user.click(screen.getByRole('button', { name: 'Add a person' }));
    const dialog = screen.getByRole('dialog', { name: 'Add a person' });
    await user.type(within(dialog).getByLabelText('Username'), 'tamar');
    await user.type(within(dialog).getByLabelText('Display name'), '😀'.repeat(101));
    await user.click(within(dialog).getByRole('button', { name: 'Add person' }));

    expect(within(dialog).getByLabelText('Display name')).toHaveAccessibleDescription(/Up to 100 characters/);
    expect(api.calls.some((call) => call.method === 'POST')).toBe(false);
  });

  it('names are trimmed before sending', async () => {
    const { api, user } = renderPeople({
      api: { 'POST /api/v1/users': { status: 201, body: { ...noa, id: 9 } } },
    });
    await loaded();
    await user.click(screen.getByRole('button', { name: 'Add a person' }));
    const dialog = screen.getByRole('dialog', { name: 'Add a person' });
    await user.type(within(dialog).getByLabelText('Username'), '  tamar  ');
    await user.type(within(dialog).getByLabelText('Display name'), '  Tamar ');
    await user.type(within(dialog).getByLabelText('Temporary password'), 'river-Lamp-5521');
    await user.click(within(dialog).getByRole('button', { name: 'Add person' }));

    await waitFor(() =>
      expect(api.calls.find((call) => call.method === 'POST')?.body).toMatchObject({
        username: 'tamar',
        display_name: 'Tamar',
      }),
    );
  });

  it('the username hint is advice: a username that is not English is still sent', async () => {
    const { api, user } = renderPeople({
      api: { 'POST /api/v1/users': { status: 201, body: { ...noa, id: 9 } } },
    });
    await loaded();
    await user.click(screen.getByRole('button', { name: 'Add a person' }));
    const dialog = screen.getByRole('dialog', { name: 'Add a person' });
    expect(within(dialog).getByText('Easiest to type: English letters, no spaces')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Username'), 'תמר');
    await user.type(within(dialog).getByLabelText('Display name'), 'Tamar');
    await user.click(within(dialog).getByRole('button', { name: 'Add person' }));

    await waitFor(() =>
      expect(api.calls.find((call) => call.method === 'POST')?.body).toMatchObject({ username: 'תמר' }),
    );
  });

  it('editing a parent refuses a blank display name before sending', async () => {
    const { api, user } = renderPeople();
    await loaded();
    await user.click(within(rowOf(parentsTable(), 'Yuval')).getByRole('button', { name: 'Edit' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit details' });
    await user.clear(within(dialog).getByLabelText('Display name'));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    expect(within(dialog).getByLabelText('Display name')).toHaveAccessibleDescription(
      /This field is required/,
    );
    expect(api.calls.some((call) => call.method === 'PATCH')).toBe(false);
  });

  it('a failed session refresh after saving your own row is shown in the dialog', async () => {
    const { api, user } = renderPeople({
      api: { 'PATCH /api/v1/users/1': { body: { ...dana, display_name: 'Dana R' } } },
    });
    await loaded();
    api.set('GET /api/v1/auth/me', apiError(503, 'internal'));
    await user.click(within(rowOf(parentsTable(), 'Dana')).getByRole('button', { name: 'Edit' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit details' });
    const name = within(dialog).getByLabelText('Display name');
    await user.clear(name);
    await user.type(name, 'Dana R');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Something went wrong on our side.');
  });

  it('Reset is disabled with a reason when the role has no password policy', async () => {
    renderPeople({ api: { 'GET /api/v1/security/password-policies': { body: [parentPolicy] } } });
    await loaded();
    const reset = within(rowOf(kidsTable(), 'Noa')).getByRole('button', { name: 'Reset password' });
    expect(reset).toBeDisabled();
    expect(reset).toHaveAccessibleDescription('The password rules did not load');
  });
  it('an empty temporary password is refused before anything is sent', async () => {
    const { api, user } = renderPeople();
    await loaded();
    await user.click(within(rowOf(kidsTable(), 'Noa')).getByRole('button', { name: 'Reset password' }));
    const dialog = screen.getByRole('dialog', { name: `Reset the password of ${isolate('Noa')}` });
    await user.click(within(dialog).getByRole('button', { name: 'Reset the password' }));

    expect(within(dialog).getByLabelText('New temporary password')).toHaveAccessibleDescription(
      /Enter a temporary password/,
    );
    expect(api.calls.some((call) => call.method === 'POST')).toBe(false);
  });

  it("a kid's dialog says the plans keep earning, a parent's does not", async () => {
    const { user } = renderPeople();
    await loaded();
    await user.click(within(rowOf(kidsTable(), 'Noa')).getByRole('button', { name: 'Deactivate' }));
    const kidDialog = screen.getByRole('dialog', { name: `Deactivate the account of ${isolate('Noa')}?` });
    expect(kidDialog).toHaveTextContent('Their plans keep earning interest');
    await user.click(within(kidDialog).getByRole('button', { name: 'Cancel' }));

    await user.click(within(rowOf(parentsTable(), 'Yuval')).getByRole('button', { name: 'Deactivate' }));
    const parentDialog = screen.getByRole('dialog', {
      name: `Deactivate the account of ${isolate('Yuval')}?`,
    });
    expect(parentDialog).toHaveTextContent('After deactivation this account cannot sign in.');
    expect(parentDialog).not.toHaveTextContent('keep earning');
  });

  // Every way of closing ends in `open={false}`, so the same dialog instance is closed and opened again here.
  it.each([
    [
      'reset',
      'New temporary password',
      (open: boolean) => (
        <ResetPasswordDialog
          open={open}
          user={noa}
          policy={kidPolicy}
          closeLabel="Close"
          onClose={() => {}}
          onReset={() => {}}
        />
      ),
    ],
    [
      'add',
      'Temporary password',
      (open: boolean) => (
        <AddPersonDialog
          open={open}
          policies={[kidPolicy]}
          closeLabel="Close"
          onClose={() => {}}
          onAdded={() => {}}
        />
      ),
    ],
  ])('the %s dialog drops the typed password as soon as it closes', async (_, label, dialog) => {
    const user = userEvent.setup();
    const view = renderWithLang(dialog(true), 'en');
    await user.type(screen.getByLabelText(label), 'kite-moon');
    view.rerender(dialog(false));
    view.rerender(dialog(true));
    expect(screen.getByLabelText(label)).toHaveValue('');
  });

  it('the page heading is the same element before and after the list loads', async () => {
    renderPeople();
    const heading = await screen.findByRole('heading', { level: 1, name: 'People' });
    await loaded();
    expect(heading).toBeInTheDocument();
  });
});
