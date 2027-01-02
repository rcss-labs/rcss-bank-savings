import { screen, waitFor, within } from '@testing-library/react';
import type userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Award, Plan } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import { apiError, type MockApi, type MockRequest } from '@/test/mockApi';
import { renderScreen, TEST_PARENT } from '@/test/render';
import { AMIT, award, NOA, plan, rewardSettings, YUVAL } from '../fixtures';
import ParentRewards from '../index';
import { awardsMessages } from './messages';

const waitingAwards: Award[] = [
  award({
    id: 10,
    kid_id: NOA.id,
    title: 'Helped Grandpa',
    source_kind: 'achievement',
    bonus_agorot: 2000,
    waiting_reason: 'monthly_limit',
    target_plan_id: 5,
  }),
  award({
    id: 11,
    kid_id: AMIT.id,
    title: 'Big saver',
    source_kind: 'streak',
    bonus_agorot: 4000,
    waiting_reason: 'no_plan',
  }),
];

const historyAwards: Award[] = [
  award({
    id: 12,
    kid_id: NOA.id,
    title: 'Save 50 in November',
    source_kind: 'challenge',
    status: 'paid',
    waiting_reason: null,
    bonus_agorot: 1500,
    ledger_entry_id: 9,
  }),
  award({ id: 13, kid_id: AMIT.id, title: 'Steady saver', status: 'declined', waiting_reason: null }),
  award({
    id: 14,
    kid_id: NOA.id,
    title: 'First interest',
    source_kind: 'achievement',
    status: 'no_bonus',
    waiting_reason: null,
    bonus_agorot: 0,
  }),
  award({
    id: 15,
    kid_id: NOA.id,
    title: 'Birthday bonus',
    source_kind: 'manual',
    status: 'paid',
    waiting_reason: null,
    bonus_agorot: 3000,
    bonus_reversed: true,
  }),
  award({
    id: 16,
    kid_id: YUVAL.id,
    title: 'Old streak',
    status: 'paid',
    waiting_reason: null,
    bonus_agorot: 1000,
    ledger_entry_id: 10,
  }),
  award({
    id: 17,
    kid_id: NOA.id,
    title: 'Paying soon',
    status: 'due',
    waiting_reason: null,
    bonus_agorot: 800,
  }),
];

const bike: Plan = plan({ id: 5, kid_id: NOA.id, name: 'Bike' });
const savings: Plan = plan({ id: 6, kid_id: AMIT.id, name: 'Savings' });
const closedSavings: Plan = plan({ id: 7, kid_id: AMIT.id, name: 'Old savings', status: 'closed' });
const trip: Plan = plan({ id: 8, kid_id: NOA.id, name: 'Trip' });
const closedBike: Plan = plan({ id: 5, kid_id: NOA.id, name: 'Bike', status: 'closed' });

type Overrides = Record<string, unknown>;

function setup(overrides: Overrides = {}): { api: MockApi; user: ReturnType<typeof userEvent.setup> } {
  return renderScreen(<ParentRewards />, {
    path: '/parent/rewards?tab=awards',
    lang: 'en',
    api: {
      'GET /api/v1/rewards/awards': (request) => ({
        body: request.query.includes('status=waiting') ? waitingAwards : [...waitingAwards, ...historyAwards],
      }),
      'GET /api/v1/users': { body: [TEST_PARENT, NOA, AMIT, YUVAL] },
      'GET /api/v1/rewards/settings': {
        body: rewardSettings([
          { kid_id: NOA.id, monthly_bonus_limit_agorot: 5000 },
          { kid_id: AMIT.id, monthly_bonus_limit_agorot: 5000 },
          { kid_id: YUVAL.id, monthly_bonus_limit_agorot: 5000 },
        ]),
      },
      'GET /api/v1/plans?kid_id=2': { body: [bike, trip] },
      'GET /api/v1/plans?kid_id=3': { body: [savings, closedSavings] },
      'POST /api/v1/rewards/awards/10/approve': { body: award({ id: 10, kid_id: NOA.id, status: 'paid' }) },
      'POST /api/v1/rewards/awards/11/approve': { body: award({ id: 11, kid_id: AMIT.id, status: 'paid' }) },
      'POST /api/v1/rewards/awards/10/decline': {
        body: award({ id: 10, kid_id: NOA.id, status: 'declined' }),
      },
      ...overrides,
    },
  });
}

const waitingTable = async () => screen.findByRole('table', { name: 'Waiting for you' });
const historyTable = async () => screen.findByRole('table', { name: 'History' });
const userClickApprove = async (
  table: HTMLElement,
  name: RegExp,
  user: ReturnType<typeof userEvent.setup>,
) => {
  await user.click(within(within(table).getByRole('row', { name })).getByRole('button', { name: 'Approve' }));
};
const postsTo = (api: MockApi, path: string) =>
  api.calls.filter((call) => call.method === 'POST' && call.path === path);

