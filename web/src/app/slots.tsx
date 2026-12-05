import type { ComponentType } from 'react';
import type { Liability, Overview, Plan, PlanSummary } from '@/lib/api';

/** The props each reserved area passes to the component registered for it. */
export type SlotProps = {
  'kid-home-strip': Record<string, never>;
  'kid-plan-extras': { plan: Plan; summary: PlanSummary };
  'parent-overview-extras': { overview: Overview };
  'parent-liability-extras': { liability: Liability };
  'parent-plan-actions': { plan: Plan; summary: PlanSummary };
  // Plan 4 (deposit requests), registered in app/requests.ts.
  'kid-home-reminder': Record<string, never>;
  'kid-plan-requests': { plan: Plan; summary: PlanSummary };
  'kid-rewards-requests': Record<string, never>;
  'parent-overview-requests': { overview: Overview; onChanged: () => void };
  'parent-plan-requests': { plan: Plan; summary: PlanSummary };
};

export type SlotName = keyof SlotProps;

const registry = new Map<SlotName, ComponentType<never>>();

/**
 * Plan 3 fills a reserved area by registering a component under the area's name. Registration happens
 * at import time, before the first render: plan 3 does it in app/rewards.ts, imported from main.tsx.
 */
export function registerSlot<N extends SlotName>(name: N, component: ComponentType<SlotProps[N]>): void {
  registry.set(name, component as ComponentType<never>);
}

/** Renders the component registered for `name` with `props`; an unregistered slot renders nothing. */
export function Slot<N extends SlotName>({ name, props }: { name: N; props: SlotProps[N] }) {
  const Registered = registry.get(name) as ComponentType<SlotProps[N]> | undefined;
  if (!Registered) return null;
  return <Registered {...props} />;
}

/** For tests: forget every registration. */
export function clearSlots(): void {
  registry.clear();
}
