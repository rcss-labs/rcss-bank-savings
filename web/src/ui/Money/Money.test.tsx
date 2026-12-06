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

  it('tints a gain only under tone auto', () => {
    const signedGain = render(<Money agorot={4000} format={format} signed />);
    expect(signedGain.container.querySelector('bdi')?.className).toMatch(/positive/);

    const hebrewSignedGain = () => '‏‎+40.00 ‏₪';
    const hebrewGain = render(<Money agorot={4000} format={hebrewSignedGain} />);
    expect(hebrewGain.container.querySelector('bdi')?.className).toMatch(/positive/);
    const plainGain = render(<Money agorot={4000} format={hebrewSignedGain} tone="plain" />);
    expect(plainGain.container.querySelector('bdi')?.className).not.toMatch(/positive/);

    const unsignedPositive = render(<Money agorot={4000} format={() => '₪40.00'} />);
    expect(unsignedPositive.container.querySelector('bdi')?.className).not.toMatch(/positive/);

    const zeroSigned = render(<Money agorot={0} format={format} signed />);
    expect(zeroSigned.container.querySelector('bdi')?.className).not.toMatch(/positive/);
  });

  describe('figure', () => {
    it('splits an English amount', () => {
      const { container } = render(<Money agorot={123450} format={() => '₪1,234.50'} figure />);
      const bdi = container.querySelector('bdi');
      expect(bdi?.textContent).toBe('₪1,234.50');
      expect(bdi?.querySelector('.unit')?.textContent).toBe('₪');
      const minors = bdi?.querySelectorAll('.minor') ?? [];
      expect(minors).toHaveLength(1);
      expect(minors[0]?.textContent).toBe('.50');
    });

    it('splits a Hebrew amount without changing its characters', () => {
      const he = '‏412.60 ‏₪';
      const { container } = render(<Money agorot={41260} format={() => he} figure />);
      const bdi = container.querySelector('bdi');
      expect(bdi?.textContent).toBe(he);
      expect(bdi?.querySelector('.minor')?.textContent).toBe('.60');
      expect(bdi?.querySelector('.unit')?.textContent).toBe('₪');
    });

    it('renders one text node without figure', () => {
      const { container } = render(<Money agorot={123450} format={() => '₪1,234.50'} />);
      expect(container.querySelector('bdi')?.querySelector('span')).toBeNull();
    });
  });
});
