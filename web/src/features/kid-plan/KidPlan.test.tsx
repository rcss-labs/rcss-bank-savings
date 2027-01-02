import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { clearSlots, registerSlot } from '@/app/slots';
import { chartMessages } from '@/charts/messages';
import type { Entry, Lang, Plan, PlanSummary, Series } from '@/lib/api';
import { formatDate, formatMoney, formatPercentBP, formatSignedMoney } from '@/lib/format';
import { DIR, entries as entriesCatalog, terms as termsCatalog, translate } from '@/lib/i18n';
import { statementMessages } from '@/statement/messages';
import { apiError } from '@/test/mockApi';
import { renderApp, TEST_KID } from '@/test/render';
import { kidPlanMessages } from './messages';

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
    amount_agorot: 1350,
    effective_date: '2026-12-01',
    note: 'November interest',
  }),
  entry({
    id: 11,
    kind: 'deposit',
    amount_agorot: 4000,
    source: 'pocket_money',
    effective_date: '2026-12-02',
    note: 'Weekly',
  }),
];

type Options = {
  lang?: Lang;
  viewport?: 'phone' | 'desktop';
  plan?: Partial<Plan>;
  summary?: Partial<PlanSummary>;
  entries?: Entry[];
  series?: Series;
  api?: Record<string, { body: unknown } | ReturnType<typeof apiError>>;
};

function renderPlan(options: Options = {}) {
  const planBody = { ...plan, ...options.plan };
  return renderApp({
    path: '/plans/7',
    me: TEST_KID,
    lang: options.lang ?? 'en',
    viewport: options.viewport ?? 'desktop',
    api: {
      'GET /api/v1/plans/7': { body: planBody },
      'GET /api/v1/plans/7/summary': { body: { ...summary, ...options.summary } },
      'GET /api/v1/plans/7/entries': { body: options.entries ?? baseEntries },
      'GET /api/v1/plans/7/series': { body: options.series ?? series },
      'GET /api/v1/plans/7/forecast': apiError(403, 'feature_disabled'),
      'PUT /api/v1/plans/7/emblem': (request) => ({
        body: { ...planBody, emblem: (request.body as { emblem: Plan['emblem'] }).emblem },
      }),
      ...options.api,
    },
  });
}

const squash = (text: string | null | undefined) => (text ?? '').replace(/[\s⁨⁩‎‏]+/g, ' ');
const pageText = () => squash(document.body.textContent);

async function loaded(name = 'Bike') {
  return screen.findByRole('heading', { level: 1, name });
}

const t = (lang: Lang, key: Parameters<typeof translate<keyof typeof kidPlanMessages.en>>[2], params = {}) =>
  translate(kidPlanMessages, lang, key, params);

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

describe.each([
  ['he', 'phone'],
  ['he', 'desktop'],
  ['en', 'phone'],
  ['en', 'desktop'],
] as const)('kid plan (%s, %s)', (lang, viewport) => {
  it('shows every figure and the chart', async () => {
    renderPlan({
      lang,
      viewport,
      entries: [
        ...baseEntries,
        entry({ id: 12, kind: 'deposit', source: 'external', effective_date: '2026-11-30' }),
      ],
    });
    await loaded();
    expect(document.documentElement.dir).toBe(DIR[lang]);

    const text = pageText();
    for (const expected of [
      formatMoney(31260, lang), // balance
      formatMoney(26000, lang), // what the kid put in
      formatMoney(58740, lang), // goal left
      formatMoney(90000, lang), // goal
      formatMoney(30754, lang), // net if ended today
      formatSignedMoney(-506, lang), // tax implied
      formatMoney(20000, lang), // monthly cap
      formatMoney(150000, lang), // total cap
      formatDate('2027-12-04', lang), // end date
      formatPercentBP(1000, lang), // tax rate
      t(lang, 'chart_title'),
      t(lang, 'terms_title'),
      t(lang, 'ended_title'),
      t(lang, 'entries_title'),
      t(lang, 'back_home'),
      'Red bike',
    ]) {
      expect(text, expected).toContain(squash(expected));
    }
    // The earnings figures belong to the plan extras slot, so the screen itself shows no earnings card.
    expect(screen.queryByRole('heading', { name: /worked for|עבד בשבילי|עבד בשבילך/ })).toBeNull();
    expect(
      screen.getByRole('progressbar', { name: translate(chartMessages, lang, 'goal_progress') }),
    ).toBeInTheDocument();
    expect(screen.getByRole('slider')).toBeInTheDocument();
    expect(entryRows(lang)).toHaveLength(3);
    expect(screen.getByRole('link', { name: t(lang, 'back_home') })).toHaveAttribute('href', '/');
  });

  it('splits the balance figure', async () => {
    renderPlan({
      lang: 'en',
      viewport,
      entries: [
        ...baseEntries,
        entry({ id: 12, kind: 'deposit', source: 'external', effective_date: '2026-11-30' }),
      ],
    });
    await loaded();
    const minors = document.querySelectorAll('bdi .minor');
    expect(minors).toHaveLength(1);
    expect(minors[0]?.closest('bdi')?.textContent).toMatch(/^₪[\d,]+\.\d{2}$/);
  });
});

