import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Plan, PlanType, User } from '@/lib/api';
import { apiError } from '@/test/mockApi';
import { renderApp, TEST_PARENT } from '@/test/render';
import { openPlanMessages } from './messages';

const hebrew = /[֐-׿]/;
const texts = (message: string | { one: string; two?: string; other: string }) =>
  typeof message === 'string' ? [message] : Object.values(message);

const user = (overrides: Partial<User>): User => ({
  id: 5,
  role: 'kid',
  username: 'noa',
  display_name: 'Noa',
  language: 'en',
  pocket_money_agorot: 0,
  min_saving_agorot: 0,
  active: true,
  must_change_password: false,
  ...overrides,
});

const people: User[] = [
  user({ id: 1, role: 'parent', username: 'dana', display_name: 'Dana' }),
  user({ id: 5, display_name: 'Noa' }),
  user({ id: 6, username: 'omri', display_name: 'Omri' }),
  user({ id: 7, username: 'old', display_name: 'Retired Kid', active: false }),
];

const goalSaver: PlanType = {
  id: 1,
  name: 'Goal saver',
  description: '',
  offered: true,
  accepts_pocket_money: true,
  accepts_external: true,
  accepts_rollover: false,
  bonus_rate_bp: 7959,
  bonus_months: 12,
  base_rate_bp: 400,
  term_months: 12,
  monthly_cap_agorot: 20000,
  total_cap_agorot: 150000,
  withdrawal_rule: 'penalty',
  penalty_months: 2,
  tax_rate_bp: 1000,
  is_goal: true,
};

const longSaver: PlanType = {
  ...goalSaver,
  id: 2,
  name: 'Long saver',
  bonus_rate_bp: 400,
  bonus_months: 0,
  term_months: 24,
  monthly_cap_agorot: null,
  total_cap_agorot: null,
  withdrawal_rule: 'free',
  penalty_months: 0,
  tax_rate_bp: 0,
  is_goal: false,
};

const retiredType: PlanType = { ...longSaver, id: 3, name: 'Retired type', offered: false };

const opened: Plan = {
  ...longSaver,
  id: 77,
  kid_id: 5,
  plan_type_id: 2,
  name: 'Bike',
  goal_name: null,
  goal_amount_agorot: null,
  emblem: null,
  opened_on: '2026-12-04',
  bonus_until: '2026-12-04',
  matures_on: '2028-12-04',
  status: 'active',
};

function renderOpen(path = '/parent/open-plan', viewport: 'phone' | 'desktop' = 'desktop') {
  const rendered = renderApp({
    path,
    me: TEST_PARENT,
    lang: 'en',
    viewport,
    api: {
      'GET /api/v1/overview': apiError(500, 'internal'),
      'GET /api/v1/users': { body: people },
      'GET /api/v1/plan-types': { body: [goalSaver, longSaver, retiredType] },
    },
  });
  return rendered;
}

type Rendered = ReturnType<typeof renderOpen>;

const field = (name: string) => screen.getByLabelText(name);
const posts = (api: Rendered['api']) => api.calls.filter((call) => call.method === 'POST');

async function replaceText(user: Rendered['user'], name: string, text: string) {
  const input = field(name);
  await user.clear(input);
  if (text !== '') await user.type(input, text);
}

async function ready(path?: string, viewport?: 'phone' | 'desktop') {
  const rendered = renderOpen(path, viewport);
  await screen.findByRole('heading', { level: 1, name: 'Open a plan' });
  await screen.findByRole('radio', { name: /Long saver/ });
  return rendered;
}

/** Fills the minimum for a plain (non-goal) plan on Long saver for Noa. */
async function fillPlain({ user: actor }: Rendered, name = 'Bike') {
  await actor.selectOptions(field('Kid'), 'Noa');
  await actor.click(screen.getByRole('radio', { name: /Long saver/ }));
  await actor.type(field('Plan name'), name);
}

