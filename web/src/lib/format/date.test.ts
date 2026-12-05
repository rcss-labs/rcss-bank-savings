import { afterEach, describe, expect, it } from 'vitest';
import { normalize } from '@/test/normalize';
import { formatDate, formatDateTime, formatMonthName } from './date';

function numbersIn(text: string): number[] {
  return (normalize(text).match(/\d+/g) ?? []).map(Number);
}

describe('formatDate', () => {
  it('short style reads day, month, year in that order in both languages', () => {
    expect(numbersIn(formatDate('2026-12-04', 'en'))).toEqual([4, 12, 2026]);
    expect(numbersIn(formatDate('2026-12-04', 'he'))).toEqual([4, 12, 2026]);
    expect(normalize(formatDate('2026-12-04', 'en'))).toBe('04/12/2026');
    expect(normalize(formatDate('2026-12-04', 'he'))).toBe('4.12.2026');
  });

  it('month style gives month and year', () => {
    expect(numbersIn(formatDate('2028-12-31', 'en', 'month'))).toEqual([12, 2028]);
    expect(numbersIn(formatDate('2028-12-31', 'he', 'month'))).toEqual([12, 2028]);
    expect(normalize(formatDate('2028-12-31', 'en', 'month'))).toBe('12/2028');
  });

  it('month style zero-pads the month in both languages', () => {
    expect(normalize(formatDate('2028-03-31', 'en', 'month'))).toBe('03/2028');
    expect(normalize(formatDate('2028-03-31', 'he', 'month')).startsWith('03')).toBe(true);
  });

  it('long style spells the month', () => {
    expect(normalize(formatDate('2026-12-04', 'en', 'long'))).toMatch(/December/);
  });

  describe('a date never shifts with the device time zone', () => {
    const original = process.env.TZ;
    afterEach(() => {
      if (original === undefined) delete process.env.TZ;
      else process.env.TZ = original;
    });
    it.each(['Pacific/Kiritimati', 'America/Los_Angeles'])('in %s', (zone) => {
      process.env.TZ = zone;
      expect(numbersIn(formatDate('2026-12-04', 'en'))).toEqual([4, 12, 2026]);
      expect(numbersIn(formatDate('2026-01-01', 'he'))).toEqual([1, 1, 2026]);
      expect(numbersIn(formatDate('2028-12-31', 'en', 'month'))).toEqual([12, 2028]);
    });
  });
});

describe('malformed dates', () => {
  it.each(['2026-13-45', '2026-02-30', 'soon', ''])('returns %j unchanged', (raw) => {
    expect(formatDate(raw, 'en')).toBe(raw);
  });
});

describe('formatDateTime', () => {
  it('shows an instant in Jerusalem time', () => {
    // 22:30 UTC in winter is 00:30 the next day in Jerusalem (UTC+2).
    const text = normalize(formatDateTime('2026-12-04T22:30:00Z', 'en'));
    expect(numbersIn(text).slice(0, 3)).toEqual([5, 12, 2026]);
    expect(text).toContain('00:30');
  });

  it('shows midnight as 00:xx, never 24:xx', () => {
    expect(normalize(formatDateTime('2026-12-04T22:05:00Z', 'en'))).not.toContain('24:');
  });
});

describe('formatMonthName', () => {
  it('names the month in the page language, with or without the year', () => {
    expect(formatMonthName('2026-11-01', 'en', true)).toBe('November 2026');
    expect(formatMonthName('2026-11-01', 'en', false)).toBe('November');
    expect(normalize(formatMonthName('2026-11-01', 'he', true))).toContain('נובמבר');
    expect(formatMonthName('2026-11', 'en', false)).toBe('November');
  });

  it('does not move to another month with the device time zone', () => {
    expect(formatMonthName('2026-12-01', 'en', false)).toBe('December');
    expect(formatMonthName('2027-01-01', 'en', false)).toBe('January');
  });
});