describe('kid plan', () => {
  it('describes a plan with a bonus period in two parts and a flat-rate plan in one', async () => {
    renderPlan();
    await loaded();
    expect(pageText()).toContain(
      `${formatPercentBP(7959, 'en')} a year until ${formatDate('2027-06-04', 'en')}, then ${formatPercentBP(400, 'en')} a year`,
    );
    cleanup();

    renderPlan({ plan: { bonus_rate_bp: 400, bonus_months: 0 }, summary: { current_rate_bp: 400 } });
    await loaded();
    expect(pageText()).toContain(`${formatPercentBP(400, 'en')} a year`);
    expect(pageText()).not.toContain('until');
  });

  it('uses one sentence once the bonus period has passed', async () => {
    renderPlan({ summary: { today: '2027-07-01', current_rate_bp: 400 } });
    await loaded();
    expect(pageText()).toContain(`${formatPercentBP(400, 'en')} a year`);
    expect(pageText()).not.toContain('until');
  });

  it('describes each withdrawal rule', async () => {
    const cases = [
      [{ withdrawal_rule: 'locked' as const }, `Locked until ${formatDate('2027-12-04', 'en')}`],
      [
        { withdrawal_rule: 'penalty' as const, penalty_months: 2 },
        'Leaving early costs the last 2 months of interest',
      ],
      [{ withdrawal_rule: 'free' as const }, 'Money can be taken out at any time.'],
    ] as const;
    for (const [override, sentence] of cases) {
      renderPlan({ plan: override });
      await loaded();
      expect(pageText()).toContain(sentence);
      cleanup();
    }
  });

  it('shows the tax rate and the after-tax amount, or "no tax"', async () => {
    renderPlan();
    await loaded();
    expect(pageText()).toContain('Tax of 10% on profit');
    expect(pageText()).toContain(formatMoney(30754, 'en'));
    expect(pageText()).toContain(formatSignedMoney(-506, 'en'));
    cleanup();

    renderPlan({ plan: { tax_rate_bp: 0 }, summary: { net_if_ended_today_agorot: 31260 } });
    await loaded();
    expect(pageText()).toContain('No tax');
    expect(pageText()).toContain(formatMoney(31260, 'en'));
    expect(pageText()).not.toContain(translate(kidPlanMessages, 'en', 'ended_tax'));
  });

  it('shows caps only when the plan has them', async () => {
    const monthly = translate(termsCatalog, 'en', 'label_monthly_cap_agorot');
    const total = translate(termsCatalog, 'en', 'label_total_cap_agorot');
    renderPlan();
    await loaded();
    expect(screen.getByText(monthly)).toBeInTheDocument();
    expect(screen.getByText(total)).toBeInTheDocument();
    cleanup();

    renderPlan({ plan: { monthly_cap_agorot: null, total_cap_agorot: 150000 } });
    await loaded();
    expect(screen.queryByText(monthly)).toBeNull();
    expect(screen.getByText(total)).toBeInTheDocument();
  });

  it('names the money the plan accepts', async () => {
    renderPlan();
    await loaded();
    expect(pageText()).toContain(translate(entriesCatalog, 'en', 'source_pocket_money'));
    expect(pageText()).not.toContain(`${translate(entriesCatalog, 'en', 'source_rollover')},`);
  });

  describe.each(['phone', 'desktop'] as const)('entries at %s width', (viewport) => {
    it('lists entries newest first with date, kind, amount and note', async () => {
      renderPlan({ viewport });
      await loaded();
      const rows = entryRows();
      expect(rows).toHaveLength(2);
      const first = squash(rows[0]?.textContent);
      expect(first).toContain(formatDate('2026-12-02', 'en'));
      expect(first).toContain('Deposit');
      expect(first).toContain(formatMoney(4000, 'en'));
      expect(first).toContain('Weekly');
      expect(squash(rows[1]?.textContent)).toContain('November interest');
    });

    it('a deposit names its source', async () => {
      renderPlan({ viewport });
      await loaded();
      expect(squash(entryRows()[0]?.textContent)).toContain(
        translate(entriesCatalog, 'en', 'source_pocket_money').toLowerCase(),
      );
    });

    it('a reversed entry is shown as reversed, with its reversal', async () => {
      renderPlan({
        viewport,
        entries: [
          entry({
            id: 30,
            amount_agorot: 2000,
            source: 'external',
            effective_date: '2026-11-10',
            reversed: true,
          }),
          entry({
            id: 31,
            kind: 'reversal',
            amount_agorot: -2000,
            effective_date: '2026-11-11',
            reverses_entry_id: 30,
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

    it('a withdrawal is followed by its penalty and tax lines', async () => {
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
          entry({ id: 41, kind: 'interest', amount_agorot: 700, effective_date: '2026-11-20' }),
        ],
      });
      await loaded();
      const kinds = entryRows().map((row) => squash(row.textContent));
      const at = (label: string) => kinds.findIndex((text) => text.includes(label));
      expect(at('Withdrawal') + 1).toBe(at('Penalty'));
      expect(at('Penalty') + 1).toBe(at('Tax'));
    });
  });

  it('a waived tax is tagged on the payout', async () => {
    renderPlan({
      plan: { status: 'closed' },
      summary: { status: 'closed', balance_agorot: 0, net_if_ended_today_agorot: 0 },
      entries: [
        entry({
          id: 60,
          kind: 'payout',
          amount_agorot: -31260,
          effective_date: '2026-12-03',
          tax_waived: true,
        }),
      ],
    });
    await loaded();
    expect(within(entryRows()[0] as HTMLElement).getByText('Tax waived')).toBeInTheDocument();
  });

  it('a matured plan says ready to collect and draws no projection', async () => {
    renderPlan({ plan: { status: 'matured' }, summary: { status: 'matured' } });
    await loaded();
    expect(screen.getAllByText('Ready to collect').length).toBeGreaterThan(0);
    expect(document.querySelector('path[data-series="projection"]')).toBeNull();
  });

  it('a closed plan says closed and keeps its history', async () => {
    renderPlan({
      plan: { status: 'closed' },
      summary: { status: 'closed', balance_agorot: 0 },
    });
    await loaded();
    expect(screen.getAllByText('Closed').length).toBeGreaterThan(0);
    expect(document.querySelector('path[data-series="history"]')).not.toBeNull();
    expect(document.querySelector('path[data-series="projection"]')).toBeNull();
    expect(entryRows()).toHaveLength(2);
  });

  it("another kid's plan (404) shows not found", async () => {
    renderApp({
      path: '/plans/7',
      me: TEST_KID,
      lang: 'en',
      api: {
        'GET /api/v1/plans/7': apiError(404, 'not_found'),
        'GET /api/v1/plans/7/summary': apiError(404, 'not_found'),
        'GET /api/v1/plans/7/entries': apiError(404, 'not_found'),
        'GET /api/v1/plans/7/series': apiError(404, 'not_found'),
      },
    });
    expect(await screen.findByRole('heading', { level: 1, name: "We can't find that" })).toBeInTheDocument();
  });

  it('says how far the goal is', async () => {
    renderPlan();
    await loaded();
    expect(pageText()).toContain(
      squash(`34% of the ${formatMoney(90000, 'en')} goal, ${formatMoney(58740, 'en')} to go`),
    );
  });

  describe("the line at the kid's own pace", () => {
    const forecast = { body: { average_monthly_deposit: 5000 } };
    const simulation = {
      body: {
        points: [
          { date: '2026-12-04', balance: 31260 },
          { date: '2027-12-04', balance: 95000 },
        ],
      },
    };
    const pace = () => document.querySelector('path[data-series="pace"]');

    it('is drawn from the simulation of the average deposit', async () => {
      const { api } = renderPlan({
        api: { 'GET /api/v1/plans/7/forecast': forecast, 'GET /api/v1/plans/7/simulation': simulation },
      });
      await loaded();
      await waitFor(() => expect(pace()).not.toBeNull());
      const call = api.calls.find((made) => made.path.startsWith('/api/v1/plans/7/simulation'));
      expect(JSON.stringify(call)).toContain('5000');
    });

    it('is left out, without an error, when the simulator is switched off', async () => {
      const { api } = renderPlan({
        api: {
          'GET /api/v1/plans/7/forecast': forecast,
          'GET /api/v1/plans/7/simulation': apiError(403, 'feature_disabled'),
        },
      });
      await loaded();
      await waitFor(() => expect(api.calls.some((made) => made.path.includes('/simulation'))).toBe(true));
      expect(pace()).toBeNull();
      expect(screen.queryByRole('alert')).toBeNull();
    });
  });

  it('draws no chart sheet when there is nothing to draw', async () => {
    renderPlan({ series: { history: [], projection: [] } });
    await loaded();
    expect(screen.queryByRole('heading', { name: t('en', 'chart_title') })).toBeNull();
  });

  it('renders no button that changes money', async () => {
    renderPlan();
    await loaded();
    const main = screen.getByRole('main');
    const names = within(main)
      .queryAllByRole('button')
      .map((button) => button.getAttribute('aria-label') ?? button.textContent ?? '');
    // Only the chart's own point stepper and the stamp button (which changes no money) may be buttons here.
    for (const name of names) expect(name).toMatch(/point|earlier|later|change stamp/i);
    expect(within(main).queryByRole('textbox')).toBeNull();
    expect(main.querySelector('form')).toBeNull();
  });

  it('renders the kid-plan-extras slot between chart and entries', async () => {
    registerSlot('kid-plan-extras', ({ plan: slotPlan, summary: slotSummary }) => (
      <p data-testid="extras">{`${slotPlan.name}:${slotSummary.balance_agorot}`}</p>
    ));
    renderPlan();
    await loaded();
    const extras = await screen.findByTestId('extras');
    expect(extras).toHaveTextContent('Bike:31260');
    const chart = screen.getByRole('slider');
    const entriesHeading = screen.getByRole('heading', { name: 'All entries' });
    expect(chart.compareDocumentPosition(extras) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(extras.compareDocumentPosition(entriesHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await waitFor(() => expect(extras).toBeInTheDocument());
  });

  it('a kid changes the stamp, and the page and the extras slot show it at once', async () => {
    registerSlot('kid-plan-extras', ({ plan: slotPlan }) => (
      <p data-testid="extras">{`emblem:${slotPlan.emblem ?? 'auto'}`}</p>
    ));
    const { api, user } = renderPlan();
    await loaded();
    await user.click(screen.getByRole('button', { name: 'Change stamp' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('radio', { name: 'Rocket' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const put = api.calls.find((call) => call.method === 'PUT');
    expect(put?.path).toBe('/api/v1/plans/7/emblem');
    expect(put?.body).toEqual({ emblem: 'rocket' });
    expect(document.querySelector('svg[data-emblem="rocket"]')).not.toBeNull();
    expect(await screen.findByTestId('extras')).toHaveTextContent('emblem:rocket');
    expect(pageText()).toContain('The stamp was changed.');
  });

  it('offers the stamp button on a matured plan', async () => {
    renderPlan({ plan: { status: 'matured' }, summary: { status: 'matured' } });
    await loaded();
    expect(screen.queryByRole('button', { name: 'Change stamp' })).not.toBeNull();
  });

  it('offers no stamp button on a closed plan', async () => {
    renderPlan({ plan: { status: 'closed' }, summary: { status: 'closed', balance_agorot: 0 } });
    await loaded();
    expect(screen.queryByRole('button', { name: 'Change stamp' })).toBeNull();
  });
});

describe('kid plan focus', () => {
  it('moves focus to the plan heading once the plan has loaded', async () => {
    const { user } = renderApp({
      path: '/',
      me: TEST_KID,
      lang: 'en',
      api: {
        'GET /api/v1/home': {
          body: {
            total_saved: 31260,
            total_interest_earned: 5260,
            total_bonuses_earned: 0,
            plans: [
              {
                plan_id: 7,
                name: 'Bike',
                balance: 31260,
                current_rate_bp: 7959,
                matures_on: '2027-12-04',
                status: 'active',
                tax_rate_bp: 0,
                net_if_ended_today: 31260,
              },
            ],
          },
        },
        'GET /api/v1/plans/7': { body: plan, delayMs: 50 },
        'GET /api/v1/plans/7/summary': { body: summary },
        'GET /api/v1/plans/7/entries': { body: baseEntries },
        'GET /api/v1/plans/7/series': { body: series },
        'GET /api/v1/plans/7/forecast': apiError(403, 'feature_disabled'),
      },
    });
    await user.click(await screen.findByRole('link', { name: /Bike/ }));
    expect(await loaded()).toHaveFocus();
  });
});
