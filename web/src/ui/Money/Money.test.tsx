import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Money } from './Money';

const format = (agorot: number) => `${(agorot / 100).toFixed(2)} ₪`;

describe('Money', () => {
  it('renders the formatted amount in a bdi', () => {
    const { container } = render(<Money agorot={31260} format={format} />);
    const bdi = container.querySelector('bdi');
    expect(bdi).toHaveTextContent('312.60 ₪');
  });

  it('adds a plus for positive amounts when signed', () => {
    const { container } = render(<Money agorot={4000} format={format} signed />);
    expect(container.querySelector('bdi')).toHaveTextContent('+40.00 ₪');
  });

  it('does not add a plus for zero or when not signed', () => {
    const zero = render(<Money agorot={0} format={format} signed />);
    expect(zero.container.querySelector('bdi')).toHaveTextContent('0.00 ₪');
    const plain = render(<Money agorot={4000} format={format} />);
    expect(plain.container.querySelector('bdi')).toHaveTextContent('40.00 ₪');
    expect(plain.container.querySelector('bdi')?.textContent?.startsWith('+')).toBe(false);
  });

  it('marks negative amounts only under tone auto', () => {
    const auto = render(<Money agorot={-500} format={format} />);
    const plain = render(<Money agorot={-500} format={format} tone="plain" />);
    expect(auto.container.querySelector('bdi')?.className).toMatch(/negative/);
    expect(plain.container.querySelector('bdi')?.className).not.toMatch(/negative/);
  });
});