describe('open-a-plan messages', () => {
  it('has the same keys in both languages, Hebrew only in Hebrew', () => {
    expect(Object.keys(openPlanMessages.he).sort()).toEqual(Object.keys(openPlanMessages.en).sort());
    for (const message of Object.values(openPlanMessages.en)) {
      for (const text of texts(message)) expect(hebrew.test(text)).toBe(false);
    }
  });
});

describe.each(['phone', 'desktop'] as const)('open a plan (%s)', (viewport) => {
  it('lists only active kids and offered types', async () => {
    await ready('/parent/open-plan', viewport);
    const options = within(field('Kid'))
      .getAllByRole('option')
      .map((option) => option.textContent);
    expect(options).toEqual(['Choose', 'Noa', 'Omri']);
    expect(screen.getByRole('radio', { name: /Goal saver/ })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Long saver/ })).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: /Retired type/ })).not.toBeInTheDocument();
  });

  it('opens the plan and goes to its page', async () => {
    const rendered = await ready('/parent/open-plan', viewport);
    const { api } = rendered;
    api.set('POST /api/v1/plans', { status: 201, body: opened });
    api.set('GET /api/v1/plans/77', apiError(404, 'not_found'));
    api.set('GET /api/v1/plans/77/summary', apiError(404, 'not_found'));
    api.set('GET /api/v1/plans/77/series', apiError(404, 'not_found'));
    api.set('GET /api/v1/plans/77/entries', apiError(404, 'not_found'));
    await fillPlain(rendered);
    await rendered.user.click(screen.getByRole('button', { name: 'Open the plan' }));

    await waitFor(() => expect(posts(api)).toHaveLength(1));
    expect(posts(api)[0]?.body).toEqual({ kid_id: 5, plan_type_id: 2, name: 'Bike' });
    expect(posts(api)[0]?.headers['idempotency-key']).toMatch(/^[0-9a-f-]{36}$/);
    await waitFor(() => expect(api.calls.some((call) => call.path === '/api/v1/plans/77')).toBe(true));
    expect(await screen.findByText('The plan was opened.')).toBeInTheDocument();
  });
});

