import type { Overview, Plan, PlanSummary } from '@/lib/api';

// Stubs: task B4 fills them. Each renders nothing.

/** The route /parent/requests/:requestId/approve. */
export function ApproveRequest() {
  return null;
}

/** The slot parent-overview-requests: the waiting list; `onChanged` reloads the overview. */
export function OverviewRequests(_props: { overview: Overview; onChanged: () => void }) {
  return null;
}

/** The slot parent-plan-requests: the plan's pending requests. */
export function PlanPending(_props: { plan: Plan; summary: PlanSummary }) {
  return null;
}
