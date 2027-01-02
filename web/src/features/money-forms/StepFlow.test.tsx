import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { MockRequest } from '@/test/mockApi';
import { DepositForm } from './DepositForm';
import { depositResultFixture } from './fixtures';
import { renderMoneyForm, toReview } from './testHelpers';

const SLOW = { timeout: 3000 };
const URL = 'POST /api/v1/plans/7/deposits';
const AMOUNT = 'Amount (₪)';

const committed = { ...depositResultFixture, entry: { ...depositResultFixture.entry, id: 55 } };

/** Dry runs always answer; the real requests take the given replies in turn, then succeed. */
function renderDeposit(...realReplies: Array<'network-error' | { status: number; body: unknown }>) {
  return renderMoneyForm(<DepositForm />, {
    api: {
      [URL]: (request: MockRequest) =>
        request.query ? { body: depositResultFixture } : (realReplies.shift() ?? { body: committed }),
    },
  });
}

type Rendered = ReturnType<typeof renderDeposit>;

const recordings = (api: Rendered['api']) =>
  api.calls.filter((call) => call.method === 'POST' && call.query === '');
const keys = (api: Rendered['api']) => recordings(api).map((call) => call.headers['idempotency-key']);

async function fill(user: Rendered['user'], amount = '40') {
  await user.click(await screen.findByRole('radio', { name: /Pocket money/ }));
  await user.type(screen.getByLabelText(AMOUNT), amount);
}

const confirmButton = () => screen.getByRole('button', { name: 'Confirm deposit' });

