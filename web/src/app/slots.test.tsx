import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { clearSlots, registerSlot, Slot } from './slots';

afterEach(clearSlots);

describe('slots', () => {
  it('an empty slot renders nothing', () => {
    const { container } = render(<Slot name="kid-home-strip" props={{ kidId: 1 }} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("a registered component receives the slot's props", () => {
    registerSlot('kid-home-strip', ({ kidId }: { kidId: number }) => <p>Strip for kid {kidId}</p>);
    render(<Slot name="kid-home-strip" props={{ kidId: 42 }} />);
    expect(screen.getByText('Strip for kid 42')).toBeInTheDocument();
  });

  it('only the named slot is filled', () => {
    registerSlot('kid-plan-extras', () => <p>Extras</p>);
    const { container } = render(<Slot name="parent-plan-actions" props={{}} />);
    expect(container).toBeEmptyDOMElement();
  });
});