describe('parent rewards awards tab', () => {
  it('parity: every message has a Hebrew and an English value, and only the right script', () => {
    const hebrew = /[֐-׿]/;
    const textOf = (message: { other: string } | string) =>
      typeof message === 'string' ? message : message.other;
    expect(Object.keys(awardsMessages.he).sort()).toEqual(Object.keys(awardsMessages.en).sort());
    for (const [key, message] of Object.entries(awardsMessages.he)) {
      expect(hebrew.test(textOf(message)), `he.${key}`).toBe(true);
    }
    for (const [key, message] of Object.entries(awardsMessages.en)) {
      expect(hebrew.test(textOf(message)), `en.${key}`).toBe(false);
    }
  });

  it('lists waiting awards with kid, reason and amount', async () => {
    setup();
    const table = await waitingTable();
    const grandpaRow = within(table).getByRole('row', { name: /Helped Grandpa/ });
    expect(within(grandpaRow).getByText('Noa')).toBeInTheDocument();
    expect(within(grandpaRow).getByText(formatMoney(2000, 'en'))).toBeInTheDocument();
    expect(
      within(grandpaRow).getByText(`Over this month's limit of ${formatMoney(5000, 'en')}`),
    ).toBeInTheDocument();
    const streakRow = within(table).getByRole('row', { name: /Big saver/ });
    expect(within(streakRow).getByText('No plan to pay it into')).toBeInTheDocument();
  });

  it('approving with a known plan sends no plan_id', async () => {
    const { api, user } = setup();
    const table = await waitingTable();
    await user.click(
      within(within(table).getByRole('row', { name: /Helped Grandpa/ })).getByRole('button', {
        name: 'Approve',
      }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Approve the bonus' });
    expect(within(dialog).getByText('Bike')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Approve and pay' }));
    await waitFor(() => expect(postsTo(api, '/api/v1/rewards/awards/10/approve')).toHaveLength(1));
    expect(postsTo(api, '/api/v1/rewards/awards/10/approve')[0]?.body).toEqual({});
  });

  it('approving with no plan requires choosing one and sends it', async () => {
    const { api, user } = setup();
    const table = await waitingTable();
    await user.click(
      within(within(table).getByRole('row', { name: /Big saver/ })).getByRole('button', { name: 'Approve' }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Approve the bonus' });
    const planSelect = await within(dialog).findByRole('combobox', { name: /Plan the bonus goes into/ });
    expect(within(dialog).getByText(/This bonus has no plan yet/)).toBeInTheDocument();
    expect(within(dialog).queryByText('Choose a plan before you approve.')).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Approve and pay' }));
    expect(within(dialog).getByText('Choose a plan before you approve.')).toBeInTheDocument();
    expect(postsTo(api, '/api/v1/rewards/awards/11/approve')).toHaveLength(0);

    expect(within(planSelect).queryByRole('option', { name: 'Old savings' })).not.toBeInTheDocument();
    await user.selectOptions(planSelect, '6');
    await user.click(within(dialog).getByRole('button', { name: 'Approve and pay' }));
    await waitFor(() => expect(postsTo(api, '/api/v1/rewards/awards/11/approve')).toHaveLength(1));
    expect(postsTo(api, '/api/v1/rewards/awards/11/approve')[0]?.body).toEqual({ plan_id: 6 });
  });

  it('the payment notice comes after the plan choice, directly above the buttons', async () => {
    const { user } = setup();
    await userClickApprove(await waitingTable(), /Big saver/, user);
    const dialog = await screen.findByRole('dialog', { name: 'Approve the bonus' });
    const planSelect = await within(dialog).findByRole('combobox', { name: /Plan the bonus goes into/ });
    const notice = within(dialog).getByRole('status');
    expect(notice).toHaveTextContent('Approving pays the bonus now.');
    expect(planSelect.compareDocumentPosition(notice)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('declining asks first and says the award stays earned', async () => {
    const { api, user } = setup();
    const table = await waitingTable();
    await user.click(
      within(within(table).getByRole('row', { name: /Helped Grandpa/ })).getByRole('button', {
        name: 'Decline',
      }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Decline this bonus?' });
    expect(within(dialog).getByText(/stays earned/)).toBeInTheDocument();
    expect(postsTo(api, '/api/v1/rewards/awards/10/decline')).toHaveLength(0);

    await user.click(within(dialog).getByRole('button', { name: 'Decline the bonus' }));
    await waitFor(() => expect(postsTo(api, '/api/v1/rewards/awards/10/decline')).toHaveLength(1));
  });

  it('award_not_waiting reloads the list and explains', async () => {
    const { api, user } = setup({
      'POST /api/v1/rewards/awards/10/approve': apiError(409, 'award_not_waiting'),
    });
    const table = await waitingTable();
    await user.click(
      within(within(table).getByRole('row', { name: /Helped Grandpa/ })).getByRole('button', {
        name: 'Approve',
      }),
    );
    const listCallsBefore = api.calls.filter(
      (call) => call.method === 'GET' && call.path === '/api/v1/rewards/awards',
    ).length;
    await user.click(await screen.findByRole('button', { name: 'Approve and pay' }));

    expect(
      await screen.findByText('Another parent already decided this bonus. The list was reloaded.'),
    ).toBeInTheDocument();
    const listCallsAfter = api.calls.filter(
      (call) => call.method === 'GET' && call.path === '/api/v1/rewards/awards',
    ).length;
    expect(listCallsAfter).toBeGreaterThan(listCallsBefore);
  });

  it('a due award is paid by the server, so it is not waiting and the tab count leaves it out', async () => {
    setup();
    const table = await waitingTable();
    expect(within(table).queryByRole('row', { name: /Paying soon/ })).not.toBeInTheDocument();
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    expect(screen.getByRole('link', { name: /Waiting bonuses 2 waiting/ })).toBeInTheDocument();
  });

  it('a target plan that is no longer active asks for a plan before approval', async () => {
    const { api, user } = setup({ 'GET /api/v1/plans?kid_id=2': { body: [closedBike, trip] } });
    const table = await waitingTable();
    await user.click(
      within(within(table).getByRole('row', { name: /Helped Grandpa/ })).getByRole('button', {
        name: 'Approve',
      }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Approve the bonus' });
    const planSelect = await within(dialog).findByRole('combobox', { name: /Plan the bonus goes into/ });
    expect(within(dialog).queryByText('Bike')).not.toBeInTheDocument();
    await user.selectOptions(planSelect, '8');
    await user.click(within(dialog).getByRole('button', { name: 'Approve and pay' }));
    await waitFor(() => expect(postsTo(api, '/api/v1/rewards/awards/10/approve')).toHaveLength(1));
    expect(postsTo(api, '/api/v1/rewards/awards/10/approve')[0]?.body).toEqual({ plan_id: 8 });
  });

  it('plan_not_active from the server asks for a plan and approves with the one chosen', async () => {
    const { api, user } = setup({
      'POST /api/v1/rewards/awards/10/approve': (request: MockRequest) =>
        request.body && typeof request.body === 'object' && 'plan_id' in request.body
          ? { body: award({ id: 10, kid_id: NOA.id, status: 'paid' }) }
          : apiError(409, 'plan_not_active'),
    });
    const table = await waitingTable();
    await user.click(
      within(within(table).getByRole('row', { name: /Helped Grandpa/ })).getByRole('button', {
        name: 'Approve',
      }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Approve the bonus' });
    await user.click(within(dialog).getByRole('button', { name: 'Approve and pay' }));
    expect(await within(dialog).findByText('This plan is no longer active.')).toBeInTheDocument();
    const planSelect = within(dialog).getByRole('combobox', { name: /Plan the bonus goes into/ });
    await user.selectOptions(planSelect, '8');
    await user.click(within(dialog).getByRole('button', { name: 'Approve and pay' }));
    await waitFor(() => expect(postsTo(api, '/api/v1/rewards/awards/10/approve')).toHaveLength(2));
    expect(postsTo(api, '/api/v1/rewards/awards/10/approve')[1]?.body).toEqual({ plan_id: 8 });
  });

  it('when the plans cannot load, the Goes into row shows the plan number', async () => {
    const { user } = setup({ 'GET /api/v1/plans?kid_id=2': 'network-error' });
    const table = await waitingTable();
    await userClickApprove(table, /Helped Grandpa/, user);
    const dialog = await screen.findByRole('dialog', { name: 'Approve the bonus' });
    expect(within(dialog).getByText('Goes into')).toBeInTheDocument();
    expect(within(dialog).getByText('Plan #5')).toBeInTheDocument();
  });

  it('history shows every status in words, including a reversed bonus', async () => {
    setup();
    const history = await historyTable();
    for (const status of ['Paid', 'Waiting', 'Declined', 'No bonus', 'Bonus reversed', 'Being paid']) {
      expect(within(history).getAllByText(status).length, status).toBeGreaterThan(0);
    }
    expect(within(history).getByText('Inactive')).toBeInTheDocument();
  });

  it('the history filters by kid', async () => {
    const { user } = setup();
    const history = await historyTable();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Kid' }), String(AMIT.id));
    expect(within(history).getByRole('row', { name: /Steady saver/ })).toBeInTheDocument();
    expect(within(history).queryByRole('row', { name: /Save 50 in November/ })).not.toBeInTheDocument();
  });
});
