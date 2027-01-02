import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Earnings, Forecast, Lang, Plan, PlanSummary, Simulation } from '@/lib/api';
import { formatDate, formatMoney, formatPercentBP } from '@/lib/format';
import { apiError, type MockReply, type MockRequest } from '@/test/mockApi';
import { normalize } from '@/test/normalize';
import { renderScreen, TEST_KID } from '@/test/render';
import KidPlanExtras from './index';
import { planExtrasMessages } from './messages';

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
  matures_on: '2027-06-05',
  status: 'active',
  accepts_pocket_money: true,
  accepts_external: true,
  accepts_rollover: false,
  bonus_rate_bp: 7959,
  bonus_months: 12,
  base_rate_bp: 400,
  term_months: 12,
  monthly_cap_agorot: null,
  total_cap_agorot: null,
  withdrawal_rule: 'free',
  penalty_months: 0,
  tax_rate_bp: 1000,
  is_goal: true,
};

const summary: PlanSummary = {
  plan_id: 7,
  status: 'active',
  today: '2026-12-05',
  balance_agorot: 31260,
  deposits_total_agorot: 26000,
  profit_agorot: 5260,
  interest_earned_agorot: 5060,
  bonuses_earned_agorot: 0,
  current_rate_bp: 7959,
  net_if_ended_today_agorot: 30754,
  earliest_deposit_date: '2026-12-01',
  monthly_cap_remaining_agorot: null,
  total_cap_remaining_agorot: null,
  goal_remaining_agorot: 58740,
  goal_reached: false,
};

const forecast: Forecast = {
  goal_amount: 90000,
  average_monthly_deposit: 8000,
  already_reached: false,
  reach_date: '2027-05-18',
  extra: 2000,
  reach_date_with_extra: '2027-04-27',
  days_sooner: 21,
  reachable_before_end: true,
  monthly_needed: null,
  window_months: 3,
  matures_on: '2027-06-05',
  estimate: true,
};

const simulationFor = (deposit: number, overrides: Partial<Simulation> = {}): Simulation => ({
  points: [
    { date: '2026-12-05', balance: 31260 },
    { date: '2027-06-05', balance: 31260 + deposit * 6 },
  ],
  months_used: 6,
  deposits_added: deposit * 6,
  interest_earned: 17050,
  final_balance: 31260 + deposit * 6,
  final_after_tax: 94076,
  limited_by_cap: false,
  max_months: 6,
  monthly_cap_agorot: null,
  total_cap_remaining_agorot: null,
  tax_rate_bp: 1000,
  ...overrides,
});

const earnings: Earnings = {
  interest_this_month: 1840,
  interest_total: 5060,
  interest_on_interest_total: 590,
  bonuses_total: 0,
  plans: [
    {
      plan_id: 7,
      name: 'Bike',
      interest_this_month: 1840,
      interest_total: 5060,
      interest_on_interest_total: 590,
      bonuses_total: 0,
    },
    {
      plan_id: 8,
      name: 'Other',
      interest_this_month: 999,
      interest_total: 999,
      interest_on_interest_total: 999,
      bonuses_total: 0,
    },
  ],
};

type Replies = {
  forecast?: MockReply | ((request: MockRequest) => MockReply);
  simulation?: MockReply | ((request: MockRequest) => MockReply);
  earnings?: MockReply | ((request: MockRequest) => MockReply);
};

const depositOf = (request: MockRequest) =>
  Number(new URLSearchParams(request.query).get('monthly_deposit_agorot'));

function renderExtras(
  options: {
    lang?: Lang;
    viewport?: 'phone' | 'desktop';
    plan?: Partial<Plan>;
    summary?: Partial<PlanSummary>;
    replies?: Replies;
  } = {},
) {
  const shownPlan = { ...plan, ...options.plan };
  const replies = options.replies ?? {};
  return renderScreen(
    <KidPlanExtras plan={shownPlan} summary={{ ...summary, status: shownPlan.status, ...options.summary }} />,
    {
      me: TEST_KID,
      lang: options.lang ?? 'en',
      viewport: options.viewport ?? 'desktop',
      api: {
        'GET /api/v1/plans/7/forecast': replies.forecast ?? { body: forecast },
        'GET /api/v1/plans/7/simulation':
          replies.simulation ?? ((request) => ({ body: simulationFor(depositOf(request)) })),
        'GET /api/v1/kids/2/earnings': replies.earnings ?? { body: earnings },
      },
    },
  );
}

