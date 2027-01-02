import { readFileSync } from 'node:fs';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { clearSlots, registerSlot } from '@/app/slots';
import type { Entry, EntryKind, Lang, Plan, PlanSummary, Series, Source, User } from '@/lib/api';
import { formatDate, formatDateTime, formatMoney } from '@/lib/format';
import { entries as entriesCatalog, translate } from '@/lib/i18n';
import { statementMessages } from '@/statement/messages';
import { renderApp, TEST_PARENT } from '@/test/render';
import { parentPlanMessages } from './messages';

afterEach(clearSlots);

const plan: Plan = {
  id: 7,
  kid_id: 2,
  plan_type_id: 1,
  name: 'Bike',
  goal_name: 'Red bike',
  goal_amount_agorot: 90000,
  emblem: null,
  opened_on: '2026-06-05',
  bonus_until: '2027-06-04',
  matures_on: '2027-12-04',
  status: 'active',
  accepts_pocket_money: true,
  accepts_external: true,
  accepts_rollover: false,
  bonus_rate_bp: 7959,
  bonus_months: 12,
  base_rate_bp: 400,
  term_months: 18,
  monthly_cap_agorot: 20000,
  total_cap_agorot: 150000,
  withdrawal_rule: 'penalty',
  penalty_months: 2,
  tax_rate_bp: 1000,
  is_goal: true,
};

const summary: PlanSummary = {
  plan_id: 7,
  status: 'active',
  today: '2026-12-04',
  balance_agorot: 31260,
  deposits_total_agorot: 26000,
  profit_agorot: 5260,
  interest_earned_agorot: 5060,
  bonuses_earned_agorot: 0,
  current_rate_bp: 7959,
  net_if_ended_today_agorot: 30754,
  earliest_deposit_date: '2026-12-01',
  monthly_cap_remaining_agorot: 16000,
  total_cap_remaining_agorot: 118000,
  goal_remaining_agorot: 58740,
  goal_reached: false,
};

const series: Series = {
  history: [
    { date: '2026-06-05', balance: 8000 },
    { date: '2026-12-04', balance: 31260 },
  ],
  projection: [
    { date: '2026-12-04', balance: 31260 },
    { date: '2027-06-04', balance: 41891 },
  ],
};

const users: User[] = [
  {
    id: 1,
    role: 'parent',
    username: 'dana',
    display_name: 'Dana',
    language: 'en',
    pocket_money_agorot: 0,
    min_saving_agorot: 0,
    active: true,
    must_change_password: false,
  },
  {
    id: 2,
    role: 'kid',
    username: 'noa',
    display_name: 'Noa',
    language: 'en',
    pocket_money_agorot: 0,
    min_saving_agorot: 0,
    active: true,
    must_change_password: false,
  },
];

let nextId = 100;
const entry = (overrides: Partial<Entry>): Entry => ({
  id: nextId++,
  plan_id: 7,
  kind: 'deposit',
  amount_agorot: 1000,
  source: null,
  effective_date: '2026-12-01',
  interest_month: null,
  reverses_entry_id: null,
  group_id: null,
  profit_part_agorot: null,
  tax_rate_bp: null,
  tax_waived: false,
  note: '',
  created_by: 1,
  created_at: '2026-12-01T10:00:00Z',
  reversed: false,
  ...overrides,
});

const baseEntries: Entry[] = [
  entry({
    id: 10,
    kind: 'interest',
    amount_agorot: 0,
    effective_date: '2026-12-01',
    note: 'November interest',
    created_by: null,
  }),
  entry({
    id: 11,
    kind: 'deposit',
    amount_agorot: 4000,
    source: 'pocket_money',
    effective_date: '2026-12-02',
    note: 'Weekly',
    created_at: '2026-12-02T08:30:00Z',
  }),
];

type Options = {
  lang?: Lang;
  viewport?: 'phone' | 'desktop';
  plan?: Partial<Plan>;
  summary?: Partial<PlanSummary>;
  entries?: Entry[];
};

