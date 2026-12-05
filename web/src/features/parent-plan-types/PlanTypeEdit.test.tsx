import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { PlanType } from '@/lib/api';
import { apiError } from '@/test/mockApi';
import { renderApp, TEST_PARENT } from '@/test/render';
import { planTypesMessages } from './messages';

const hebrew = /[֐-׿]/;
const texts = (message: string | { one: string; two?: string; other: string }) =>
  typeof message === 'string' ? [message] : Object.values(message);

const goalSaver: PlanType = {
  id: 1,
  name: 'Goal saver',
  description: 'Save towards something',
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

function renderEdit(path: string, viewport: 'phone' | 'desktop' = 'desktop') {
  return renderApp({
    path,
    me: TEST_PARENT,
    lang: 'en',
    viewport,
    api: {
      'GET /api/v1/plan-types': { body: [] },
      'GET /api/v1/plan-types/1': { body: goalSaver },
    },
  });
}

const field = (name: string) => screen.getByLabelText(name);
const posts = (api: ReturnType<typeof renderEdit>['api']) =>
  api.calls.filter((call) => call.method === 'POST' || call.method === 'PATCH');

async function replaceText(user: ReturnType<typeof renderEdit>['user'], name: string, text: string) {
  const input = field(name);
  await user.clear(input);
  if (text !== '') await user.type(input, text);
}

describe('plan type editor messages', () => {
  it('has the same keys in both languages, Hebrew only in Hebrew', () => {
    expect(Object.keys(planTypesMessages.he).sort()).toEqual(Object.keys(planTypesMessages.en).sort());
    for (const message of Object.values(planTypesMessages.en)) {
      for (const text of texts(message)) expect(hebrew.test(text)).toBe(false);
    }
  });
});

describe.each(['phone', 'desktop'] as const)('plan type editor (%s)', (viewport) => {
  it('creating sends every field with rates in basis points and amounts in agorot', async () => {
    const { api, user } = renderEdit('/parent/plan-types/new', viewport);
    api.set('POST /api/v1/plan-types', { status: 201, body: { ...goalSaver, id: 9 } });
    await screen.findByRole('heading', { level: 1, name: 'New plan type' });

    await user.type(field('Name'), '  Goal saver ');
    await user.type(field('Description'), 'Save towards something');
    await replaceText(user, 'Bonus rate (per year)', '79.59');
    await replaceText(user, 'Bonus months', '12');
    await user.type(field('Regular rate (per year)'), '4');
    await user.click(screen.getByRole('checkbox', { name: 'No monthly cap' }));
    await user.type(field('Monthly deposit limit'), '200');
    await user.click(screen.getByRole('checkbox', { name: 'No total cap' }));
    await user.type(field('Total deposit limit'), '1,500.00');
    await user.click(screen.getByRole('radio', { name: /With a penalty/ }));
    await user.type(field('Months of interest lost as a penalty'), '2');
    await replaceText(user, 'Tax on profit', '10');
    await user.click(screen.getByRole('radio', { name: /^Goal/ }));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(posts(api)).toHaveLength(1));
    expect(posts(api)[0]).toMatchObject({ method: 'POST', path: '/api/v1/plan-types' });
    expect(posts(api)[0]?.body).toEqual({
      name: 'Goal saver',
      description: 'Save towards something',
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
    });
    // Back on the list, with the confirmation.
    expect(await screen.findByText('The plan type was created.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Plan types' })).toBeInTheDocument();
  });
});

