import type { ChallengeKind } from '@/lib/api';

export const KINDS: ChallengeKind[] = [
  'deposit_total',
  'no_withdrawals',
  'goal_reached',
  'balance_at_least',
  'parent_decides',
];

/** What each kind of challenge takes beyond the common fields. */
export const KIND_FIELDS: Record<
  ChallengeKind,
  { amount: boolean; source: boolean; plan: 'none' | 'optional' | 'required' }
> = {
  deposit_total: { amount: true, source: true, plan: 'optional' },
  no_withdrawals: { amount: false, source: false, plan: 'optional' },
  goal_reached: { amount: false, source: false, plan: 'required' },
  balance_at_least: { amount: true, source: false, plan: 'optional' },
  parent_decides: { amount: false, source: false, plan: 'none' },
  // Compile-keeping only: task B7 adds the kind to the editor.
  requests_every_month: { amount: false, source: false, plan: 'none' },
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