const figureOf = (term: string) => normalize(screen.getByText(term).nextElementSibling?.textContent ?? '');
const text = () => normalize(document.body.textContent ?? '').replace(/\s+/g, ' ');
const money = (agorot: number, lang: Lang) => normalize(formatMoney(agorot, lang)).replace(/\s+/g, ' ');
const date = (iso: string, lang: Lang) => formatDate(iso, lang);
const heading = (name: string) => screen.findByRole('heading', { level: 2, name });
const requestsTo = (calls: MockRequest[], suffix: string) =>
  calls.filter((call) => call.path.endsWith(suffix));

describe('EarningsCard', () => {
  it.each(['en', 'he'] as const)(
    'shows this month, total and interest on interest for this plan (%s)',
    async (lang) => {
      renderExtras({ lang });
      await heading(planExtrasMessages[lang].earnings_title as string);
      const body = text();
      expect(body).toContain(money(1840, lang));
      expect(body).toContain(money(5060, lang));
      expect(body).toContain(money(590, lang));
      expect(body).toContain(planExtrasMessages[lang].earnings_on_interest as string);
      expect(body).not.toContain(money(999, lang));
      // The single plan-2 figure is replaced, never repeated.
      expect(body).not.toContain(planExtrasMessages[lang].earnings_interest_only as string);
    },
  );

  it('speaks in the first person in Hebrew', async () => {
    renderExtras({ lang: 'he' });
    await heading('הכסף שלי עבד בשבילי');
  });

  it('adds a bonuses row only when the plan earned bonuses', async () => {
    renderExtras({
      replies: {
        earnings: {
          body: { ...earnings, plans: [{ ...(earnings.plans[0] as object), bonuses_total: 700 }] },
        },
      },
    });
    await heading('Your money worked for you');
    expect(figureOf('Bonuses')).toBe(money(700, 'en'));
  });

  it('has no bonuses row without bonuses', async () => {
    renderExtras();
    await heading('Your money worked for you');
    expect(text()).not.toContain('Bonuses');
  });

  it.each([
    ['is off', apiError(409, 'feature_disabled')],
    ['failed', apiError(500, 'internal')],
  ] as const)('shows the single plan figure when the feature %s', async (_name, reply) => {
    renderExtras({ summary: { interest_earned_agorot: 4321 }, replies: { earnings: reply } });
    await heading('Your money worked for you');
    await waitFor(() => expect(screen.queryByText('Interest earned')).not.toBeNull());
    expect(figureOf('Interest earned')).toBe(money(4321, 'en'));
    expect(text()).not.toContain('Interest this month');
    expect(text().split(money(4321, 'en'))).toHaveLength(2);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows bonuses beside the interest figure when the feature is off', async () => {
    renderExtras({
      summary: { interest_earned_agorot: 4321, bonuses_earned_agorot: 600 },
      replies: { earnings: apiError(409, 'feature_disabled') },
    });
    await heading('Your money worked for you');
    expect(figureOf('Interest earned')).toBe(money(4321, 'en'));
    expect(figureOf('Bonuses')).toBe(money(600, 'en'));
  });

  it('is shown when the plan earned bonuses but no interest', async () => {
    renderExtras({
      replies: {
        earnings: {
          body: {
            ...earnings,
            plans: [{ ...earnings.plans[0], interest_total: 0, interest_this_month: 0, bonuses_total: 800 }],
          },
        },
      },
    });
    await heading('Your money worked for you');
    expect(figureOf('Bonuses')).toBe(money(800, 'en'));
  });

  it('never repeats a figure when the feature is on', async () => {
    renderExtras({ summary: { interest_earned_agorot: 5060 } });
    await heading('Your money worked for you');
    expect(text().split(money(5060, 'en')).length - 1).toBe(1);
  });

  it('takes its colour from the chosen stamp', () => {
    renderExtras({ plan: { name: 'Trip', emblem: 'gift' } });
    const coloured = [...document.querySelectorAll<HTMLElement>('*')].find((el) =>
      el.style.getPropertyValue('--plan-mid'),
    );
    expect(coloured?.style.getPropertyValue('--plan-mid')).toBe('#d4546a');
  });

  it('is absent when the plan earned no interest', async () => {
    renderExtras({
      replies: {
        earnings: {
          body: {
            ...earnings,
            plans: [{ ...earnings.plans[0], interest_total: 0, interest_this_month: 0 }],
          },
        },
      },
    });
    await heading('What if?');
    expect(screen.queryByRole('heading', { name: 'Your money worked for you' })).toBeNull();
  });
});

