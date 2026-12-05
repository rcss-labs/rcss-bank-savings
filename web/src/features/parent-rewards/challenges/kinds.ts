import type { ChallengeKind } from '@/lib/api';

export const KINDS: ChallengeKind[] = [
  'deposit_total',
  'no_withdrawals',
  'goal_reached',
  'balance_at_least',
  'parent_decides',
  'requests_every_month',
];

/** What each kind of challenge takes beyond the common fields. */
export const KIND_FIELDS: Record<
  ChallengeKind,
  { amount: boolean; source: boolean; day: boolean; plan: 'none' | 'optional' | 'required' }
> = {
  deposit_total: { amount: true, source: true, day: false, plan: 'optional' },
  no_withdrawals: { amount: false, source: false, day: false, plan: 'optional' },
  goal_reached: { amount: false, source: false, day: false, plan: 'required' },
  balance_at_least: { amount: true, source: false, day: false, plan: 'optional' },
  parent_decides: { amount: false, source: false, day: false, plan: 'none' },
  requests_every_month: { amount: false, source: false, day: true, plan: 'none' },
};

const ISRAEL_DATE = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Jerusalem',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Today's calendar date in Israel, as yyyy-mm-dd (the server's clock zone). */
export function todayIso(): string {
  return ISRAEL_DATE.format(new Date());
}

/** Whole days from one yyyy-mm-dd date to a later one. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/**
 * The calendar months that lie wholly inside a period, as first-of-month yyyy-mm-dd dates, oldest first.
 * Pure string and integer arithmetic: no local-time Date is involved.
 */
export function fullMonths(startsOn: string, endsOn: string): string[] {
  const [startYear = 0, startMonth = 0, startDay = 0] = startsOn.split('-').map(Number);
  const [endYear = 0, endMonth = 0, endDay = 0] = endsOn.split('-').map(Number);
  if (!startYear || !startMonth || !startDay || !endYear || !endMonth || !endDay) return [];
  let year = startYear;
  let month = startMonth;
  // A period that starts after the 1st does not cover its first month.
  if (startDay > 1) {
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  const months: string[] = [];
  for (;;) {
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const monthEnd = year * 10000 + month * 100 + lastDay;
    if (monthEnd > endYear * 10000 + endMonth * 100 + endDay) break;
    months.push(`${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-01`);
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return months;
}
