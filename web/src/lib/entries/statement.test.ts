import { describe, expect, it } from 'vitest';
import type { Entry } from '@/lib/api';
import { buildStatement } from './statement';

let nextId = 1;
const entry = (overrides: Partial<Entry>): Entry => ({
  id: nextId++,
  plan_id: 1,
  kind: 'deposit',
  amount_agorot: 1000,
  source: 'pocket_money',
  effective_date: '2026-06-01',
  interest_month: null,
  reverses_entry_id: null,
  group_id: null,
  profit_part_agorot: null,
  tax_rate_bp: null,
  tax_waived: false,
  note: '',
  created_by: 1,
  created_at: '2026-06-01T10:00:00Z',
  reversed: false,
  ...overrides,
});

const rows = (entries: Entry[]) => buildStatement(entries).months.flatMap((month) => month.rows);

describe('buildStatement', () => {
  it('runs the balance from the oldest entry, including several on one day', () => {
    // Deliberately not in order: the API sends oldest first, the statement shows newest first.
    const list = [
      entry({ id: 12, amount_agorot: 30, created_at: '2026-06-01T12:00:00Z' }),
      entry({ id: 10, amount_agorot: 10, created_at: '2026-06-01T10:00:00Z' }),
      entry({ id: 11, amount_agorot: 20, created_at: '2026-06-01T11:00:00Z' }),
    ];
    expect(rows(list).map((row) => [row.entry.id, row.balance])).toEqual([
      [12, 60],
      [11, 30],
      [10, 10],
    ]);
  });

  it('keeps a reversed entry and its reversal in the balance, and counts neither in the totals', () => {
    const statement = buildStatement([
      entry({ id: 1, amount_agorot: 5000 }),
      entry({ id: 2, amount_agorot: 700, reversed: true }),
      entry({ id: 3, kind: 'reversal', amount_agorot: -700, reverses_entry_id: 2, source: null }),
    ]);
    expect(statement.months[0]?.rows.map((row) => row.balance)).toEqual([5000, 5700, 5000]);
    expect(statement.totals).toEqual({ deposits: 5000, interest: 0, bonuses: 0, takenOut: 0 });
    expect(statement.months[0]?.cameIn).toBe(5000);
    expect(statement.balance).toBe(5000);
    expect(statement.hasReversals).toBe(true);
  });

  it('is empty for a plan with no entries', () => {
    expect(buildStatement([])).toEqual({
      months: [],
      totals: { deposits: 0, interest: 0, bonuses: 0, takenOut: 0 },
      balance: 0,
      hasReversals: false,
    });
  });

  it('groups by month with what came in, and the totals add up to the plan balance', () => {
    // Integer agorot: 0.10 + 0.20 must be exactly 0.30.
    const list = [
      entry({ amount_agorot: 10 }),
      entry({ amount_agorot: 20, kind: 'bonus', source: null }),
      entry({ kind: 'interest', amount_agorot: 5, effective_date: '2026-07-01', source: null }),
      entry({ kind: 'withdrawal', amount_agorot: -12, effective_date: '2026-07-02', group_id: 'g' }),
      entry({ kind: 'penalty', amount_agorot: -2, effective_date: '2026-07-02', group_id: 'g' }),
      entry({ kind: 'tax', amount_agorot: -1, effective_date: '2026-07-02', group_id: 'g' }),
    ];
    const statement = buildStatement(list);
    expect(statement.months.map((month) => [month.month, month.cameIn])).toEqual([
      ['2026-07', 5],
      ['2026-06', 30],
    ]);
    expect(statement.totals).toEqual({ deposits: 10, interest: 5, bonuses: 20, takenOut: -15 });
    // The server's balance is the plain sum of every entry (service/ledger.go stateOf).
    const planBalance = list.reduce((sum, e) => sum + e.amount_agorot, 0);
    expect(statement.balance).toBe(planBalance);
    expect(statement.months[0]?.rows[0]?.balance).toBe(planBalance);
    const { deposits, interest, bonuses, takenOut } = statement.totals;
    expect(deposits + interest + bonuses + takenOut).toBe(planBalance);
  });
});
