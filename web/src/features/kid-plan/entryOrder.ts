import type { Entry, EntryKind } from '@/lib/api';

// Within one operation the money leaves first, then its penalty, then its tax.
const KIND_RANK: Partial<Record<EntryKind, number>> = { withdrawal: 0, payout: 0, penalty: 1, tax: 2 };

const newestFirst = (a: Entry, b: Entry) =>
  b.effective_date.localeCompare(a.effective_date) || b.created_at.localeCompare(a.created_at) || b.id - a.id;

const withinOperation = (a: Entry, b: Entry) =>
  (KIND_RANK[a.kind] ?? 3) - (KIND_RANK[b.kind] ?? 3) || a.id - b.id;

/** Newest first, with the entries of one operation (same `group_id`) kept together at the position of its newest. */
export function orderEntries(entries: Entry[]): Entry[] {
  const groups = new Map<string, Entry[]>();
  for (const entry of entries) {
    if (entry.group_id === null) continue;
    groups.set(entry.group_id, [...(groups.get(entry.group_id) ?? []), entry]);
  }

  const ordered: Entry[] = [];
  const placed = new Set<string>();
  for (const entry of [...entries].sort(newestFirst)) {
    if (entry.group_id === null) {
      ordered.push(entry);
    } else if (!placed.has(entry.group_id)) {
      placed.add(entry.group_id);
      ordered.push(...(groups.get(entry.group_id) ?? []).sort(withinOperation));
    }
  }
  return ordered;
}
