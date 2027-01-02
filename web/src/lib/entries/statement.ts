import type { Entry } from '@/lib/api';
import { orderEntries } from './entryOrder';

export type StatementRow = { entry: Entry; balance: number };
export type StatementMonth = {
  /** YYYY-MM */
  month: string;
  /** Money that came in and was not reversed, in agorot. */
  cameIn: number;
  rows: StatementRow[];
};
/** Sums of the entries that still count; together they equal the balance. */
export type StatementTotals = { deposits: number; interest: number; bonuses: number; takenOut: number };
export type StatementModel = {
  /** Newest first, as are the rows inside each month. */
  months: StatementMonth[];
  totals: StatementTotals;
  balance: number;
  hasReversals: boolean;
};

const isLive = (entry: Entry) => !entry.reversed && entry.kind !== 'reversal';

/**
 * A plan's statement from all of its entries (GET /plans/{id}/entries is unpaginated). All amounts are whole
 * agorot. The balance runs in the order the rows are shown, so each row equals the one below plus its amount.
 */
export function buildStatement(entries: Entry[]): StatementModel {
  const totals: StatementTotals = { deposits: 0, interest: 0, bonuses: 0, takenOut: 0 };
  const months: StatementMonth[] = [];
  const newestFirst = orderEntries(entries);
  let balance = 0;
  const rows = [...newestFirst].reverse().map((entry) => {
    balance += entry.amount_agorot;
    return { entry, balance };
  });
  for (const row of rows.reverse()) {
    const { entry } = row;
    const key = entry.effective_date.slice(0, 7);
    let month = months.at(-1);
    if (month?.month !== key) {
      month = { month: key, cameIn: 0, rows: [] };
      months.push(month);
    }
    month.rows.push(row);
    if (!isLive(entry)) continue;
    if (entry.amount_agorot > 0) month.cameIn += entry.amount_agorot;
    if (entry.kind === 'deposit') totals.deposits += entry.amount_agorot;
    else if (entry.kind === 'interest') totals.interest += entry.amount_agorot;
    else if (entry.kind === 'bonus') totals.bonuses += entry.amount_agorot;
    else totals.takenOut += entry.amount_agorot;
  }
  return { months, totals, balance, hasReversals: !entries.every(isLive) };
}
