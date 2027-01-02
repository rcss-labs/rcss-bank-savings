import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Entry, TakeOutResult } from '@/lib/api';
import { apiError, type MockRequest } from '@/test/mockApi';
import { renderApp } from '@/test/render';
import {
  depositResultFixture,
  maturedPlanFixture,
  planFixture,
  summaryFixture,
  usersFixture,
} from './fixtures';
import { RolloverForm } from './RolloverForm';
import { renderMoneyForm, toReview } from './testHelpers';

const SLOW = { timeout: 3000 };
const AMOUNT_LABEL = 'Amount to move (₪)';
const TARGET_LABEL = 'Into plan';

const entry: Entry = { ...depositResultFixture.entry };
const chargeResult: TakeOutResult = {
  entries: [{ ...entry, kind: 'payout', amount_agorot: -39156, tax_waived: false }],
  profit_part_agorot: 3376,
  penalty_agorot: 0,
  tax_agorot: 844,
  cash_agorot: 39156,
  balance_after_agorot: 60000,
  plan_status_after: 'matured',
  rollover_deposit: null,
};
const waiveResult: TakeOutResult = {
  ...chargeResult,
  entries: [{ ...entry, kind: 'payout', amount_agorot: -40000, tax_waived: true }],
  tax_agorot: 0,
  cash_agorot: 40000,
};
const byChoice = (request: MockRequest) => {
  const body = request.body as { charge_tax: boolean };
  return { body: body.charge_tax ? chargeResult : waiveResult };
};

const targetPlan = (id: number, name: string, extra: object = {}) => ({
  ...planFixture,
  id,
  name,
  status: 'active',
  accepts_rollover: true,
  ...extra,
});
const plansOfTheKid = [
  maturedPlanFixture,
  targetPlan(8, 'Summer'),
  targetPlan(9, 'Locked savings', { accepts_rollover: false }),
  targetPlan(10, 'Old plan', { status: 'closed' }),
  targetPlan(11, 'Trip'),
];

const renderForm = (options: Parameters<typeof renderMoneyForm>[1] = {}) =>
  renderMoneyForm(<RolloverForm />, {
    ...options,
    plan: { status: 'matured', ...options.plan },
    api: {
      'GET /api/v1/plans': { body: plansOfTheKid },
      'POST /api/v1/plans/7/rollovers': byChoice,
      ...options.api,
    },
  });

async function fillTargetAndAmount(user: ReturnType<typeof renderForm>['user'], amount = '400') {
  await user.selectOptions(await screen.findByLabelText(TARGET_LABEL), 'Summer');
  const field = screen.getByLabelText(AMOUNT_LABEL);
  await user.clear(field);
  await user.type(field, amount);
}

