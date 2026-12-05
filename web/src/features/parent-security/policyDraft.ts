import type { Policy } from '@/lib/api';

/** The editable form state. Numbers stay as typed until they are checked. */
export type PolicyDraft = {
  min_length: string;
  require_lower: boolean;
  require_upper: boolean;
  require_digit: boolean;
  require_symbol: boolean;
  allow_username: boolean;
  expiry_days: string;
  max_failed_attempts: string;
  lock_minutes: string;
};

export type NumericField = 'min_length' | 'expiry_days' | 'max_failed_attempts' | 'lock_minutes';

/** The inclusive range the server accepts for each number (spec and plan: policy limits). */
export const POLICY_LIMITS: Record<NumericField, { min: number; max: number }> = {
  min_length: { min: 4, max: 128 },
  expiry_days: { min: 0, max: 3650 },
  max_failed_attempts: { min: 1, max: 100 },
  lock_minutes: { min: 1, max: 1440 },
};

export type PolicyInput = Omit<Policy, 'role'>;

export function draftFromPolicy(policy: Policy): PolicyDraft {
  return {
    min_length: String(policy.min_length),
    require_lower: policy.require_lower,
    require_upper: policy.require_upper,
    require_digit: policy.require_digit,
    require_symbol: policy.require_symbol,
    allow_username: policy.allow_username,
    expiry_days: String(policy.expiry_days),
    max_failed_attempts: String(policy.max_failed_attempts),
    lock_minutes: String(policy.lock_minutes),
  };
}

/** A whole number as typed, or null when the text is not one. */
export function parseWhole(raw: string): number | null {
  return /^\d+$/.test(raw.trim()) ? Number(raw.trim()) : null;
}

/** The numeric fields whose typed value is missing or outside the server's range. */
export function outOfRangeFields(draft: PolicyDraft): NumericField[] {
  return (Object.keys(POLICY_LIMITS) as NumericField[]).filter((field) => {
    const value = parseWhole(draft[field]);
    return value === null || value < POLICY_LIMITS[field].min || value > POLICY_LIMITS[field].max;
  });
}

/** The whole policy to send. Only call it when outOfRangeFields is empty. */
export function policyInputFromDraft(draft: PolicyDraft): PolicyInput {
  return {
    min_length: Number(draft.min_length),
    require_lower: draft.require_lower,
    require_upper: draft.require_upper,
    require_digit: draft.require_digit,
    require_symbol: draft.require_symbol,
    allow_username: draft.allow_username,
    expiry_days: Number(draft.expiry_days),
    max_failed_attempts: Number(draft.max_failed_attempts),
    lock_minutes: Number(draft.lock_minutes),
  };
}
