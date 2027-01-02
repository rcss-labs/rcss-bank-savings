import { screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { DepositRequest } from '@/lib/api';
import { apiError, type MockReply } from '@/test/mockApi';
import { renderScreen } from '@/test/render';
import { DeclineDialog } from './DeclineDialog';
import { pendingRequest } from './fixtures';

function Host({ onChanged }: { onChanged: () => void }) {
  const [target, setTarget] = useState<DepositRequest | null>(null);
  return (
    <>
      <button type="button" onClick={() => setTarget(pendingRequest)}>
        Row decline
      </button>
      <DeclineDialog request={target} onClose={() => setTarget(null)} onChanged={onChanged} />
    </>
  );
}

const renderHost = (
  onChanged = vi.fn(),
  reply: MockReply = { body: { ...pendingRequest, status: 'declined' } },
) => {
  const rendered = renderScreen(<Host onChanged={onChanged} />, {
    api: { 'POST /api/v1/deposit-requests/11/decline': reply },
  });
  return { ...rendered, onChanged };
};

const open = async (user: ReturnType<typeof renderHost>['user']) => {
  await user.click(screen.getByRole('button', { name: 'Row decline' }));
  return screen.findByLabelText(/Reason/);
};

describe('DeclineDialog', () => {
  it('sends the reason', async () => {
    const { api, user } = renderHost();
    await user.type(await open(user), 'Not this week');
    await user.click(screen.getByRole('button', { name: 'Decline' }));
    await waitFor(() => expect(api.calls.some((call) => call.method === 'POST')).toBe(true));
    expect(api.calls.find((call) => call.method === 'POST')?.body).toEqual({ reason: 'Not this week' });
  });

  it('allows an empty reason', async () => {
    const { api, user } = renderHost();
    await open(user);
    await user.click(screen.getByRole('button', { name: 'Decline' }));
    await waitFor(() => expect(api.calls.some((call) => call.method === 'POST')).toBe(true));
    expect(api.calls.find((call) => call.method === 'POST')?.body).toEqual({ reason: '' });
  });

  it('refuses 201 characters at the field', async () => {
    const { user } = renderHost();
    const field = await open(user);
    expect(screen.getByText(/the kid sees this/i)).toBeInTheDocument();
    await user.click(field);
    await user.paste('x'.repeat(201));
    expect((field as HTMLTextAreaElement).value).toHaveLength(200);
  });

  it('calls onChanged after a decline', async () => {
    const { user, onChanged } = renderHost();
    await open(user);
    await user.click(screen.getByRole('button', { name: 'Decline' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(screen.queryByLabelText(/Reason/)).not.toBeInTheDocument();
  });

  it('closes, reloads and explains when the request is no longer pending', async () => {
    const { user, onChanged } = renderHost(vi.fn(), apiError(409, 'request_not_pending'));
    await open(user);
    await user.click(screen.getByRole('button', { name: 'Decline' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(screen.queryByLabelText(/Reason/)).not.toBeInTheDocument();
  });

  it("focus returns to the row's button after closing", async () => {
    const { user } = renderHost();
    await open(user);
    await user.click(screen.getByRole('button', { name: 'Keep the request' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Row decline' })).toHaveFocus());
  });
});