describe('ForecastCard', () => {
  it.each(['en', 'he'] as const)(
    'states the pace, the date and that it is an estimate (%s)',
    async (lang) => {
      renderExtras({ lang });
      await heading(planExtrasMessages[lang].forecast_title as string);
      await waitFor(() => expect(text()).toContain(date('2027-05-18', lang)));
      const body = text();
      expect(body).toContain(money(8000, lang));
      expect(body).toContain(money(90000, lang));
      expect(body).toContain(planExtrasMessages[lang].forecast_estimate as string);
      expect(body).toContain(date('2027-06-05', lang));
    },
  );

  it('turns days sooner into weeks from 14 days and uses the right plural', async () => {
    const cases: [number, Lang, string][] = [
      [21, 'en', 'about 3 weeks sooner'],
      [14, 'en', 'about 2 weeks sooner'],
      [7, 'en', 'about 7 days sooner'],
      [1, 'en', 'about 1 day sooner'],
      [21, 'he', 'בערך ב־3 שבועות'],
      [14, 'he', 'בערך בשבועיים'],
      [9, 'he', 'בערך ב־9 ימים'],
      [1, 'he', 'בערך ביום'],
    ];
    for (const [days, lang, phrase] of cases) {
      renderExtras({
        lang,
        replies: { forecast: { body: { ...forecast, days_sooner: days } } },
      });
      await waitFor(() => expect(text()).toContain(phrase));
      cleanup();
    }
  });

  it('says nothing about sooner when it is 0', async () => {
    renderExtras({ replies: { forecast: { body: { ...forecast, days_sooner: 0 } } } });
    await waitFor(() => expect(text()).toContain('around'));
    expect(text()).not.toContain('sooner');
  });

  it.each(['en', 'he'] as const)('explains an unreachable goal with the amount needed (%s)', async (lang) => {
    renderExtras({
      lang,
      replies: {
        forecast: {
          body: {
            ...forecast,
            reachable_before_end: false,
            reach_date: null,
            reach_date_with_extra: null,
            days_sooner: 0,
            monthly_needed: 12000,
          },
        },
      },
    });
    await waitFor(() => expect(text()).toContain(money(12000, lang)));
    expect(text()).toContain(date('2027-06-05', lang));
    expect(text()).not.toContain(date('2027-05-18', lang));
  });

  it.each(['en', 'he'] as const)('explains a goal the cap makes impossible (%s)', async (lang) => {
    renderExtras({
      lang,
      replies: {
        forecast: {
          body: {
            ...forecast,
            reachable_before_end: false,
            reach_date: null,
            reach_date_with_extra: null,
            days_sooner: 0,
            monthly_needed: null,
          },
        },
      },
    });
    await waitFor(() => expect(text()).toContain(planExtrasMessages[lang].forecast_capped as string));
  });

  it.each(['en', 'he'] as const)('says a reached goal is reached (%s)', async (lang) => {
    renderExtras({ lang, replies: { forecast: { body: { ...forecast, already_reached: true } } } });
    await waitFor(() => expect(text()).toContain(planExtrasMessages[lang].forecast_reached as string));
    expect(text()).not.toContain(planExtrasMessages[lang].forecast_estimate as string);
  });

  it('is absent on a non-goal plan and makes no forecast request', async () => {
    const { api } = renderExtras({ plan: { is_goal: false, goal_amount_agorot: null, goal_name: '' } });
    await heading('What if?');
    expect(screen.queryByRole('heading', { name: 'Goal forecast' })).toBeNull();
    expect(requestsTo(api.calls, '/forecast')).toHaveLength(0);
  });
});

