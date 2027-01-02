import { describe, expect, it } from 'vitest';
import { passedShare } from './timeline';

const week = { starts_on: '2027-01-10', ends_on: '2027-01-16' };
const oneDay = { starts_on: '2027-01-10', ends_on: '2027-01-10' };

describe('challenge timeline', () => {
  it('gives the share of the time that has passed', () => {
    const cases: [string, { starts_on: string; ends_on: string }, string, number][] = [
      ['not started', week, '2027-01-09', 0],
      ['first day', week, '2027-01-10', 1 / 7],
      ['last day', week, '2027-01-16', 1],
      ['after the end', week, '2027-01-20', 1],
      ['one-day challenge on its day', oneDay, '2027-01-10', 1],
    ];
    for (const [, challenge, today, share] of cases) {
      expect(passedShare(challenge, today)).toBeCloseTo(share);
    }
  });
});