describe('RolloverForm', () => {
  it.each([
    ['en', 'desktop'],
    ['en', 'phone'],
    ['he', 'desktop'],
    ['he', 'phone'],
  ] as const)('offers the same controls in %s at %s width', async (lang, viewport) => {
    renderForm({ lang, viewport });
    await screen.findByRole('combobox');
    expect(screen.getAllByRole('textbox')).toHaveLength(2); // amount and note
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    expect(
      screen.getByRole('button', { name: lang === 'en' ? 'Continue to review' : 'המשך לבדיקה' }),
    ).toBeEnabled();
    expect(
      screen.queryByRole('button', { name: lang === 'en' ? 'Confirm rollover' : 'אישור העברה' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: lang === 'en' ? 'Cancel' : 'ביטול' })).toHaveAttribute(
      'href',
      '/parent/plans/7',
    );
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: lang === 'en' ? 'Roll a plan over' : 'העברה לתוכנית חדשה',
      }),
    ).toBeInTheDocument();
  });

  it('lists only the same kid’s active plans that accept rollovers', async () => {
    renderForm();
    const select = await screen.findByLabelText(TARGET_LABEL);
    const names = within(select)
      .getAllByRole('option')
      .map((option) => option.textContent);
    expect(names).toEqual(['Choose a plan', 'Summer', 'Trip']);
  });

  it('with no target shows the notice and a link to open a plan', async () => {
    renderForm({
      api: {
        'GET /api/v1/plans': {
          body: [maturedPlanFixture, targetPlan(9, 'Locked', { accepts_rollover: false })],
        },
      },
    });
    expect(await screen.findByText('There is no plan to move the money into')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open a plan' })).toHaveAttribute(
      'href',
      '/parent/open-plan?kid=2',
    );
    expect(screen.queryByLabelText(AMOUNT_LABEL)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Confirm rollover' })).not.toBeInTheDocument();
  });

  it('starts from the whole balance', async () => {
    renderForm();
    expect(await screen.findByLabelText(AMOUNT_LABEL)).toHaveValue('1000.00');
  });

  it('shows both tax outcomes before a choice is made', async () => {
    const { user, api } = renderForm();
    await fillTargetAndAmount(user);
    const charge = await screen.findByRole('radio', { name: 'Charge tax' });
    const waive = screen.getByRole('radio', { name: 'Waive the tax' });
    await waitFor(() => expect(charge).toHaveAccessibleDescription(/391\.56/), SLOW);
    expect(charge).toHaveAccessibleDescription(/8\.44/);
    expect(charge).toHaveAccessibleDescription(/600\.00/);
    await waitFor(() => expect(waive).toHaveAccessibleDescription(/400\.00/), SLOW);
    expect(waive).toHaveAccessibleDescription(/forgiven for good/);
    expect(waive).toHaveAccessibleDescription(/8\.44/);
    expect(charge).not.toBeChecked();
    expect(waive).not.toBeChecked();
    const dry = api.calls.filter((call) => call.method === 'POST');
    const taxChoices = dry.map((call) => (call.body as { charge_tax: boolean }).charge_tax);
    expect(taxChoices).toContain(true);
    expect(taxChoices).toContain(false);
    expect(dry.every((call) => call.query === 'dry_run=true' && !call.headers['idempotency-key'])).toBe(true);
    expect(dry[0]?.body).toMatchObject({ target_plan_id: 8, amount_agorot: 40000, note: '' });
    await user.click(screen.getByRole('button', { name: 'Continue to review' }));
    expect(screen.queryByRole('button', { name: 'Confirm rollover' })).not.toBeInTheDocument();
  });

  it('marks the chosen outcome and shows its figures in the preview', async () => {
    const { user } = renderForm();
    await fillTargetAndAmount(user);
    await user.click(await screen.findByRole('radio', { name: 'Charge tax' }));
    await toReview(user);
    const heading = await screen.findByRole('heading', { name: 'Outcome for the selection: charge tax' });
    const panel = heading.closest('section') as HTMLElement;
    await within(panel).findByText('The new plan receives', undefined, SLOW);
    expect(within(panel).getByText('The new plan receives').closest('div')).toHaveTextContent('391.56');
    expect(within(panel).getByText('Stays in this plan').closest('div')).toHaveTextContent('600.00');
    await user.click(screen.getByRole('button', { name: 'Back to details' }));
    expect(screen.getByRole('radio', { name: 'Charge tax' })).toBeChecked();
  });

  it('confirm needs a tax choice', async () => {
    const { user } = renderForm();
    await fillTargetAndAmount(user);
    await screen.findByRole('radio', { name: 'Charge tax' });
    await new Promise((resolve) => setTimeout(resolve, 450));
    await user.click(screen.getByRole('button', { name: 'Continue to review' }));
    expect(screen.getByRole('group', { name: 'One field needs fixing' })).toHaveTextContent(
      'Choose what to do about the tax',
    );
    await user.click(screen.getByRole('radio', { name: 'Waive the tax' }));
    await toReview(user);
    expect(screen.getByRole('button', { name: 'Confirm rollover' })).toBeEnabled();
  });

  it.each([
    ['Charge tax', true],
    ['Waive the tax', false],
  ] as const)('sends charge_tax as chosen (%s)', async (label, chargeTax) => {
    const { user, api } = renderForm();
    await fillTargetAndAmount(user);
    await user.type(screen.getByLabelText('Note (optional)'), 'To summer');
    await user.click(await screen.findByRole('radio', { name: label }));
    await toReview(user);
    const confirm = screen.getByRole('button', { name: 'Confirm rollover' });
    await waitFor(() => expect(confirm).toBeEnabled(), SLOW);
    await user.click(confirm);
    await waitFor(() =>
      expect(api.calls.some((call) => call.method === 'POST' && call.query === '')).toBe(true),
    );
    const real = api.calls.find((call) => call.method === 'POST' && call.query === '');
    expect(real?.body).toEqual({
      target_plan_id: 8,
      amount_agorot: 40000,
      charge_tax: chargeTax,
      note: 'To summer',
    });
    expect(real?.headers['idempotency-key']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('never shows a waived-tax amount of 0.00 next to a live Confirm while the charge dry run is pending', async () => {
    const { user } = renderForm({
      api: {
        'POST /api/v1/plans/7/rollovers': (request: MockRequest) => {
          const body = request.body as { charge_tax: boolean };
          return body.charge_tax ? { body: chargeResult, delayMs: 1200 } : { body: waiveResult };
        },
      },
    });
    await fillTargetAndAmount(user);
    await user.click(await screen.findByRole('radio', { name: 'Waive the tax' }));
    await toReview(user);
    const confirm = screen.getByRole('button', { name: 'Confirm rollover' });
    await waitFor(() => expect(confirm).toBeEnabled(), SLOW);
    const row = screen.getByText('Tax waived for good').closest('div') as HTMLElement;
    expect(row).toHaveTextContent('Calculating…');
    expect(row).not.toHaveTextContent('0.00');
    await waitFor(() => expect(row).toHaveTextContent('8.44'), SLOW);
  });

  it('leaves the waived-tax row off the receipt when the charge dry run failed', async () => {
    const { user } = renderForm({
      api: {
        'POST /api/v1/plans/7/rollovers': (request: MockRequest) =>
          (request.body as { charge_tax: boolean }).charge_tax
            ? apiError(500, 'internal')
            : { body: waiveResult },
      },
    });
    await fillTargetAndAmount(user);
    await user.click(await screen.findByRole('radio', { name: 'Waive the tax' }));
    await toReview(user);
    await user.click(screen.getByRole('button', { name: 'Confirm rollover' }));
    await screen.findByRole('heading', { level: 2, name: 'Money moved' }, SLOW);
    await waitFor(() => expect(screen.queryByText('Calculating…')).not.toBeInTheDocument(), SLOW);
    expect(screen.queryByText('Tax waived for good')).not.toBeInTheDocument();
  });

  it('switching from charge to waive never shows the charge figures on the waive card', async () => {
    const { user } = renderForm();
    await fillTargetAndAmount(user);
    await user.click(await screen.findByRole('radio', { name: 'Charge tax' }));
    const waive = screen.getByRole('radio', { name: 'Waive the tax' });
    await waitFor(() => expect(waive).toHaveAccessibleDescription(/400\.00/), SLOW);
    const seen: string[] = [];
    const record = () =>
      seen.push(
        waive.getAttribute('aria-describedby')
          ? (document.getElementById(waive.getAttribute('aria-describedby') ?? '')?.textContent ?? '')
          : '',
      );
    const observer = new MutationObserver(record);
    observer.observe(document.body, { subtree: true, childList: true, characterData: true });
    await user.click(waive);
    await waitFor(() => expect(waive).toHaveAccessibleDescription(/400\.00/), SLOW);
    await new Promise((resolve) => setTimeout(resolve, 600));
    observer.disconnect();
    expect(seen.some((text) => text.includes('391.56'))).toBe(false);
  });

  it('a tax-free plan hides the choice and shows one outcome', async () => {
    const { user, api } = renderForm({ plan: { tax_rate_bp: 0 } });
    await fillTargetAndAmount(user);
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    await toReview(user);
    const confirm = screen.getByRole('button', { name: 'Confirm rollover' });
    await waitFor(() => expect(confirm).toBeEnabled(), SLOW);
    expect(screen.getByText('The new plan receives')).toBeInTheDocument();
    const taxChoices = api.calls
      .filter((call) => call.method === 'POST')
      .map((call) => (call.body as { charge_tax: boolean }).charge_tax);
    expect(new Set(taxChoices)).toEqual(new Set([true]));
    expect(screen.queryByText('Tax')).not.toBeInTheDocument();
  });

  it('shows the target’s cap_exceeded in words', async () => {
    const { user } = renderForm({ api: { 'POST /api/v1/plans/7/rollovers': apiError(409, 'cap_exceeded') } });
    await fillTargetAndAmount(user);
    const alert = await screen.findByRole('alert', undefined, SLOW);
    expect(alert).toHaveTextContent('The plan \u2068Summer\u2069 cannot take this amount');
    await user.click(screen.getByRole('button', { name: 'Continue to review' }));
    expect(screen.queryByRole('button', { name: 'Confirm rollover' })).not.toBeInTheDocument();
  });

  it('shows source_not_accepted in words once a tax choice is made', async () => {
    const { user } = renderForm({
      api: { 'POST /api/v1/plans/7/rollovers': apiError(409, 'source_not_accepted') },
    });
    await fillTargetAndAmount(user);
    await user.click(await screen.findByRole('radio', { name: 'Charge tax' }));
    const alert = await screen.findByRole('alert', undefined, SLOW);
    expect(alert).toHaveTextContent(
      'The plan \u2068Summer\u2069 does not accept money moved from another plan.',
    );
  });

  it('nothing_to_roll_over suggests a payout', async () => {
    const { user } = renderForm({
      api: { 'POST /api/v1/plans/7/rollovers': apiError(409, 'nothing_to_roll_over') },
    });
    await fillTargetAndAmount(user);
    expect(await screen.findByRole('alert', undefined, SLOW)).toHaveTextContent(
      'There is nothing to move out of this plan.',
    );
    expect(screen.getByRole('link', { name: 'Pay out the plan instead' })).toHaveAttribute(
      'href',
      '/parent/plans/7/pay-out',
    );
  });

  it('plan_not_active is explained for a plan that has not matured', async () => {
    const { user } = renderForm({
      plan: { status: 'active' },
      api: { 'POST /api/v1/plans/7/rollovers': apiError(409, 'plan_not_active') },
    });
    await fillTargetAndAmount(user);
    expect(await screen.findByRole('alert', undefined, SLOW)).toHaveTextContent('has not matured');
  });

  it('shows a receipt naming the target', async () => {
    const { user } = renderApp({
      path: '/parent/plans/7/roll-over',
      me: {
        id: 1,
        role: 'parent',
        username: 'dana',
        display_name: 'Dana',
        language: 'en',
        password_change_required: false,
      },
      lang: 'en',
      api: {
        'GET /api/v1/plans/7': { body: maturedPlanFixture },
        'GET /api/v1/plans/7/summary': { body: summaryFixture },
        'GET /api/v1/users': { body: usersFixture },
        'GET /api/v1/plans': { body: plansOfTheKid },
        'GET /api/v1/plans/7/entries': { body: [] },
        'GET /api/v1/plans/7/series': { body: { history: [], projection: [] } },
        'POST /api/v1/plans/7/rollovers': byChoice,
      },
    });
    await fillTargetAndAmount(user);
    await user.click(await screen.findByRole('radio', { name: 'Charge tax' }));
    await toReview(user);
    const confirm = screen.getByRole('button', { name: 'Confirm rollover' });
    await waitFor(() => expect(confirm).toBeEnabled(), SLOW);
    await user.click(confirm);
    expect(
      await screen.findByText(/Moved .*391\.56.* into \u2068Summer\u2069/, undefined, SLOW),
    ).toBeInTheDocument();
  });
});
