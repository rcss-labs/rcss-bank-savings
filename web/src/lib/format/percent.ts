import type { Lang } from '@/lib/i18n/messages';
import { BIDI_MARKS } from './bidi';

const PERCENT = /^(\d{1,7})(?:[.,](\d{1,2}))?$/;

/** Basis points as text, up to two decimals with trailing zeros dropped. Both languages use a dot. */
export function formatPercentBP(bp: number, _lang: Lang): string {
  const digits = String(Math.abs(bp)).padStart(3, '0');
  const whole = digits.slice(0, -2);
  const fraction = digits.slice(-2).replace(/0+$/, '');
  const sign = bp < 0 ? '-' : '';
  return `${sign}${whole}${fraction ? `.${fraction}` : ''}%`;
}

/** Typed percentage to basis points with string work only; null when it is not a clean non-negative rate. */
export function parsePercentToBP(raw: string): number | null {
  const text = raw.replace(BIDI_MARKS, '').replace(/\s/g, '').replace(/%$/, '');
  const match = PERCENT.exec(text);
  if (!match) return null;
  return Number((match[1] ?? '') + (match[2] ?? '').padEnd(2, '0'));
}

/** Whole percent of the goal, rounded down as in GoalTrack, so a goal never reads as reached early. */
export function goalPercent(balance: number, goal: number): number {
  return Math.floor((Math.min(Math.max(balance, 0), goal) * 100) / goal);
}