function renderPlan(options: Options = {}) {
  const planBody = { ...plan, ...options.plan };
  return renderApp({
    path: '/parent/plans/7',
    me: TEST_PARENT,
    lang: options.lang ?? 'en',
    viewport: options.viewport ?? 'desktop',
    api: {
      'GET /api/v1/plans/7': { body: planBody },
      'GET /api/v1/plans/7/summary': { body: { ...summary, ...options.summary } },
      'GET /api/v1/plans/7/entries': { body: options.entries ?? baseEntries },
      'GET /api/v1/plans/7/series': { body: series },
      'GET /api/v1/users': { body: users },
      'PATCH /api/v1/plans/7': (request) => ({ body: { ...planBody, ...(request.body as object) } }),
      'PUT /api/v1/plans/7/emblem': (request) => ({
        body: { ...planBody, emblem: (request.body as { emblem: Plan['emblem'] }).emblem },
      }),
    },
  });
}

const squash = (text: string | null | undefined) => (text ?? '').replace(/[\s⁨⁩‎‏]+/g, ' ');
const pageText = () => squash(document.body.textContent);
const loaded = (name = 'Bike') => screen.findByRole('heading', { level: 1, name });
// The statement is a table at every width; its month and total rows have headers, the entry rows none.
function entryRows(lang: Lang = 'en'): HTMLElement[] {
  const table = screen.getByRole('table', { name: translate(statementMessages, lang, 'caption') });
  return within(table)
    .getAllByRole('row')
    .filter(
      (row) =>
        within(row).queryAllByRole('rowheader').length === 0 &&
        within(row).queryAllByRole('columnheader').length === 0,
    );
}

const actionNames = ['Record a deposit', 'Withdraw early', 'Pay out', 'Move to another plan'] as const;
const isDisabled = (name: string) =>
  screen.queryByRole('link', { name }) === null &&
  screen.getByRole('button', { name }).getAttribute('aria-disabled') === 'true';
const isOffered = (name: string) => screen.queryByRole('link', { name }) !== null;

