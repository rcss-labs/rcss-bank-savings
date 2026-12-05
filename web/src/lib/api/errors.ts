import type { PolicyRule } from './types';

export type ApiErrorCode =
  | 'invalid_input'
  | 'invalid_credentials'
  | 'account_locked'
  | 'password_change_required'
  | 'password_policy_failed'
  | 'password_unchanged'
  | 'unauthenticated'
  | 'forbidden'
  | 'not_found'
  | 'conflict'
  | 'username_taken'
  | 'cannot_deactivate_self'
  | 'last_parent'
  | 'plan_not_active'
  | 'plan_locked'
  | 'source_not_accepted'
  | 'cap_exceeded'
  | 'date_out_of_window'
  | 'negative_balance'
  | 'nothing_to_roll_over'
  | 'not_reversible'
  | 'already_reversed'
  | 'plan_type_not_offered'
  | 'feature_disabled'
  | 'award_not_waiting'
  | 'already_awarded'
  | 'streak_amount_too_low'
  | 'idempotency_key_reused'
  | 'request_in_progress'
  | 'internal';

export class ApiError extends Error {
  status: number;
  code: ApiErrorCode | 'network' | 'unknown';
  rules?: PolicyRule[];

  constructor(
    status: number,
    code: ApiErrorCode | 'network' | 'unknown',
    message: string,
    rules?: PolicyRule[],
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    if (rules) this.rules = rules;
  }
}