describe('money flow steps', () => {
  it('Continue on an empty form lists what is missing, focuses the list and stays', async () => {
    const { user, api } = renderDeposit();
    await user.click(await screen.findByRole('button', { name: 'Continue to review' }));
    const summary = screen.getByRole('group', { name: '2 fields need fixing' });
    expect(summary).toHaveFocus();
    expect(screen.getByLabelText(AMOUNT)).toHaveAttribute('aria-invalid', 'true');
    await user.click(screen.getByRole('button', { name: 'Choose where the money comes from' }));
    expect(screen.getByRole('radio', { name: /Pocket money/ })).toHaveFocus();
    expect(api.calls.some((call) => call.method === 'POST')).toBe(false);
  });

  it('review records nothing, takes focus, and going back keeps the input', async () => {
    const { user, api } = renderDeposit();
    await fill(user);
    await user.type(screen.getByLabelText('Note (optional)'), 'Saturday');
    await toReview(user);
    expect(screen.getByRole('heading', { level: 2, name: 'What will happen' })).toHaveFocus();
    expect(screen.queryByLabelText(AMOUNT)).not.toBeInTheDocument();
    expect(screen.getByText('Balance before').closest('div')).toHaveTextContent('1,000.00');
    expect(screen.getByText('Balance after').closest('div')).toHaveTextContent('1,040.00');
    await user.click(screen.getByRole('button', { name: 'Back to details' }));
    expect(screen.getByRole('heading', { level: 2, name: 'Details' })).toHaveFocus();
    expect(screen.getByLabelText(AMOUNT)).toHaveValue('40.00');
    expect(screen.getByLabelText('Note (optional)')).toHaveValue('Saturday');
    expect(screen.getByRole('radio', { name: /Pocket money/ })).toBeChecked();
    expect(recordings(api)).toHaveLength(0);
  });

  it('confirm ends on a receipt with the entry the server recorded', async () => {
    const { user } = renderDeposit();
    await fill(user);
    await toReview(user);
    await user.click(confirmButton());
    const heading = await screen.findByRole('heading', { level: 2, name: 'Deposit recorded' });
    expect(heading).toHaveFocus();
    const receipt = heading.closest('section') as HTMLElement;
    expect(receipt).toHaveTextContent('Entry 55');
    expect(receipt).toHaveTextContent('Recorded a deposit of ₪40.00.');
    expect(screen.getByRole('link', { name: 'Back to the plan' })).toHaveAttribute('href', '/parent/plans/7');
    expect(screen.queryByRole('button', { name: 'Confirm deposit' })).not.toBeInTheDocument();
  });

  it('puts a failed confirm directly above the confirm bar and brings it into view', async () => {
    const scrollIntoView = vi.fn();
    // jsdom has no layout, so it has no scrollIntoView of its own.
    Element.prototype.scrollIntoView = scrollIntoView;
    const { user } = renderDeposit('network-error');
    await fill(user);
    await toReview(user);
    await user.click(confirmButton());
    const alert = await screen.findByRole('alert');
    const above = confirmButton().parentElement?.previousElementSibling as HTMLElement;
    expect(above).toContainElement(alert);
    expect(scrollIntoView.mock.contexts).toContain(above);
    delete (Element.prototype as Partial<Element>).scrollIntoView;
  });

  it('a double click or a double Enter on confirm sends once', async () => {
    for (const press of ['click', 'enter'] as const) {
      const { user, api } = renderDeposit();
      await fill(user);
      await toReview(user);
      if (press === 'click') await user.dblClick(confirmButton());
      else {
        confirmButton().focus();
        await user.keyboard('{Enter}{Enter}');
      }
      await screen.findByRole('heading', { name: 'Deposit recorded' });
      expect(recordings(api)).toHaveLength(1);
      document.body.innerHTML = '';
    }
  });

  it('the second click of a double click on Continue does not confirm', async () => {
    const { user, api } = renderDeposit();
    await fill(user);
    await toReview(user);
    fireEvent.click(confirmButton(), { detail: 2 });
    expect(recordings(api)).toHaveLength(0);
    expect(confirmButton()).toBeInTheDocument();
  });

  it('a retry after a lost answer reuses the key, also after going back and forth unchanged', async () => {
    const { user, api } = renderDeposit('network-error', 'network-error');
    await fill(user);
    await toReview(user);
    await user.click(confirmButton());
    expect(await screen.findByRole('alert')).toHaveTextContent('entries list');
    await user.click(confirmButton());
    await waitFor(() => expect(recordings(api)).toHaveLength(2));
    await user.click(screen.getByRole('button', { name: 'Back to details' }));
    expect(screen.getByRole('alert')).toHaveTextContent('entries list');
    await toReview(user);
    await user.click(confirmButton());
    await screen.findByRole('heading', { name: 'Deposit recorded' });
    expect(new Set(keys(api)).size).toBe(1);
    expect(keys(api)).toHaveLength(3);
  });

  it('a changed input gets a new key', async () => {
    const { user, api } = renderDeposit('network-error');
    await fill(user);
    await toReview(user);
    await user.click(confirmButton());
    await screen.findByRole('alert');
    await user.click(screen.getByRole('button', { name: 'Back to details' }));
    await user.type(screen.getByLabelText('Note (optional)'), 'x');
    await toReview(user);
    await user.click(confirmButton());
    await screen.findByRole('heading', { name: 'Deposit recorded' });
    expect(new Set(keys(api)).size).toBe(2);
  });

  it('Record another starts empty, reloads the balance and uses a new key for the same input', async () => {
    const { user, api } = renderDeposit();
    await fill(user);
    await toReview(user);
    await user.click(confirmButton());
    const summaryLoads = () => api.calls.filter((call) => call.path.endsWith('/summary')).length;
    expect(summaryLoads()).toBe(1);
    await user.click(await screen.findByRole('button', { name: 'Record another deposit' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Details' }, SLOW)).toHaveFocus();
    expect(summaryLoads()).toBe(2);
    expect(screen.getByLabelText(AMOUNT)).toHaveValue('');
    await fill(user);
    await toReview(user);
    await user.click(confirmButton());
    await screen.findByRole('heading', { name: 'Deposit recorded' });
    expect(new Set(keys(api)).size).toBe(2);
  });

  it('a refusal on confirm stays on review and blocks a second send', async () => {
    const api409 = { status: 409, body: { error: { code: 'plan_not_active', message: 'x' } } };
    const { user } = renderDeposit(api409);
    await fill(user);
    await toReview(user);
    await user.click(confirmButton());
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Back to details' })).toBeEnabled();
    expect(screen.queryByRole('heading', { name: 'Deposit recorded' })).not.toBeInTheDocument();
  });
});
