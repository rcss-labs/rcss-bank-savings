import { describe, expect, it } from 'vitest';
import { dayNumber, linearScale, niceTicks } from './scale';

describe('linearScale', () => {
  it('maps the domain onto the range', () => {
    const scale = linearScale([0, 10], [100, 200]);
    expect(scale(0)).toBe(100);
    expect(scale(5)).toBe(150);
    expect(scale(10)).toBe(200);
  });

  it('maps an inverted range, as the y axis needs', () => {
    expect(linearScale([0, 100], [200, 20])(25)).toBe(155);
  });

  it('a zero-width domain maps to the middle', () => {
    expect(linearScale([7, 7], [0, 100])(7)).toBe(50);
  });
});

describe('niceTicks', () => {
  it('ticks are round numbers that cover the data', () => {
    const ticks = niceTicks(0, 237, 4);
    expect(ticks[0]).toBe(0);
    expect(ticks[ticks.length - 1]).toBeGreaterThanOrEqual(237);
    expect(ticks).toEqual([0, 100, 200, 300]);
  });

  it('keeps the top tick close to the data', () => {
    const ticks = niceTicks(0, 1001, 3);
    expect(ticks.at(-1)).toBeLessThanOrEqual(1500);
    expect(ticks).toEqual([0, 500, 1000, 1500]);
  });

  it('uses whole shekels when the range allows', () => {
    for (const max of [3, 9, 47, 900, 12_345]) {
      expect(niceTicks(0, max, 4).every(Number.isInteger)).toBe(true);
    }
  });

  it('gives a usable axis when every value is zero', () => {
    const ticks = niceTicks(0, 0, 4);
    expect(ticks[0]).toBe(0);
    expect(ticks.length).toBeGreaterThanOrEqual(2);
  });
});

describe('dayNumber', () => {
  it('counts days since the epoch in UTC', () => {
    expect(dayNumber('1970-01-01')).toBe(0);
    expect(dayNumber('1970-01-02')).toBe(1);
    expect(dayNumber('2026-12-04') - dayNumber('2026-12-03')).toBe(1);
  });
});
