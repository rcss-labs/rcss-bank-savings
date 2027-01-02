import { describe, expect, it } from 'vitest';
import { normalize } from '@/test/normalize';
import { amountText, formatMoney, formatSignedMoney, parseMoney } from './money';

describe('formatMoney', () => {
  it('formats Hebrew with the shekel sign and two decimals', () => {
    const text = normalize(formatMoney(41260, 'he'));
    expect(text).toContain('412.60');
    expect(text).toContain('₪');
  });

  it('formats English as ₪412.60', () => {
    expect(normalize(formatMoney(41260, 'en'))).toBe('₪412.60');
  });

  it('formats zero with two decimals', () => {
    expect(normalize(formatMoney(0, 'en'))).toBe('₪0.00');
    expect(normalize(formatMoney(0, 'he'))).toContain('0.00');
  });

  it('keeps the minus sign', () => {
    expect(normalize(formatMoney(-5000, 'en'))).toMatch(/^-₪50\.00$/);
    expect(normalize(formatMoney(-5000, 'he'))).toContain('50.00');
    expect(normalize(formatMoney(-5000, 'he'))).toContain('-');
  });

  it('groups thousands', () => {
    expect(normalize(formatMoney(1000000000, 'en'))).toBe('₪10,000,000.00');
    expect(normalize(formatMoney(1000000000, 'he'))).toContain('10,000,000.00');
  });
});

describe('order of the shekel sign', () => {
  // A left-to-right isolate with no inner marks: "250.00 ₪" stays in that order inside a Hebrew sentence.
  it.each([
    ['a positive amount', formatMoney(25000, 'he'), '250.00\u00a0₪'],
    ['a negative amount', formatMoney(-25000, 'he'), '-250.00\u00a0₪'],
    ['a signed gain', formatSignedMoney(25000, 'he'), '+250.00\u00a0₪'],
    ['a signed loss', formatSignedMoney(-25000, 'he'), '-250.00\u00a0₪'],
  ])('writes %s left to right', (_, text, inside) => {
    expect(text).toBe(`\u2066${inside}\u2069`);
  });

  it('adds nothing to an English amount', () => {
    expect(formatMoney(25000, 'en')).toBe('₪250.00');
  });
});

describe('parseMoney', () => {
  const valid: [string, number][] = [
    ['12', 1200],
    ['12.5', 1250],
    ['12.50', 1250],
    ['0.05', 5],
    ['1,234.50', 123450],
    ['12,50', 1250],
    ['₪20', 2000],
    [' 20 ₪ ', 2000],
    ['‏20', 2000],
    [' 20 ', 2000],
    ['0', 0],
    ['100000000', 10000000000],
    ['1,234', 123400],
    ['1 234', 123400],
    ['\u061C20', 2000],
    ['₪ 20', 2000],
  ];
  it.each(valid)('parses %j as %i agorot', (raw, agorot) => {
    expect(parseMoney(raw)).toBe(agorot);
  });

  const invalid = [
    '2₪0',
    '₪ 2₪',
    '2 ₪ 0',
    '12.345',
    '-5',
    '+5',
    'abc',
    '',
    '   ',
    '1.2.3',
    '12,5,0',
    '1e3',
    '100000000.01',
    '₪₪5',
    '12,345,6',
    '.',
  ];
  it.each(invalid)('refuses %j', (raw) => {
    expect(parseMoney(raw)).toBeNull();
  });
});

describe('amountText', () => {
  it.each([
    [0, '0.00'],
    [5, '0.05'],
    [10, '0.10'],
    [99, '0.99'],
    [100, '1.00'],
    [41260, '412.60'],
    [10_000_000_000, '100000000.00'],
    [Number.MAX_SAFE_INTEGER, '90071992547409.91'],
    [-5, '-0.05'],
    [-41260, '-412.60'],
  ])('writes %i agorot as %s', (agorot, text) => {
    expect(amountText(agorot)).toBe(text);
  });

  it('round-trips through parseMoney', () => {
    for (const agorot of [0, 1, 7, 100, 12345, 10_000_000_000]) {
      expect(parseMoney(amountText(agorot))).toBe(agorot);
    }
  });
});
