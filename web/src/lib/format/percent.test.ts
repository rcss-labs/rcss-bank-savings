import { describe, expect, it } from 'vitest';
import { formatPercentBP, parsePercentToBP } from './percent';

describe('formatPercentBP', () => {
  it('shows up to two decimals and drops trailing zeros', () => {
    expect(formatPercentBP(7959, 'en')).toBe('79.59%');
    expect(formatPercentBP(400, 'en')).toBe('4%');
    expect(formatPercentBP(0, 'en')).toBe('0%');
    expect(formatPercentBP(450, 'he')).toBe('4.5%');
  });
});

describe('parsePercentToBP', () => {
  it('parses to basis points', () => {
    expect(parsePercentToBP('79.59')).toBe(7959);
    expect(parsePercentToBP('4%')).toBe(400);
    expect(parsePercentToBP(' 4.5 % ')).toBe(450);
    expect(parsePercentToBP('0')).toBe(0);
    expect(parsePercentToBP('4,5')).toBe(450);
    expect(parsePercentToBP('\u061C4%')).toBe(400);
  });
  it('refuses anything else', () => {
    expect(parsePercentToBP('4.123')).toBeNull();
    expect(parsePercentToBP('-1')).toBeNull();
    expect(parsePercentToBP('')).toBeNull();
    expect(parsePercentToBP('abc')).toBeNull();
    expect(parsePercentToBP('4,5,6')).toBeNull();
    expect(parsePercentToBP('4,123')).toBeNull();
  });
});
