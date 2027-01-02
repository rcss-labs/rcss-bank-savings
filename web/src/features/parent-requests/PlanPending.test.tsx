import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { planFixture, summaryFixture } from '@/features/money-forms/fixtures';
import type { Plan, PlanSummary } from '@/lib/api';
import { renderScreen } from '@/test/render';
import { pendingRequest, todayRequest } from './fixtures';
import { PlanPending } from './index';

const renderPending = (
  requests: unknown[],
  plan: Plan = planFixture,
  summary: PlanSummary = summaryFixture,
) =>
  renderScreen(<PlanPending plan={plan} summary={summary} />, {
    api: { 'GET /api/v1/deposit-requests': { body: requests } },
  });

describe('PlanPending', () => {
  it("lists only this plan's pending requests with both actions", async () => {
    const { api } = renderPending([pendingRequest, todayRequest]);
    const list = await screen.findByRole('list', {
      name: "This plan's deposit requests waiting for approval",
    });
    expect(api.calls[0]?.query).toBe('status=pending&plan_id=7');
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(within(list).queryByText('Noa')).not.toBeInTheDocument();
    expect(within(list).queryByRole('link', { name: 'Bike' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2 })).toBeInTheDocument();
    expect(within(list).getAllByRole('link', { name: /Approve/ })[0]).toHaveAttribute(
      'href',
      '/parent/requests/11/approve?back=%2Fparent%2Fplans%2F7',
    );
    expect(within(list).getAllByRole('button', { name: /Decline/ })).toHaveLength(2);
  });

  it('is absent with none', async () => {
    const { api } = renderPending([]);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(api.calls).toHaveLength(1);
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });
});