describe('choose a stamp when opening', () => {
  async function chooseStamp(actor: Rendered['user'], stamp: string) {
    await actor.click(screen.getByRole('button', { name: 'Change stamp' }));
    await actor.click(screen.getByRole('radio', { name: stamp }));
    await actor.click(screen.getByRole('button', { name: 'Save' }));
  }

  it('offers Change stamp, and the stamp is sent only when one is chosen', async () => {
    const rendered = await ready();
    const { api, user: actor } = rendered;
    api.set('POST /api/v1/plans', { status: 201, body: opened });
    api.set('GET /api/v1/plans/77', apiError(404, 'not_found'));
    api.set('GET /api/v1/plans/77/summary', apiError(404, 'not_found'));
    api.set('GET /api/v1/plans/77/series', apiError(404, 'not_found'));
    api.set('GET /api/v1/plans/77/entries', apiError(404, 'not_found'));
    await chooseStamp(actor, 'Rocket');
    await fillPlain(rendered);
    await actor.click(screen.getByRole('button', { name: 'Open the plan' }));
    await waitFor(() => expect(posts(api)).toHaveLength(1));
    expect(posts(api)[0]?.body).toEqual({ kid_id: 5, plan_type_id: 2, name: 'Bike', emblem: 'rocket' });
  });

  it('shows the chosen stamp in the summary', async () => {
    const { user: actor } = await ready();
    await actor.type(field('Plan name'), 'Bike');
    await chooseStamp(actor, 'Rocket');
    const summary = screen.getByRole('region', { name: 'Before opening' });
    expect(summary.querySelector('svg[data-emblem="rocket"]')).not.toBeNull();
  });

  it('Cancel and Save inside the dialog do not submit the form', async () => {
    const { user: actor } = await ready();
    const onSubmit = vi.fn((event: Event) => event.preventDefault());
    document.querySelector('form')?.addEventListener('submit', onSubmit);
    await actor.click(screen.getByRole('button', { name: 'Change stamp' }));
    await actor.click(screen.getByRole('button', { name: 'Cancel' }));
    await actor.click(screen.getByRole('button', { name: 'Change stamp' }));
    await actor.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('Enter on a stamp in the dialog does not submit the form', async () => {
    const { user: actor, api } = await ready();
    const onSubmit = vi.fn((event: Event) => event.preventDefault());
    document.querySelector('form')?.addEventListener('submit', onSubmit);
    await actor.click(screen.getByRole('button', { name: 'Change stamp' }));
    screen.getByRole('radio', { name: 'Rocket' }).focus();
    await actor.keyboard('{Enter}');
    expect(onSubmit).not.toHaveBeenCalled();
    expect(posts(api)).toHaveLength(0);
  });

  it('a stamp chosen after a failed submit gets a new Idempotency-Key', async () => {
    const rendered = await ready();
    const { api, user: actor } = rendered;
    api.set('POST /api/v1/plans', 'network-error');
    await fillPlain(rendered);
    await actor.click(screen.getByRole('button', { name: 'Open the plan' }));
    await waitFor(() => expect(posts(api)).toHaveLength(1));
    await screen.findByText(/no answer from the server/i);
    await chooseStamp(actor, 'Rocket');
    await actor.click(screen.getByRole('button', { name: 'Open the plan' }));
    await waitFor(() => expect(posts(api)).toHaveLength(2));
    const [first, second] = posts(api).map((call) => call.headers['idempotency-key']);
    expect(second).not.toBe(first);
  });
});

describe('open a plan', () => {
  it('preselects the kid from the query string', async () => {
    await ready('/parent/open-plan?kid=6');
    expect(field('Kid')).toHaveValue('6');
  });

  it('ignores a kid in the query string who is not active', async () => {
    await ready('/parent/open-plan?kid=7');
    expect(field('Kid')).toHaveValue('');
  });

  it('prefills the terms from the chosen type', async () => {
    const { user: actor } = await ready();
    await actor.click(screen.getByRole('radio', { name: /Goal saver/ }));
    expect(field('Bonus rate (per year)')).toHaveValue('79.59');
    expect(field('Bonus months')).toHaveValue('12');
    expect(field('Monthly deposit limit')).toHaveValue('200.00');
    expect(field('Tax on profit')).toHaveValue('10.00');
    expect(screen.getByRole('radio', { name: /With a penalty/ })).toBeChecked();

    await actor.click(screen.getByRole('radio', { name: /Long saver/ }));
    expect(field('Plan length (months)')).toHaveValue('24');
    expect(screen.getByRole('checkbox', { name: 'No monthly cap' })).toBeChecked();
    expect(screen.getByRole('radio', { name: /^Free/ })).toBeChecked();
  });

  it('shows each type with a one-line summary of its terms', async () => {
    await ready();
    const goal = screen.getByRole('radio', { name: /Goal saver/ });
    expect(goal).toHaveAccessibleDescription(
      '79.59% a year for the first 12 months, then 4% a year, With a penalty',
    );
  });

  it('says terms cannot be changed later', async () => {
    await ready();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Adjust for this plan (optional)' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Terms cannot be changed after the plan is opened/)).toBeInTheDocument();
  });

  it('sends no term_overrides when nothing was changed', async () => {
    const rendered = await ready();
    rendered.api.set('POST /api/v1/plans', { status: 201, body: opened });
    rendered.api.set('GET /api/v1/plans/77', apiError(404, 'not_found'));
    rendered.api.set('GET /api/v1/plans/77/summary', apiError(404, 'not_found'));
    rendered.api.set('GET /api/v1/plans/77/series', apiError(404, 'not_found'));
    rendered.api.set('GET /api/v1/plans/77/entries', apiError(404, 'not_found'));
    await fillPlain(rendered);
    await rendered.user.click(screen.getByRole('button', { name: 'Open the plan' }));
    await waitFor(() => expect(posts(rendered.api)).toHaveLength(1));
    expect(posts(rendered.api)[0]?.body).not.toHaveProperty('term_overrides');
  });

  it('sends only the changed fields as overrides', async () => {
    const rendered = await ready();
    rendered.api.set('POST /api/v1/plans', { status: 201, body: opened });
    rendered.api.set('GET /api/v1/plans/77', apiError(404, 'not_found'));
    rendered.api.set('GET /api/v1/plans/77/summary', apiError(404, 'not_found'));
    rendered.api.set('GET /api/v1/plans/77/series', apiError(404, 'not_found'));
    rendered.api.set('GET /api/v1/plans/77/entries', apiError(404, 'not_found'));
    await fillPlain(rendered);
    await replaceText(rendered.user, 'Plan length (months)', '36');
    await replaceText(rendered.user, 'Tax on profit', '5');
    await rendered.user.click(screen.getByRole('button', { name: 'Open the plan' }));
    await waitFor(() => expect(posts(rendered.api)).toHaveLength(1));
    expect(posts(rendered.api)[0]?.body).toEqual({
      kid_id: 5,
      plan_type_id: 2,
      name: 'Bike',
      term_overrides: { term_months: 36, tax_rate_bp: 500 },
    });
  });

  it('a cleared cap is sent as null', async () => {
    const rendered = await ready();
    rendered.api.set('POST /api/v1/plans', { status: 201, body: opened });
    rendered.api.set('GET /api/v1/plans/77', apiError(404, 'not_found'));
    rendered.api.set('GET /api/v1/plans/77/summary', apiError(404, 'not_found'));
    rendered.api.set('GET /api/v1/plans/77/series', apiError(404, 'not_found'));
    rendered.api.set('GET /api/v1/plans/77/entries', apiError(404, 'not_found'));
    await rendered.user.selectOptions(field('Kid'), 'Noa');
    await rendered.user.click(screen.getByRole('radio', { name: /Goal saver/ }));
    await rendered.user.type(field('Plan name'), 'Camera');
    await rendered.user.type(field('Goal amount'), '2400');
    await rendered.user.click(screen.getByRole('checkbox', { name: 'No monthly cap' }));
    await rendered.user.click(screen.getByRole('button', { name: 'Open the plan' }));
    await waitFor(() => expect(posts(rendered.api)).toHaveLength(1));
    expect(posts(rendered.api)[0]?.body).toEqual({
      kid_id: 5,
      plan_type_id: 1,
      name: 'Camera',
      goal_amount_agorot: 240000,
      term_overrides: { monthly_cap_agorot: null },
    });
  });

  it('asks before discarding edited terms when the type changes', async () => {
    const { user: actor } = await ready();
    await actor.click(screen.getByRole('radio', { name: /Long saver/ }));
    // Nothing edited yet: switching needs no question.
    await actor.click(screen.getByRole('radio', { name: /Goal saver/ }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(field('Bonus months')).toHaveValue('12');

    await replaceText(actor, 'Bonus months', '6');
    await actor.click(screen.getByRole('radio', { name: /Long saver/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Replace your changes?' });
    // The plan type's name is typed by a person, so it is bidi-isolated inside the sentence.
    expect(dialog).toHaveTextContent('Switching to \u2068Long saver\u2069 replaces');
    // Declining keeps the type and the edit.
    await actor.click(within(dialog).getByRole('button', { name: 'Keep my changes' }));
    expect(screen.getByRole('radio', { name: /Goal saver/ })).toBeChecked();
    expect(field('Bonus months')).toHaveValue('6');

    await actor.click(screen.getByRole('radio', { name: /Long saver/ }));
    await actor.click(
      within(await screen.findByRole('dialog', { name: 'Replace your changes?' })).getByRole('button', {
        name: 'Replace the terms',
      }),
    );
    expect(screen.getByRole('radio', { name: /Long saver/ })).toBeChecked();
    expect(field('Plan length (months)')).toHaveValue('24');
    expect(field('Bonus months')).toHaveValue('0');
  });

  it('a goal plan requires a target and a plain plan sends no goal fields', async () => {
    const rendered = await ready();
    const { api, user: actor } = rendered;
    api.set('POST /api/v1/plans', { status: 201, body: opened });
    api.set('GET /api/v1/plans/77', apiError(404, 'not_found'));
    api.set('GET /api/v1/plans/77/summary', apiError(404, 'not_found'));
    api.set('GET /api/v1/plans/77/series', apiError(404, 'not_found'));
    api.set('GET /api/v1/plans/77/entries', apiError(404, 'not_found'));

    await actor.selectOptions(field('Kid'), 'Noa');
    await actor.click(screen.getByRole('radio', { name: /Goal saver/ }));
    await actor.type(field('Plan name'), 'Camera');
    await actor.type(field('Goal name'), 'Mirrorless');
    await actor.click(screen.getByRole('button', { name: 'Open the plan' }));
    expect(await screen.findByText('Enter a goal amount above zero.')).toBeInTheDocument();
    expect(posts(api)).toHaveLength(0);

    // Turning the goal off in the terms hides the goal fields and nothing goal-related is sent.
    await actor.click(screen.getByRole('radio', { name: /Long-term/ }));
    expect(screen.queryByLabelText('Goal amount')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Goal name')).not.toBeInTheDocument();
    await actor.click(screen.getByRole('button', { name: 'Open the plan' }));
    await waitFor(() => expect(posts(api)).toHaveLength(1));
    const body = posts(api)[0]?.body as Record<string, unknown>;
    expect(body).not.toHaveProperty('goal_name');
    expect(body).not.toHaveProperty('goal_amount_agorot');
    expect(body.term_overrides).toEqual({ is_goal: false });
  });

  it('refuses a goal amount of zero', async () => {
    const { user: actor, api } = await ready();
    await actor.selectOptions(field('Kid'), 'Noa');
    await actor.click(screen.getByRole('radio', { name: /Goal saver/ }));
    await actor.type(field('Plan name'), 'Camera');
    await actor.type(field('Goal amount'), '0');
    await actor.click(screen.getByRole('button', { name: 'Open the plan' }));
    expect(await screen.findByText('Enter a goal amount above zero.')).toBeInTheDocument();
    expect(posts(api)).toHaveLength(0);
  });

  it('needs a kid and a name of 1 to 100 characters', async () => {
    const { user: actor, api } = await ready();
    await actor.click(screen.getByRole('button', { name: 'Open the plan' }));
    expect(await screen.findByText('Choose a kid.')).toBeInTheDocument();
    expect(screen.getByText('Enter a name.')).toBeInTheDocument();

    await actor.selectOptions(field('Kid'), 'Noa');
    fireEvent.change(field('Plan name'), { target: { value: 'x'.repeat(101) } });
    await actor.click(screen.getByRole('button', { name: 'Open the plan' }));
    expect(await screen.findByText('The name can have up to 100 characters.')).toBeInTheDocument();
    expect(posts(api)).toHaveLength(0);
  });

  it('shows term errors beside their fields and sends nothing', async () => {
    const { user: actor, api } = await ready();
    await actor.selectOptions(field('Kid'), 'Noa');
    await actor.type(field('Plan name'), 'Bike');
    await replaceText(actor, 'Plan length (months)', '999');
    await actor.click(screen.getByRole('button', { name: 'Open the plan' }));
    expect(field('Plan length (months)')).toBeInvalid();
    expect(posts(api)).toHaveLength(0);
    await replaceText(actor, 'Plan length (months)', '12');
    expect(field('Plan length (months)')).not.toBeInvalid();
  });

  it('restates the terms in plain words, with what the dates mean', async () => {
    const { user: actor } = await ready();
    await actor.click(screen.getByRole('radio', { name: /Goal saver/ }));
    await actor.type(field('Goal amount'), '2400');
    const summary = screen.getByRole('region', { name: 'Before opening' });
    expect(
      within(summary).getByText(/79\.59% a year for the first 12 months, then 4% a year/),
    ).toBeInTheDocument();
    expect(within(summary).getByText(/Up to .*200\.00.* can be deposited each month/)).toBeInTheDocument();
    expect(within(summary).getByText(/Saving towards a goal of .*2,400\.00/)).toBeInTheDocument();
    expect(
      within(summary).getByText(
        'The plan opens today. The bonus rate lasts 12 months, and the plan ends after 12 months.',
      ),
    ).toBeInTheDocument();
  });

  it('the summary sheet shows the typed name', async () => {
    const { user: actor } = await ready();
    const summary = screen.getByRole('region', { name: 'Before opening' });
    // No name yet: no stamp to stand for it.
    expect(summary.querySelector('svg')).toBeNull();
    await actor.type(field('Plan name'), 'Camera');
    expect(within(summary).getByText('Camera')).toBeInTheDocument();
    expect(summary.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('retries with the same Idempotency-Key and uses a new one after an edit', async () => {
    const rendered = await ready();
    const { api, user: actor } = rendered;
    api.set('POST /api/v1/plans', 'network-error');
    await fillPlain(rendered);
    await actor.click(screen.getByRole('button', { name: 'Open the plan' }));
    await waitFor(() => expect(posts(api)).toHaveLength(1));
    await screen.findByText(/no answer from the server/i);
    await actor.click(screen.getByRole('button', { name: 'Open the plan' }));
    await waitFor(() => expect(posts(api)).toHaveLength(2));
    const [first, second] = posts(api).map((call) => call.headers['idempotency-key']);
    expect(second).toBe(first);

    await actor.type(field('Plan name'), '2');
    await actor.click(screen.getByRole('button', { name: 'Open the plan' }));
    await waitFor(() => expect(posts(api)).toHaveLength(3));
    expect(posts(api)[2]?.headers['idempotency-key']).not.toBe(first);
  });

  it('plan_type_not_offered is explained in words', async () => {
    const rendered = await ready();
    rendered.api.set('POST /api/v1/plans', apiError(409, 'plan_type_not_offered'));
    await fillPlain(rendered);
    await rendered.user.click(screen.getByRole('button', { name: 'Open the plan' }));
    expect(await screen.findByText('This plan type is no longer offered.')).toBeInTheDocument();
  });

  it('invalid_input from the server is shown on the form', async () => {
    const rendered = await ready();
    rendered.api.set('POST /api/v1/plans', apiError(400, 'invalid_input'));
    await fillPlain(rendered);
    await rendered.user.click(screen.getByRole('button', { name: 'Open the plan' }));
    expect(await screen.findByText(/Some of the details are not valid/)).toBeInTheDocument();
  });

  it('points to People when there are no active kids', async () => {
    renderApp({
      path: '/parent/open-plan',
      me: TEST_PARENT,
      lang: 'en',
      api: {
        'GET /api/v1/overview': apiError(500, 'internal'),
        'GET /api/v1/users': { body: [people[0], people[3]] },
        'GET /api/v1/plan-types': { body: [longSaver] },
      },
    });
    expect(await screen.findByText('There are no active kids yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to People' })).toHaveAttribute('href', '/parent/people');
  });

  it('points to Plan types when no type is offered', async () => {
    renderApp({
      path: '/parent/open-plan',
      me: TEST_PARENT,
      lang: 'en',
      api: {
        'GET /api/v1/overview': apiError(500, 'internal'),
        'GET /api/v1/users': { body: people },
        'GET /api/v1/plan-types': { body: [retiredType] },
      },
    });
    expect(await screen.findByText('No plan type is offered right now')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to Plan types' })).toHaveAttribute(
      'href',
      '/parent/plan-types',
    );
  });
});
