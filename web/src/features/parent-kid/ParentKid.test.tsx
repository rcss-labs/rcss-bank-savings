import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { chartMessages } from '@/charts/messages';
import type { Home, Lang, Plan, Policy, User } from '@/lib/api';
import { formatDate, formatMoney, formatPercentBP } from '@/lib/format';
import { DIR, errors, translate } from '@/lib/i18n';
import { isolate } from '@/lib/i18n/isolate';
import { apiError } from '@/test/mockApi';
import { renderApp, TEST_PARENT } from '@/test/render';
import { parentKidMessages } from './messages';

const kid: User = {
  id: 2,
  role: 'kid',
  username: 'noa',
  display_name: 'Noa',
  language: 'en',
  pocket_money_agorot: 10000,
  min_saving_agorot: 2000,
  active: true,
  must_change_password: false,
};
const parent: User = { ...kid, id: 1, role: 'parent', username: 'dana', display_name: 'Dana' };

const home: Home = {
  total_saved: 41260,
  total_interest_earned: 5260,
  total_bonuses_earned: 0,
  plans: [
    {
      plan_id: 7,
      name: 'Bike',
      balance: 31260,
      current_rate_bp: 7959,
      matures_on: '2027-06-05',
      status: 'active',
      emblem: null,
      tax_rate_bp: 1000,
      net_if_ended_today: 30754,
      goal_name: 'Red bike',
      goal_amount: 90000,
      goal_remaining: 58740,
      goal_reached: false,
    },
    {
      plan_id: 8,
      name: "Grandma's gift",
      balance: 10000,
      current_rate_bp: 400,
      matures_on: '2028-12-05',
      status: 'active',
      emblem: null,
      tax_rate_bp: 0,
      net_if_ended_today: 10000,
    },
  ],
};

const plan = (overrides: Partial<Plan>): Plan => ({
  id: 7,
  kid_id: 2,
  plan_type_id: 1,
  name: 'Bike',
  goal_name: null,
  goal_amount_agorot: null,
  emblem: null,
  opened_on: '2026-06-05',
  bonus_until: '2026-12-05',
  matures_on: '2027-06-05',
  status: 'active',
  accepts_pocket_money: true,
  accepts_external: true,
  accepts_rollover: false,
  bonus_rate_bp: 400,
  bonus_months: 0,
  base_rate_bp: 400,
  term_months: 12,
  monthly_cap_agorot: null,
  total_cap_agorot: null,
  withdrawal_rule: 'free',
  penalty_months: 0,
  tax_rate_bp: 0,
  is_goal: false,
  ...overrides,
});
const plans: Plan[] = [
  plan({ id: 7 }),
  plan({ id: 8, name: "Grandma's gift" }),
  plan({ id: 5, name: 'Old camera', status: 'closed', matures_on: '2026-03-01' }),
];

const kidPolicy: Policy = {
  role: 'kid',
  min_length: 8,
  require_lower: true,
  require_upper: false,
  require_digit: false,
  require_symbol: false,
  allow_username: true,
  expiry_days: 0,
  max_failed_attempts: 5,
  lock_minutes: 10,
};
const parentPolicy: Policy = { ...kidPolicy, role: 'parent', min_length: 12, require_symbol: true };

type Options = { lang?: Lang; viewport?: 'phone' | 'desktop'; users?: User[]; path?: string; home?: Home };

function renderKid(options: Options = {}) {
  return renderApp({
    path: options.path ?? '/parent/kids/2',
    me: TEST_PARENT,
    lang: options.lang ?? 'en',
    viewport: options.viewport ?? 'desktop',
    api: {
      'GET /api/v1/users': { body: options.users ?? [parent, kid] },
      'GET /api/v1/kids/2/home': { body: options.home ?? home },
      'GET /api/v1/plans': { body: plans },
      'GET /api/v1/security/password-policies': { body: [parentPolicy, kidPolicy] },
      'PATCH /api/v1/users/2': (request) => ({ body: { ...kid, ...(request.body as object) } }),
    },
  });
}

