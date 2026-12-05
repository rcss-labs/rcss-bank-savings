import type { Plan, PlanSummary } from '@/lib/api';

// Stubs: task B2 fills them. Each renders nothing.

/** The route /plans/:planId/ask. */
export function AskForm() {
  return null;
}

/** The slot kid-plan-requests. */
export function PlanRequests(_props: { plan: Plan; summary: PlanSummary }) {
  return null;
}

/** The slot kid-rewards-requests: "My requests", the last section of the Rewards screen. */
export function MyRequests() {
  return null;
}