describe('Simulator', () => {
  const depositSlider = () => screen.findByRole('slider', { name: 'Monthly deposit' });
  const monthsSlider = () => screen.findByRole('slider', { name: 'Time' });
  const simulationCalls = (calls: MockRequest[]) => requestsTo(calls, '/simulation');

  it('asks for the simulation with the slider values in agorot and months', async () => {
    const { api } = renderExtras();
    await screen.findByText(/You would have/);
    const [first] = simulationCalls(api.calls);
    expect(first?.method).toBe('GET');
    expect(new URLSearchParams(first?.query).get('monthly_deposit_agorot')).toBe('8000');
    expect(new URLSearchParams(first?.query).get('months')).toBe('6');
    expect((await depositSlider()) as HTMLInputElement).toHaveProperty('step', '5');
  });

  it('starts at zero when there is no forecast', async () => {
    const { api } = renderExtras({ plan: { is_goal: false, goal_amount_agorot: null, goal_name: '' } });
    await screen.findByText(/You would have/);
    expect(new URLSearchParams(simulationCalls(api.calls)[0]?.query).get('monthly_deposit_agorot')).toBe('0');
  });

  it('moving a slider debounces and drops the older answer', async () => {
    const { api } = renderExtras({
      replies: {
        simulation: (request) => {
          const deposit = depositOf(request);
          return { delayMs: deposit === 10000 ? 500 : 0, body: simulationFor(deposit) };
        },
      },
    });
    const slider = await depositSlider();
    await screen.findByText(/You would have/);
    // Two quick moves collapse into one request.
    fireEvent.change(slider, { target: { value: '90' } });
    fireEvent.change(slider, { target: { value: '100' } });
    await waitFor(() => expect(simulationCalls(api.calls)).toHaveLength(2), { timeout: 1500 });
    expect(depositOf(simulationCalls(api.calls)[1] as MockRequest)).toBe(10000);
    // The slow answer for 100 is overtaken by a newer move to 120.
    fireEvent.change(slider, { target: { value: '120' } });
    await waitFor(() => expect(simulationCalls(api.calls)).toHaveLength(3), { timeout: 1500 });
    await waitFor(() => expect(text()).toContain(money(31260 + 12000 * 6, 'en')), { timeout: 1500 });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 600));
    });
    expect(text()).toContain(money(31260 + 12000 * 6, 'en'));
    expect(text()).not.toContain(money(31260 + 10000 * 6, 'en'));
  });

  it('keeps the last result visible and marks it busy while a new one loads', async () => {
    renderExtras({
      replies: {
        simulation: (request) => ({
          delayMs: depositOf(request) === 10000 ? 400 : 0,
          body: simulationFor(depositOf(request)),
        }),
      },
    });
    const slider = await depositSlider();
    await screen.findByText(/You would have/);
    fireEvent.change(slider, { target: { value: '100' } });
    const result = await waitFor(() => {
      const element = document.querySelector('[aria-busy="true"]');
      expect(element).not.toBeNull();
      return element as HTMLElement;
    });
    expect(result.textContent).toContain(money(31260 + 8000 * 6, 'en'));
    await waitFor(() => expect(text()).toContain(money(31260 + 10000 * 6, 'en')), { timeout: 1500 });
  });

  it('the number field and the slider stay in step', async () => {
    const { user } = renderExtras();
    const slider = (await depositSlider()) as HTMLInputElement;
    const field = screen.getByRole('textbox', { name: 'Monthly deposit, exact amount' }) as HTMLInputElement;
    expect(field.value).toBe('80.00');
    await user.clear(field);
    await user.type(field, '45');
    expect(slider.value).toBe('45');
    fireEvent.change(slider, { target: { value: '60' } });
    expect(field.value).toBe('60.00');
  });

  it('keeps the time slider and its number field in step', async () => {
    const { user } = renderExtras();
    const slider = (await monthsSlider()) as HTMLInputElement;
    const field = screen.getByRole('spinbutton', {
      name: 'Time in months, exact number',
    }) as HTMLInputElement;
    expect(field.value).toBe('6');
    await user.clear(field);
    await user.type(field, '3');
    expect(slider.value).toBe('3');
    fireEvent.change(slider, { target: { value: '5' } });
    expect(field.value).toBe('5');
    expect(text()).toContain('5 months');
  });

  // jsdom (and user-event) do not implement the browser's own arrow-key handling of a range input, so this
  // checks what makes the native keys work (a real focusable range with a 5 shekel step) and that the step
  // the browser would apply is carried through to the field and the request.
  it('the slider can be moved with arrow keys', async () => {
    const { api } = renderExtras();
    const slider = (await depositSlider()) as HTMLInputElement;
    await screen.findByText(/You would have/);
    expect(slider.type).toBe('range');
    expect(slider.step).toBe('5');
    expect(slider.disabled).toBe(false);
    fireEvent.change(slider, { target: { value: String(Number(slider.value) + Number(slider.step)) } });
    expect(
      (screen.getByRole('textbox', { name: 'Monthly deposit, exact amount' }) as HTMLInputElement).value,
    ).toBe('85.00');
    await waitFor(() => expect(depositOf(simulationCalls(api.calls).at(-1) as MockRequest)).toBe(8500), {
      timeout: 1500,
    });
  });

  it('feeds the chart the simulated points', async () => {
    renderExtras();
    await screen.findByText(/You would have/);
    await waitFor(() => expect(screen.getByRole('img', { name: /Balance over time/ })).toBeTruthy());
    fireEvent.click(screen.getByText('Show as a table'));
    const dataTable = await screen.findByRole('table');
    expect(normalize(dataTable.textContent ?? '')).toContain(money(31260 + 8000 * 6, 'en'));
  });

  it('shows the after-tax line only for a taxed plan', async () => {
    renderExtras();
    await screen.findByText(/You would have/);
    expect(text()).toContain(`After ${normalize(formatPercentBP(1000, 'en'))} tax: ${money(94076, 'en')}`);
  });

  it('shows no after-tax line for a tax-free plan', async () => {
    renderExtras({
      plan: { tax_rate_bp: 0 },
      replies: {
        simulation: (request) => ({ body: simulationFor(depositOf(request), { tax_rate_bp: 0 }) }),
      },
    });
    await screen.findByText(/You would have/);
    expect(text()).not.toContain('tax:');
  });

  it('says when the cap stops deposits', async () => {
    renderExtras({
      replies: {
        simulation: (request) => ({
          body: simulationFor(depositOf(request), { limited_by_cap: true }),
        }),
      },
    });
    const note = await screen.findByText("The plan's deposit limit stops deposits here.");
    expect(note.closest('[role="status"]')).not.toBeNull();
  });

  it('does not mention the cap when it does not bind', async () => {
    renderExtras();
    await screen.findByText(/You would have/);
    expect(text()).not.toContain('deposit limit stops');
  });

  it('limits the deposit slider to the monthly cap', async () => {
    renderExtras({ plan: { monthly_cap_agorot: 15000 } });
    const slider = (await depositSlider()) as HTMLInputElement;
    expect(slider.max).toBe('150');
    expect(slider.min).toBe('0');
  });

  it('without a cap the deposit slider goes to ten times the average, at least 500 shekels', async () => {
    renderExtras();
    expect(((await depositSlider()) as HTMLInputElement).max).toBe('800');
    document.body.replaceChildren();
    renderExtras({ replies: { forecast: { body: { ...forecast, average_monthly_deposit: 1000 } } } });
    expect(((await depositSlider()) as HTMLInputElement).max).toBe('500');
  });

  it('keeps what is typed above the most, sends the most and says so', async () => {
    const { api, user } = renderExtras();
    const slider = (await depositSlider()) as HTMLInputElement;
    const field = screen.getByRole('textbox', { name: 'Monthly deposit, exact amount' }) as HTMLInputElement;
    await screen.findByText(/You would have/);
    await user.clear(field);
    await user.type(field, '900.56');
    expect(field.value).toBe('900.56');
    expect(slider.value).toBe('800');
    expect(screen.getByText(/The most is .*800\.00.* a month/)).toBeTruthy();
    await waitFor(() => expect(depositOf(simulationCalls(api.calls).at(-1) as MockRequest)).toBe(80000), {
      timeout: 1500,
    });
    // Leaving the field shows the value that is really used.
    await user.tab();
    expect(field.value).toBe('800.00');
    expect(screen.queryByText(/The most is/)).toBeNull();
  });

  it('keeps the months typed above the most, sends the most and says so', async () => {
    const { api, user } = renderExtras();
    const slider = (await monthsSlider()) as HTMLInputElement;
    const field = screen.getByRole('spinbutton', {
      name: 'Time in months, exact number',
    }) as HTMLInputElement;
    await screen.findByText(/You would have/);
    await user.clear(field);
    await user.type(field, '40');
    expect(field.value).toBe('40');
    expect(slider.value).toBe('6');
    expect(screen.getByText(/The most is 6 months/)).toBeTruthy();
    expect(new URLSearchParams(simulationCalls(api.calls).at(-1)?.query).get('months')).toBe('6');
    await user.tab();
    expect(field.value).toBe('6');
    expect(screen.queryByText(/The most is/)).toBeNull();
  });

  it('labels the end of the deposit slider with the highest value it can reach', async () => {
    renderExtras({ plan: { monthly_cap_agorot: 15050 } });
    const slider = (await depositSlider()) as HTMLInputElement;
    expect(slider.max).toBe('150');
    expect(text()).toContain(money(15000, 'en'));
    expect(text()).not.toContain(money(15050, 'en'));
  });

  it('says it is only a what-if', async () => {
    renderExtras();
    expect(await screen.findByText(planExtrasMessages.en.sim_intro as string)).toBeTruthy();
  });

  it('sends no request with a method other than GET', async () => {
    const { api, user } = renderExtras();
    const slider = await depositSlider();
    await screen.findByText(/You would have/);
    fireEvent.change(slider, { target: { value: '30' } });
    await user.click(screen.getByText('Show as a table'));
    await waitFor(() => expect(simulationCalls(api.calls)).toHaveLength(2), { timeout: 1500 });
    expect(api.calls.every((call) => call.method === 'GET')).toBe(true);
  });

  it('is absent on a matured plan', async () => {
    const { api } = renderExtras({ plan: { status: 'matured' } });
    await heading('Your money worked for you');
    expect(screen.queryByRole('heading', { name: 'What if?' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Goal forecast' })).toBeNull();
    expect(simulationCalls(api.calls)).toHaveLength(0);
    expect(requestsTo(api.calls, '/forecast')).toHaveLength(0);
  });

  it('is hidden when the feature is off, while the forecast stays', async () => {
    renderExtras({ replies: { simulation: apiError(409, 'feature_disabled') } });
    await heading('Goal forecast');
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'What if?' })).toBeNull());
  });
});

