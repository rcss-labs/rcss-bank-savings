import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { MockApi } from '@/test/mockApi';
import { renderScreen } from '@/test/render';
import { AMIT, NOA, YUVAL } from '../fixtures';
import { ChallengeDialog } from './ChallengeDialog';

type Overrides = Record<string, unknown>;

function setup(overrides: Overrides = {}): { api: MockApi; user: ReturnType<typeof userEvent.setup> } {
  return renderScreen(
    <ChallengeDialog
      open
      challenge={null}
      kids={[NOA, AMIT, YUVAL]}
      plans={[]}
      onClose={vi.fn()}
      onSaved={vi.fn()}
    />,
    {
      path: '/parent/rewards?tab=challenges',
      lang: 'en',
      api: {
        'POST /api/v1/rewards/challenges': { status: 201, body: {} },
        ...overrides,
      },
    },
  );
}

const callsTo = (api: MockApi, method: string, path: string) =>
  api.calls.filter((call) => call.method === method && call.path === path);

async function fillBasics(user: ReturnType<typeof setup>['user'], dialog: HTMLElement, name: string) {
  await user.type(within(dialog).getByRole('textbox', { name: 'Name' }), name);
  fireEvent.change(within(dialog).getByLabelText('Starts on'), { target: { value: '2099-01-01' } });
  fireEvent.change(within(dialog).getByLabelText('Ends on'), { target: { value: '2099-12-31' } });
  await user.type(within(dialog).getByRole('textbox', { name: 'Amount' }), '50');
  await user.type(within(dialog).getByRole('textbox', { name: 'Bonus' }), '10');
}

describe('challenge dialog', () => {
  it('a retry of the same create sends the same idempotency key', async () => {
    let attempts = 0;
    const { api, user } = setup({
      'POST /api/v1/rewards/challenges': () => {
        attempts += 1;
        return attempts === 1 ? 'network-error' : { status: 201, body: {} };
      },
    });
    const dialog = await screen.findByRole('dialog', { name: 'New challenge' });
    await fillBasics(user, dialog, 'Bike');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(callsTo(api, 'POST', '/api/v1/rewards/challenges')).toHaveLength(1));

    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(callsTo(api, 'POST', '/api/v1/rewards/challenges')).toHaveLength(2));
    const [first, second] = callsTo(api, 'POST', '/api/v1/rewards/challenges').map(
      (call) => call.headers['idempotency-key'],
    );
    expect(first).toBeTruthy();
    expect(second).toBe(first);
  });
});
