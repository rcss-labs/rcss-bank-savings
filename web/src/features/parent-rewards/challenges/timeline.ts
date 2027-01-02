import { daysBetween } from './kinds';

/** The share of a challenge's days that have passed by today, from 0 to 1. The last day counts as fully passed. */
export function passedShare(challenge: { starts_on: string; ends_on: string }, today: string): number {
  const total = daysBetween(challenge.starts_on, challenge.ends_on) + 1;
  const passed = daysBetween(challenge.starts_on, today) + 1;
  return Math.min(1, Math.max(0, passed / total));
}