const squash = (text: string | null | undefined) => (text ?? '').replace(/[\s⁨⁩‎‏]+/g, ' ');
const pageText = () => squash(document.body.textContent);
const t = (lang: Lang, key: keyof typeof parentKidMessages.en, params = {}) =>
  translate(parentKidMessages, lang, key, params);
const tErr = (lang: Lang, key: keyof typeof errors.en, params = {}) => translate(errors, lang, key, params);

const loaded = () => screen.findByRole('heading', { level: 1, name: 'Noa' });
const patches = (api: ReturnType<typeof renderKid>['api']) => api.calls.filter((c) => c.method === 'PATCH');

describe.each([
  ['he', 'phone'],
  ['he', 'desktop'],
  ['en', 'phone'],
  ['en', 'desktop'],
] as const)('parent kid screen (%s, %s)', (lang, viewport) => {
  it('shows every figure of the kid', async () => {
    renderKid({ lang, viewport });
    await loaded();
    expect(document.documentElement.dir).toBe(DIR[lang]);

    const text = pageText();
    for (const expected of [
      formatMoney(41260, lang), // total saved
      formatMoney(5260, lang), // interest earned
      formatMoney(31260, lang), // Bike balance
      formatMoney(90000, lang), // goal
      formatMoney(58740, lang), // left to the goal
      formatMoney(10000, lang), // second balance
      formatPercentBP(7959, lang),
      formatDate('2027-06-05', lang, 'month'),
      formatDate('2026-03-01', lang), // closed plan end date
      'noa',
      'Old camera',
      t(lang, 'plans_title'),
      t(lang, 'closed_title'),
      t(lang, 'settings_title'),
      t(lang, 'status_active'),
      t(lang, 'back'),
      t(lang, 'open_plan', { name: 'Noa' }),
    ]) {
      expect(text, expected).toContain(squash(expected));
    }
    expect(
      screen.getByRole('progressbar', { name: translate(chartMessages, lang, 'goal_progress') }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(t(lang, 'field_pocket_money'))).toHaveValue('100.00');
    expect(screen.getByLabelText(t(lang, 'field_min_saving'))).toHaveValue('20.00');
  });

  it('splits the total-saved figure', async () => {
    renderKid({ lang: 'en', viewport });
    await loaded();
    const minors = document.querySelectorAll('bdi .minor');
    expect(minors).toHaveLength(1);
    expect(minors[0]?.closest('bdi')?.textContent).toMatch(/^₪[\d,]+\.\d{2}$/);
  });
});

describe('parent kid screen', () => {
  it('shows bonuses as their own figure beside the interest-only one', async () => {
    renderKid({ home: { ...home, total_interest_earned: 5260, total_bonuses_earned: 900 } });
    await loaded();
    expect(pageText()).toContain(squash(`Earned in interest${formatMoney(5260, 'en')}`));
    expect(pageText()).toContain(squash(`Bonuses earned${formatMoney(900, 'en')}`));
  });

  it('draws the stamp chosen for each plan', async () => {
    renderKid({
      home: { ...home, plans: home.plans.map((p, i) => (i === 0 ? { ...p, emblem: 'rocket' } : p)) },
    });
    await loaded();
    expect(document.querySelector('svg[data-emblem="rocket"]')).toBeInTheDocument();
  });

  it('has no bonuses figure when the kid earned none', async () => {
    renderKid();
    await loaded();
    expect(pageText()).not.toContain('Bonuses earned');
  });

  it("shows the kid's plans with balances and links", async () => {
    renderKid();
    await loaded();
    const bike = screen.getByRole('link', { name: 'Bike' });
    expect(bike).toHaveAttribute('href', '/parent/plans/7');
    expect(screen.getByRole('link', { name: "Grandma's gift" })).toHaveAttribute('href', '/parent/plans/8');
    expect(pageText()).toContain(formatMoney(31260, 'en'));
    expect(screen.getByRole('link', { name: `Open a plan for ${isolate('Noa')}` })).toHaveAttribute(
      'href',
      '/parent/open-plan?kid=2',
    );
  });

  it('lists closed plans separately', async () => {
    renderKid();
    await loaded();
    expect(screen.queryByRole('link', { name: 'Old camera' })).toBeNull();
    expect(screen.getAllByRole('heading', { name: 'Closed plans' })).toHaveLength(1);
    const closed = screen.getByRole('table', { name: 'Closed plans' });
    expect(within(closed).getByText('Old camera')).toBeInTheDocument();
    expect(closed).toHaveTextContent(formatDate('2026-03-01', 'en'));
  });

  it('saves only the changed settings', async () => {
    const { api, user } = renderKid();
    await loaded();
    const save = screen.getByRole('button', { name: 'Save settings' });
    expect(save).toBeDisabled();

    const pocket = screen.getByLabelText('Monthly pocket money');
    await user.clear(pocket);
    await user.type(pocket, '150');
    expect(save).toBeEnabled();
    await user.click(save);

    await waitFor(() => expect(patches(api)).toHaveLength(1));
    expect(patches(api)[0]?.body).toEqual({ pocket_money_agorot: 15000 });
    expect(await screen.findByText('Settings saved.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save settings' })).toBeDisabled();
  });

  it('refuses a blank or too long name and an empty amount before sending', async () => {
    const { api, user } = renderKid();
    await loaded();
    const name = screen.getByLabelText('Display name');
    const save = screen.getByRole('button', { name: 'Save settings' });

    await user.clear(name);
    await user.type(name, '   ');
    await user.click(save);
    expect(await screen.findByText(t('en', 'error_name'))).toBeInTheDocument();

    await user.clear(name);
    await user.type(name, 'a'.repeat(101));
    await user.click(save);
    expect(screen.getByText(t('en', 'error_name'))).toBeInTheDocument();

    await user.clear(name);
    await user.type(name, 'Noa');
    await user.clear(screen.getByLabelText('Monthly pocket money'));
    await user.click(save);
    expect(await screen.findByText(t('en', 'error_amount'))).toBeInTheDocument();
    expect(patches(api)).toHaveLength(0);
  });

  it('refuses a minimum above the pocket money before sending', async () => {
    const { api, user } = renderKid();
    await loaded();
    const minimum = screen.getByLabelText('Minimum monthly saving');
    await user.clear(minimum);
    await user.type(minimum, '120');
    await user.click(screen.getByRole('button', { name: 'Save settings' }));

    expect(await screen.findByText(t('en', 'error_min_above_pocket'))).toBeInTheDocument();
    expect(patches(api)).toHaveLength(0);
  });

  it('isolates a Hebrew name inside an English sentence, in the heading and in the dialog', async () => {
    const hebrewKid = { ...kid, display_name: 'נועה' };
    const { user } = renderKid({ users: [parent, hebrewKid] });
    const heading = await screen.findByRole('heading', { level: 1, name: 'נועה' });
    expect(heading).not.toHaveAttribute('dir');
    expect(heading.querySelector('bdi')).toHaveAttribute('dir', 'auto');

    await user.click(screen.getByRole('button', { name: 'Deactivate account' }));
    expect(
      screen.getByRole('dialog', { name: `Deactivate the account of ${isolate('נועה')}?` }),
    ).toBeInTheDocument();
  });

  it('deactivating asks for confirmation and then sends active: false', async () => {
    const { api, user } = renderKid();
    await loaded();
    await user.click(screen.getByRole('button', { name: 'Deactivate account' }));

    const dialog = screen.getByRole('dialog', { name: `Deactivate the account of ${isolate('Noa')}?` });
    expect(dialog).toHaveTextContent('will no longer be able to sign in');
    expect(dialog).toHaveTextContent('keep earning');
    expect(patches(api)).toHaveLength(0);

    await user.click(within(dialog).getByRole('button', { name: 'Deactivate' }));
    await waitFor(() => expect(patches(api)).toHaveLength(1));
    expect(patches(api)[0]?.body).toEqual({ active: false });
    // The page shows the account the server returned.
    expect(await screen.findByRole('button', { name: 'Reactivate account' })).toBeInTheDocument();
    expect(screen.getByText('Account deactivated')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it("resetting the password shows the kid's rules and reports the failed ones", async () => {
    const { api, user } = renderKid();
    await loaded();
    api.set('POST /api/v1/users/2/password', apiError(400, 'password_policy_failed', { rules: ['lower'] }));
    await user.click(screen.getByRole('button', { name: 'Reset password' }));

    const dialog = screen.getByRole('dialog', { name: `Reset the password of ${isolate('Noa')}` });
    expect(dialog).toHaveTextContent(tErr('en', 'rule_min_length', { count: 8 }));
    expect(dialog).toHaveTextContent(tErr('en', 'rule_lower'));
    expect(dialog).not.toHaveTextContent('At least 12 characters'); // the parents' policy

    await user.type(within(dialog).getByLabelText('New temporary password'), '12345678');
    await user.click(within(dialog).getByRole('button', { name: 'Reset the password' }));

    await within(dialog).findByText('(not met)');
    const failed = within(dialog).getByText(tErr('en', 'rule_lower')).closest('li');
    expect(failed).toHaveTextContent('(not met)');
    expect(
      within(dialog)
        .getByText(tErr('en', 'rule_min_length', { count: 8 }))
        .closest('li'),
    ).not.toHaveTextContent('(not met)');
  });

  it('a successful reset says the kid must choose a new password', async () => {
    const { api, user } = renderKid();
    await loaded();
    api.set('POST /api/v1/users/2/password', { status: 204 });
    await user.click(screen.getByRole('button', { name: 'Reset password' }));
    const dialog = screen.getByRole('dialog', { name: `Reset the password of ${isolate('Noa')}` });
    expect(dialog).toHaveTextContent('At the next sign-in they choose their own password.');

    await user.type(within(dialog).getByLabelText('New temporary password'), 'kite-moon');
    await user.click(within(dialog).getByRole('button', { name: 'Reset the password' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByText(t('en', 'reset_done', { name: isolate('Noa') }))).toBeInTheDocument();
    const post = api.calls.find((c) => c.method === 'POST');
    expect(post?.body).toEqual({ password: 'kite-moon' });
  });

  it('a typed temporary password is gone when the dialog opens again', async () => {
    const { api, user } = renderKid();
    await loaded();
    const title = { name: `Reset the password of ${isolate('Noa')}` };
    await user.click(screen.getByRole('button', { name: 'Reset password' }));
    const dialog = screen.getByRole('dialog', title);
    await user.type(within(dialog).getByLabelText('New temporary password'), 'kite-moon');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    await user.click(screen.getByRole('button', { name: 'Reset password' }));
    const reopened = screen.getByRole('dialog', title);
    expect(within(reopened).getByLabelText('New temporary password')).toHaveValue('');
    expect(api.calls.some((call) => call.method === 'POST')).toBe(false);
  });

  it('an id that is a parent shows not found', async () => {
    renderApp({
      path: '/parent/kids/1',
      me: TEST_PARENT,
      lang: 'en',
      api: {
        'GET /api/v1/users': { body: [parent, kid] },
        'GET /api/v1/kids/1/home': apiError(404, 'not_found'),
        'GET /api/v1/plans?kid_id=1': { body: [] },
        'GET /api/v1/security/password-policies': { body: [] },
      },
    });
    expect(await screen.findByRole('heading', { level: 1, name: "We can't find that" })).toBeInTheDocument();
  });

  // The server refuses such an id with invalid_input, which is a retryable error, not "not found".
  it.each(['abc', '0', '-3'])('a hand-typed address with id %s shows not found', async (id) => {
    renderApp({
      path: `/parent/kids/${id}`,
      me: TEST_PARENT,
      lang: 'en',
      api: {
        'GET /api/v1/users': { body: [parent, kid] },
        [`GET /api/v1/kids/${Number(id)}/home`]: apiError(400, 'invalid_input'),
        'GET /api/v1/plans': apiError(400, 'invalid_input'),
        'GET /api/v1/security/password-policies': { body: [parentPolicy, kidPolicy] },
      },
    });
    expect(await screen.findByRole('heading', { level: 1, name: "We can't find that" })).toBeInTheDocument();
  });
});