describe('plan type editor', () => {
  it('editing loads the type and saves changes', async () => {
    const { api, user } = renderEdit('/parent/plan-types/1');
    api.set('PATCH /api/v1/plan-types/1', { body: { ...goalSaver, name: 'Goal saver 2' } });
    await screen.findByRole('heading', { level: 1, name: 'Edit plan type' });
    await waitFor(() => expect(field('Name')).toHaveValue('Goal saver'));

    expect(field('Description')).toHaveValue('Save towards something');
    expect(field('Bonus rate (per year)')).toHaveValue('79.59');
    expect(field('Bonus months')).toHaveValue('12');
    expect(field('Regular rate (per year)')).toHaveValue('4.00');
    expect(field('Monthly deposit limit')).toHaveValue('200.00');
    expect(field('Total deposit limit')).toHaveValue('1500.00');
    expect(field('Tax on profit')).toHaveValue('10.00');
    expect(screen.getByRole('radio', { name: /With a penalty/ })).toBeChecked();
    expect(field('Months of interest lost as a penalty')).toHaveValue('2');

    await replaceText(user, 'Name', 'Goal saver 2');
    await replaceText(user, 'Regular rate (per year)', '4.5');
    await user.click(screen.getByRole('checkbox', { name: 'Offered for new plans' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(posts(api)).toHaveLength(1));
    expect(posts(api)[0]).toMatchObject({ method: 'PATCH', path: '/api/v1/plan-types/1' });
    expect(posts(api)[0]?.body).toEqual({
      name: 'Goal saver 2',
      description: 'Save towards something',
      offered: false,
      accepts_pocket_money: true,
      accepts_external: true,
      accepts_rollover: false,
      bonus_rate_bp: 7959,
      bonus_months: 12,
      base_rate_bp: 450,
      term_months: 12,
      monthly_cap_agorot: 20000,
      total_cap_agorot: 150000,
      withdrawal_rule: 'penalty',
      penalty_months: 2,
      tax_rate_bp: 1000,
      is_goal: true,
    });
    expect(await screen.findByText('The plan type was saved.')).toBeInTheDocument();
  });

  it('the penalty months field appears only for the penalty rule', async () => {
    const { user } = renderEdit('/parent/plan-types/new');
    await screen.findByRole('heading', { level: 1, name: 'New plan type' });
    const penalty = 'Months of interest lost as a penalty';

    expect(screen.queryByLabelText(penalty)).not.toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: /With a penalty/ }));
    expect(field(penalty)).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: /Free/ }));
    expect(screen.queryByLabelText(penalty)).not.toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: /Locked/ }));
    expect(screen.queryByLabelText(penalty)).not.toBeInTheDocument();
  });

  it('sends 0 penalty months when the rule is not penalty, even after one was typed', async () => {
    const { api, user } = renderEdit('/parent/plan-types/1');
    api.set('PATCH /api/v1/plan-types/1', { body: goalSaver });
    await waitFor(() => expect(field('Name')).toHaveValue('Goal saver'));
    await user.click(screen.getByRole('radio', { name: /Free/ }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(posts(api)).toHaveLength(1));
    expect(posts(api)[0]?.body).toMatchObject({ withdrawal_rule: 'free', penalty_months: 0 });
  });

  it('ticking "no cap" clears and disables the amount', async () => {
    const { api, user } = renderEdit('/parent/plan-types/1');
    api.set('PATCH /api/v1/plan-types/1', { body: goalSaver });
    await waitFor(() => expect(field('Monthly deposit limit')).toHaveValue('200.00'));

    await user.click(screen.getByRole('checkbox', { name: 'No monthly cap' }));
    expect(field('Monthly deposit limit')).toHaveValue('');
    expect(field('Monthly deposit limit')).toBeDisabled();
    expect(field('Total deposit limit')).toBeEnabled();

    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(posts(api)).toHaveLength(1));
    expect(posts(api)[0]?.body).toMatchObject({ monthly_cap_agorot: null, total_cap_agorot: 150000 });
  });

  it('field errors are shown beside their fields and nothing is sent', async () => {
    const { api, user } = renderEdit('/parent/plan-types/new');
    await screen.findByRole('heading', { level: 1, name: 'New plan type' });

    // The name and the regular rate are empty; the term is out of range; no source is ticked.
    await replaceText(user, 'Plan length (months)', '241');
    await user.click(screen.getByRole('checkbox', { name: 'Accepts pocket money' }));
    await user.click(screen.getByRole('checkbox', { name: 'Accepts money from other sources' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Enter a name.')).toBeInTheDocument();
    expect(field('Name')).toBeInvalid();
    expect(field('Regular rate (per year)')).toHaveAccessibleDescription(/Enter a value\./);
    expect(field('Plan length (months)')).toHaveAccessibleDescription(
      'How long until the plan ends. The term must be between 1 and 240 months.',
    );
    expect(screen.getByText('Choose at least one deposit source.')).toBeInTheDocument();
    expect(posts(api)).toHaveLength(0);
  });

  it('clears a field error when that field changes and keeps the others', async () => {
    const { user } = renderEdit('/parent/plan-types/new');
    await screen.findByRole('heading', { level: 1, name: 'New plan type' });
    await replaceText(user, 'Plan length (months)', '241');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Enter a name.')).toBeInTheDocument();
    expect(field('Plan length (months)')).toBeInvalid();
    expect(field('Regular rate (per year)')).toBeInvalid();

    await user.type(field('Regular rate (per year)'), '4');
    expect(field('Regular rate (per year)')).not.toBeInvalid();
    expect(field('Plan length (months)')).toBeInvalid();
    await user.type(field('Name'), 'A');
    expect(screen.queryByText('Enter a name.')).not.toBeInTheDocument();
  });

  it.each([
    ['name', 'Name', 100, 'The name must be 1 to 100 characters.'],
    ['description', 'Description', 1000, 'The description can be at most 1000 characters.'],
  ] as const)(
    'the %s limit counts characters: the limit saves, one more is refused',
    async (_key, label, limit, message) => {
      const { api, user } = renderEdit('/parent/plan-types/1');
      api.set('PATCH /api/v1/plan-types/1', { body: goalSaver });
      await waitFor(() => expect(field('Name')).toHaveValue('Goal saver'));
      const set = (text: string) => fireEvent.change(field(label), { target: { value: text } });

      // Emoji are two UTF-16 units each; the server counts runes, so must we.
      set('😀'.repeat(limit + 1));
      await user.click(screen.getByRole('button', { name: 'Save' }));
      expect(await screen.findByText(message)).toBeInTheDocument();
      expect(posts(api)).toHaveLength(0);

      set('😀'.repeat(limit));
      await user.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() => expect(posts(api)).toHaveLength(1));
      const body = posts(api)[0]?.body as { name: string; description: string };
      expect([...body[label === 'Name' ? 'name' : 'description']]).toHaveLength(limit);
    },
  );

  it('trims the name before counting it', async () => {
    const { api, user } = renderEdit('/parent/plan-types/1');
    api.set('PATCH /api/v1/plan-types/1', { body: goalSaver });
    await waitFor(() => expect(field('Name')).toHaveValue('Goal saver'));
    fireEvent.change(field('Name'), { target: { value: ` ${'a'.repeat(100)} ` } });
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(posts(api)).toHaveLength(1));
  });

  it('shows not found for an id that is not a number, without asking the server', async () => {
    const { api } = renderEdit('/parent/plan-types/abc');
    expect(await screen.findByRole('heading', { level: 1, name: "We can't find that" })).toBeInTheDocument();
    expect(api.calls.filter((call) => call.path.includes('plan-types'))).toHaveLength(0);
  });

  it('shows the server refusal as a form-level error', async () => {
    const { api, user } = renderEdit('/parent/plan-types/1');
    api.set('PATCH /api/v1/plan-types/1', apiError(400, 'invalid_input'));
    await waitFor(() => expect(field('Name')).toHaveValue('Goal saver'));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Some of the details are not valid');
    expect(screen.getByRole('heading', { level: 1, name: 'Edit plan type' })).toBeInTheDocument();
    expect(field('Name')).toHaveValue('Goal saver');
  });

  it('says that existing plans are not changed', async () => {
    renderEdit('/parent/plan-types/1');
    expect(await screen.findByText(/Changes apply only to plans opened from now on/)).toHaveTextContent(
      'Existing plans are not changed.',
    );
  });

  it('says so when the plan type does not exist', async () => {
    const { api } = renderEdit('/parent/plan-types/77');
    api.set('GET /api/v1/plan-types/77', apiError(404, 'not_found'));
    expect(await screen.findByRole('heading', { level: 1, name: "We can't find that" })).toBeInTheDocument();
    expect(screen.queryByLabelText('Name')).not.toBeInTheDocument();
  });
});