describe('parent plan', () => {
  it('has the same message keys in Hebrew and English', () => {
    expect(Object.keys(parentPlanMessages.he).sort()).toEqual(Object.keys(parentPlanMessages.en).sort());
  });

  it('shows balance, deposits, profit and caps left from the summary', async () => {
    renderPlan();
    await loaded();
    const text = pageText();
    for (const expected of [
      formatMoney(31260, 'en'),
      formatMoney(26000, 'en'),
      formatMoney(5260, 'en'),
      formatMoney(5060, 'en'),
      formatMoney(30754, 'en'),
      formatMoney(16000, 'en'),
      formatMoney(118000, 'en'),
      formatMoney(20000, 'en'),
      formatDate('2027-12-04', 'en'),
      'Noa',
      'Active',
    ]) {
      expect(text, expected).toContain(squash(expected));
    }
    for (const link of screen.getAllByRole('link', { name: /Noa/ })) {
      expect(link).toHaveAttribute('href', '/parent/kids/2');
    }
    expect(screen.getByRole('slider')).toBeInTheDocument();
  });

  it('splits the balance figure', async () => {
    renderPlan();
    await loaded();
    const minors = document.querySelectorAll('bdi .minor');
    expect(minors).toHaveLength(1);
    expect(minors[0]?.closest('bdi')?.textContent).toMatch(/^₪[\d,]+\.\d{2}$/);
  });

  it('shows bonuses as their own line, and no line without bonuses', async () => {
    renderPlan({ summary: { interest_earned_agorot: 5060, bonuses_earned_agorot: 700 } });
    await loaded();
    expect(pageText()).toContain(squash(`Interest earned${formatMoney(5060, 'en')}`));
    expect(pageText()).toContain(squash(`Bonuses earned${formatMoney(700, 'en')}`));
  });

  it('has no bonuses line when there are no bonuses', async () => {
    renderPlan();
    await loaded();
    expect(pageText()).not.toContain('Bonuses earned');
  });

  it('shows no caps block when the plan has none', async () => {
    renderPlan({
      plan: { monthly_cap_agorot: null, total_cap_agorot: null },
      summary: { monthly_cap_remaining_agorot: null, total_cap_remaining_agorot: null },
    });
    await loaded();
    expect(screen.queryByText('Monthly cap remaining')).toBeNull();
    expect(screen.queryByText('Total cap remaining')).toBeNull();
  });

  describe.each(['phone', 'desktop'] as const)('entries at %s width', (viewport) => {
    it('shows the statement with a running balance at both viewports', async () => {
      renderPlan({
        viewport,
        entries: [
          entry({ id: 10, kind: 'interest', amount_agorot: 1350, effective_date: '2026-12-01' }),
          baseEntries[1] as Entry,
        ],
      });
      await loaded();
      expect(screen.getByRole('heading', { level: 2, name: 'Statement' })).toBeInTheDocument();
      const rows = entryRows();
      expect(rows).toHaveLength(2);
      const first = squash(rows[0]?.textContent);
      for (const expected of [
        formatDate('2026-12-02', 'en'),
        'Deposit',
        `Deposit, ${translate(entriesCatalog, 'en', 'source_pocket_money').toLowerCase()}`,
        formatMoney(4000, 'en'),
        'Weekly',
        'Dana',
        formatDateTime('2026-12-02T08:30:00Z', 'en'),
        formatMoney(5350, 'en'),
      ]) {
        expect(first, expected).toContain(squash(expected));
      }
      const statement = screen.getByRole('table', { name: 'Plan entries, newest first' });
      expect(within(statement).getByRole('columnheader', { name: 'Balance' })).toBeInTheDocument();
    });

    it('names the parent who recorded an entry and "the bank" for interest', async () => {
      renderPlan({ viewport });
      await loaded();
      const [deposit, interest] = entryRows();
      expect(squash(deposit?.textContent)).toContain('Recorded by Dana');
      expect(squash(interest?.textContent)).toContain('Recorded by The bank');
      expect(squash(interest?.textContent)).toContain(formatMoney(0, 'en'));
    });

    it('shows a reversed entry tagged as reversed, and its reversal by name', async () => {
      renderPlan({
        viewport,
        entries: [
          entry({ id: 30, amount_agorot: 2000, source: 'external', reversed: true }),
          entry({
            id: 31,
            kind: 'reversal',
            amount_agorot: -2000,
            reverses_entry_id: 30,
            effective_date: '2026-12-02',
          }),
        ],
      });
      await loaded();
      const rows = entryRows();
      expect(rows).toHaveLength(2);
      const [reversal, reversed] = rows as [HTMLElement, HTMLElement];
      expect(squash(reversal.textContent)).toContain(translate(entriesCatalog, 'en', 'kind_reversal'));
      expect(within(reversed).getByText('Reversed')).toBeInTheDocument();
    });

    it('keeps a withdrawal together with its penalty and tax', async () => {
      const group = 'group-1';
      renderPlan({
        viewport,
        entries: [
          entry({ id: 40, kind: 'deposit', source: 'pocket_money', effective_date: '2026-11-25' }),
          entry({
            id: 50,
            kind: 'withdrawal',
            amount_agorot: -5000,
            effective_date: '2026-11-20',
            group_id: group,
          }),
          entry({
            id: 51,
            kind: 'penalty',
            amount_agorot: -500,
            effective_date: '2026-11-20',
            group_id: group,
          }),
          entry({ id: 52, kind: 'tax', amount_agorot: -125, effective_date: '2026-11-20', group_id: group }),
        ],
      });
      await loaded();
      const texts = entryRows().map((row) => squash(row.textContent));
      const at = (label: string) => texts.findIndex((text) => text.includes(label));
      expect(at('Withdrawal') + 1).toBe(at('Penalty'));
      expect(at('Penalty') + 1).toBe(at('Tax'));
    });
  });

  it('an active plan offers deposit and withdrawal, not payout', async () => {
    renderPlan();
    await loaded();
    expect(isOffered('Record a deposit')).toBe(true);
    expect(screen.getByRole('link', { name: 'Record a deposit' })).toHaveAttribute(
      'href',
      '/parent/plans/7/deposit',
    );
    expect(screen.getByRole('link', { name: 'Withdraw early' })).toHaveAttribute(
      'href',
      '/parent/plans/7/withdraw',
    );
    expect(isDisabled('Pay out')).toBe(true);
    expect(isDisabled('Move to another plan')).toBe(true);
    expect(pageText()).toContain(`Available once the plan matures on ${formatDate('2027-12-04', 'en')}.`);
  });

  it('a locked plan explains why withdrawal is unavailable', async () => {
    renderPlan({ plan: { withdrawal_rule: 'locked' } });
    await loaded();
    expect(isDisabled('Withdraw early')).toBe(true);
    expect(pageText()).toContain(`Locked until ${formatDate('2027-12-04', 'en')}`);
    expect(isOffered('Record a deposit')).toBe(true);
  });

  it('a matured plan offers payout and rollover, not deposit', async () => {
    renderPlan({ plan: { status: 'matured' }, summary: { status: 'matured' } });
    await loaded();
    expect(screen.getByRole('link', { name: 'Pay out' })).toHaveAttribute('href', '/parent/plans/7/pay-out');
    expect(screen.getByRole('link', { name: 'Move to another plan' })).toHaveAttribute(
      'href',
      '/parent/plans/7/roll-over',
    );
    expect(isDisabled('Record a deposit')).toBe(true);
    expect(isDisabled('Withdraw early')).toBe(true);
    expect(pageText()).toContain('The plan has matured. You can pay it out or move it.');
  });

  it('a closed plan offers no money action', async () => {
    renderPlan({ plan: { status: 'closed' }, summary: { status: 'closed', balance_agorot: 0 } });
    await loaded();
    for (const name of actionNames) {
      expect(isDisabled(name), name).toBe(true);
    }
    expect(pageText()).toContain('The plan is closed.');
  });

  describe('reverse', () => {
    it('offers Reverse only on entries that can be reversed', async () => {
      renderPlan({
        entries: [
          entry({ id: 70, source: 'pocket_money' }),
          entry({ id: 71, kind: 'interest' }),
          entry({ id: 72, source: 'rollover' }),
          entry({ id: 73, source: 'external', reversed: true }),
        ],
      });
      await loaded();
      const links = screen.getAllByRole('link', { name: /^Reverse the / });
      expect(links.map((link) => link.getAttribute('href'))).toEqual(['/parent/plans/7/entries/70/reverse']);
    });

    const cases: { kind: EntryKind; source: Source | null; reversed: boolean; offered: boolean }[] = [
      { kind: 'deposit', source: 'pocket_money', reversed: false, offered: true },
      { kind: 'deposit', source: 'external', reversed: false, offered: true },
      { kind: 'deposit', source: 'rollover', reversed: false, offered: false },
      { kind: 'deposit', source: 'external', reversed: true, offered: false },
      { kind: 'bonus', source: null, reversed: false, offered: true },
      { kind: 'withdrawal', source: null, reversed: false, offered: true },
      { kind: 'payout', source: null, reversed: false, offered: true },
      { kind: 'payout', source: null, reversed: true, offered: false },
      { kind: 'interest', source: null, reversed: false, offered: false },
      { kind: 'penalty', source: null, reversed: false, offered: false },
      { kind: 'tax', source: null, reversed: false, offered: false },
      { kind: 'reversal', source: null, reversed: false, offered: false },
    ];

    it.each(cases)(
      'is offered only on reversible, unreversed entries: $kind $source reversed=$reversed -> $offered',
      async ({ kind, source, reversed, offered }) => {
        renderPlan({ entries: [entry({ id: 70, kind, source, reversed })] });
        await loaded();
        const link = screen.queryByRole('link', { name: /^Reverse the / });
        if (offered) {
          expect(link).toHaveAttribute('href', '/parent/plans/7/entries/70/reverse');
          expect(link).toHaveTextContent('Reverse');
        } else {
          expect(link).toBeNull();
        }
      },
    );
  });

  it('labels the balance and says how far the goal is', async () => {
    renderPlan();
    await loaded();
    expect(pageText()).toContain(squash(`Balance ${formatMoney(31260, 'en')}`));
    expect(screen.getByRole('progressbar', { name: 'Progress to the goal' })).toBeInTheDocument();
    expect(pageText()).toContain(
      squash(`34% of the ${formatMoney(90000, 'en')} goal, ${formatMoney(58740, 'en')} to go`),
    );
  });

  it('says a reached goal is reached, and a plain plan shows no goal track', async () => {
    renderPlan({ summary: { balance_agorot: 90000, goal_remaining_agorot: 0, goal_reached: true } });
    await loaded();
    expect(screen.getByText('Goal reached')).toBeInTheDocument();
    expect(pageText()).not.toContain('to go');
    cleanup();

    renderPlan({ plan: { is_goal: false, goal_name: null, goal_amount_agorot: null } });
    await loaded();
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('titles the rename dialog by the kind of plan', async () => {
    for (const [override, title] of [
      [{}, 'Rename or edit the goal'],
      [{ is_goal: false, goal_name: null, goal_amount_agorot: null }, 'Rename the plan'],
    ] as const) {
      const { user } = renderPlan({ plan: override });
      await loaded();
      await user.click(screen.getByRole('button', { name: 'Rename / edit goal' }));
      expect(await screen.findByRole('dialog', { name: title })).toBeInTheDocument();
      cleanup();
    }
  });

  describe('rename', () => {
    it('renaming saves the name', async () => {
      const { api, user } = renderPlan();
      await loaded();
      await user.click(screen.getByRole('button', { name: 'Rename / edit goal' }));
      const dialog = await screen.findByRole('dialog');
      const name = within(dialog).getByLabelText('Plan name');
      await user.clear(name);
      await user.type(name, 'New bike');
      await user.click(within(dialog).getByRole('button', { name: 'Save' }));
      await loaded('New bike');
      const patch = api.calls.find((call) => call.method === 'PATCH');
      expect(patch?.path).toBe('/api/v1/plans/7');
      expect(patch?.body).toMatchObject({ name: 'New bike' });
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });

    it('a goal plan can change its target and a plain plan shows no goal fields', async () => {
      const { api, user } = renderPlan();
      await loaded();
      await user.click(screen.getByRole('button', { name: 'Rename / edit goal' }));
      const dialog = await screen.findByRole('dialog');
      expect(within(dialog).getByLabelText('Goal name')).toHaveValue('Red bike');
      const amount = within(dialog).getByLabelText('Goal amount');
      await user.clear(amount);
      await user.type(amount, '1200');
      await user.click(within(dialog).getByRole('button', { name: 'Save' }));
      await waitFor(() => expect(api.calls.some((call) => call.method === 'PATCH')).toBe(true));
      expect(api.calls.find((call) => call.method === 'PATCH')?.body).toEqual({
        name: 'Bike',
        goal_amount_agorot: 120000,
      });
    });

    it('a plain plan shows no goal fields', async () => {
      const { user } = renderPlan({
        plan: { is_goal: false, goal_name: null, goal_amount_agorot: null },
        summary: { goal_remaining_agorot: null, goal_reached: null },
      });
      await loaded();
      await user.click(screen.getByRole('button', { name: 'Rename / edit goal' }));
      const dialog = await screen.findByRole('dialog');
      expect(within(dialog).getByLabelText('Plan name')).toBeInTheDocument();
      expect(within(dialog).queryByLabelText('Goal name')).toBeNull();
      expect(within(dialog).queryByLabelText('Goal amount')).toBeNull();
    });

    it('does not save a goal plan whose goal name was cleared', async () => {
      const { api, user } = renderPlan();
      await loaded();
      await user.click(screen.getByRole('button', { name: 'Rename / edit goal' }));
      const dialog = await screen.findByRole('dialog');
      await user.clear(within(dialog).getByLabelText('Goal name'));
      await user.click(within(dialog).getByRole('button', { name: 'Save' }));
      expect(await within(dialog).findByText('Enter a goal name.')).toBeInTheDocument();
      expect(api.calls.some((call) => call.method === 'PATCH')).toBe(false);
    });

    it('sends a changed goal name', async () => {
      const { api, user } = renderPlan();
      await loaded();
      await user.click(screen.getByRole('button', { name: 'Rename / edit goal' }));
      const dialog = await screen.findByRole('dialog');
      const goal = within(dialog).getByLabelText('Goal name');
      await user.clear(goal);
      await user.type(goal, 'Blue bike');
      await user.click(within(dialog).getByRole('button', { name: 'Save' }));
      await waitFor(() => expect(api.calls.some((call) => call.method === 'PATCH')).toBe(true));
      expect(api.calls.find((call) => call.method === 'PATCH')?.body).toMatchObject({
        goal_name: 'Blue bike',
      });
    });

    it('does not save an empty name', async () => {
      const { api, user } = renderPlan();
      await loaded();
      await user.click(screen.getByRole('button', { name: 'Rename / edit goal' }));
      const dialog = await screen.findByRole('dialog');
      await user.clear(within(dialog).getByLabelText('Plan name'));
      await user.click(within(dialog).getByRole('button', { name: 'Save' }));
      expect(await within(dialog).findByText('Enter a name.')).toBeInTheDocument();
      expect(api.calls.some((call) => call.method === 'PATCH')).toBe(false);
    });
  });

  describe('stamp', () => {
    it('changing the stamp saves it, shows it and says so, without loading the plan again', async () => {
      const { api, user } = renderPlan();
      await loaded();
      const planGets = () =>
        api.calls.filter((call) => call.method === 'GET' && call.path === '/api/v1/plans/7').length;
      const getsBefore = planGets();
      await user.click(screen.getByRole('button', { name: 'Change stamp' }));
      const dialog = await screen.findByRole('dialog');
      await user.click(within(dialog).getByRole('radio', { name: 'Rocket' }));
      await user.click(within(dialog).getByRole('button', { name: 'Save' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      const put = api.calls.find((call) => call.method === 'PUT');
      expect(put?.path).toBe('/api/v1/plans/7/emblem');
      expect(put?.body).toEqual({ emblem: 'rocket' });
      expect(document.querySelector('svg[data-emblem="rocket"]')).not.toBeNull();
      expect(pageText()).toContain('The stamp was changed.');
      expect(planGets()).toBe(getsBefore);
    });

    it('offers the stamp button on a closed plan too', async () => {
      renderPlan({ plan: { status: 'closed' }, summary: { status: 'closed', balance_agorot: 0 } });
      await loaded();
      expect(screen.queryByRole('button', { name: 'Change stamp' })).not.toBeNull();
    });
  });

  it('renders the parent-plan-actions slot', async () => {
    registerSlot('parent-plan-actions', ({ plan: slotPlan, summary: slotSummary }) => (
      <p data-testid="slot">{`${slotPlan.name}:${slotSummary.balance_agorot}`}</p>
    ));
    renderPlan();
    await loaded();
    expect(await screen.findByTestId('slot')).toHaveTextContent('Bike:31260');
  });

  // Layout is not computed in jsdom, so the rule is read from the stylesheet. In Hebrew the link is only the
  // kid's name, so a short name must not make a target narrower than a finger.
  it('keeps the link to the kid at least as wide as a touch target', () => {
    const css = readFileSync(`${import.meta.dirname}/ParentPlan.module.css`, 'utf8');
    const rule = /\.kidLink\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(rule).toMatch(/min-inline-size:\s*var\(--target-min\)/);
  });
});