describe('the slot', () => {
  it('each card hides on feature_disabled without affecting the others', async () => {
    renderExtras({
      replies: {
        forecast: apiError(409, 'feature_disabled'),
        earnings: apiError(409, 'feature_disabled'),
      },
    });
    await heading('What if?');
    expect(screen.queryByRole('heading', { name: 'Goal forecast' })).toBeNull();
    // With the earnings feature off only the plan's single figure remains.
    await screen.findByText('Interest earned');
    expect(screen.queryByText('Interest this month')).toBeNull();
    // Without a forecast the simulator starts at 0.
    expect(((await screen.findByRole('slider', { name: 'Monthly deposit' })) as HTMLInputElement).value).toBe(
      '0',
    );
  });

  it('shows an error for one card and keeps the others', async () => {
    renderExtras({ replies: { forecast: apiError(500, 'internal') } });
    await heading('What if?');
    await heading('Your money worked for you');
    expect(await screen.findByText(planExtrasMessages.en.load_failed as string)).toBeTruthy();
  });

  it.each([
    ['en', 'phone'],
    ['en', 'desktop'],
    ['he', 'phone'],
    ['he', 'desktop'],
  ] as const)('shows the same cards in %s on %s', async (lang, viewport) => {
    renderExtras({ lang, viewport });
    const messages = planExtrasMessages[lang];
    await heading(messages.earnings_title as string);
    await heading(messages.forecast_title as string);
    await heading(messages.sim_title as string);
    expect(await screen.findByRole('slider', { name: messages.sim_deposit_label as string })).toBeTruthy();
    expect(screen.getByRole('slider', { name: messages.sim_months_label as string })).toBeTruthy();
    expect(screen.getAllByRole('spinbutton')).toHaveLength(1);
    expect(within(document.body).getAllByRole('textbox')).toHaveLength(1);
    await waitFor(() => expect(text()).toContain(money(31260 + 8000 * 6, lang)));
  });
});
