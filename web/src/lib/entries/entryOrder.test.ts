import { describe, expect, it } from 'vitest';
import type { Entry } from '@/lib/api';
import { orderEntries } from './entryOrder';

const entry = (overrides: Partial<Entry>): Entry =>
  ({
    id: 1,
    kind: 'deposit',
    effective_date: '2026-06-01',
    created_at: '2026-06-01T10:00:00Z',
    group_id: null,
    ...overrides,
  }) as Entry;

describe('orderEntries', () => {
  it('puts the newest entry first', () => {
    const ordered = orderEntries([
      entry({ id: 1, effective_date: '2026-05-01' }),
      entry({ id: 2, effective_date: '2026-06-01' }),
    ]);
    expect(ordered.map((e) => e.id)).toEqual([2, 1]);
  });

  it('keeps one operation together: money out, then penalty, then tax', () => {
    const group = 'op-1';
    const ordered = orderEntries([
      entry({ id: 5, kind: 'tax', group_id: group }),
      entry({ id: 4, kind: 'penalty', group_id: group }),
      entry({ id: 3, kind: 'withdrawal', group_id: group }),
      entry({ id: 9, effective_date: '2026-05-01' }),
    ]);
    expect(ordered.map((e) => e.id)).toEqual([3, 4, 5, 9]);
  });
});
