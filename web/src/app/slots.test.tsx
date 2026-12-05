import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Plan, PlanSummary } from '@/lib/api';
import { clearSlots, registerSlot, Slot } from './slots';

afterEach(clearSlots);

describe('slots', () => {
  it('an empty slot renders nothing', () => {
    const { container } = render(<Slot name="kid-home-strip" props={{}} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("a registered component receives the slot's props", () => {
    registerSlot('kid-plan-extras', ({ plan }: { plan: Plan; summary: PlanSummary }) => (
      <p>Extras for {plan.name}</p>
    ));
    render(
      <Slot name="kid-plan-extras" props={{ plan: { name: 'Trip' } as Plan, summary: {} as PlanSummary }} />,
    );
    expect(screen.getByText('Extras for Trip')).toBeInTheDocument();
  });

  it('only the named slot is filled', () => {
    registerSlot('kid-plan-extras', () => <p>Extras</p>);
    const { container } = render(<Slot name="parent-overview-extras" props={{ overview: { kids: [] } }} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('rejects wrong props at compile time', () => {
    // `tsc --noEmit` (npm run typecheck) fails if a slot accepts the wrong props; the function never runs.
    const typeChecks = () => {
      // @ts-expect-error the plan slot needs a plan and a summary
      <Slot name="kid-plan-extras" props={{}} />;
      // @ts-expect-error a component for another slot's props cannot be registered
      registerSlot('parent-overview-extras', ({ plan }: { plan: Plan }) => <p>{plan.name}</p>);
      // @ts-expect-error unknown slot names are rejected
      registerSlot('nowhere', () => null);
    };
    expect(typeChecks).toBeTypeOf('function');
  });
});
