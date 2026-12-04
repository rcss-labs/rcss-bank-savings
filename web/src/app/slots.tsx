import type { ComponentType } from 'react';

export type SlotName =
  | 'kid-home-strip'
  | 'kid-plan-extras'
  | 'parent-overview-extras'
  | 'parent-liability-extras'
  | 'parent-plan-actions';

const registry = new Map<SlotName, ComponentType<never>>();

/** Plan 3 fills a reserved area by registering a component under the area's name. */
export function registerSlot<P>(name: SlotName, component: ComponentType<P>): void {
  registry.set(name, component as ComponentType<never>);
}

/** Renders the component registered for `name` with `props`, or nothing. */
export function Slot<P>({ name, props }: { name: SlotName; props: P }) {
  const Registered = registry.get(name) as ComponentType<P> | undefined;
  if (!Registered) return null;
  return <Registered {...(props as P & React.JSX.IntrinsicAttributes)} />;
}

/** For tests: forget every registration. */
export function clearSlots(): void {
  registry.clear();
}
