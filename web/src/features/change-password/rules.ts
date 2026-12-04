import type { Policy, PolicyRule } from '@/lib/api';

/** The rules that apply under this policy, in the order they are shown. */
export function applicableRules(policy: Policy): PolicyRule[] {
  const rules: PolicyRule[] = ['min_length'];
  if (policy.require_lower) rules.push('lower');
  if (policy.require_upper) rules.push('upper');
  if (policy.require_digit) rules.push('digit');
  if (policy.require_symbol) rules.push('symbol');
  if (!policy.allow_username) rules.push('contains_username');
  return rules;
}

/**
 * A client-side mirror of the server's rules so each one can tick as the password is typed.
 * The server decides: this only guides the person typing.
 */
export function ruleIsMet(rule: PolicyRule, password: string, policy: Policy, username: string): boolean {
  switch (rule) {
    case 'min_length':
      return [...password].length >= policy.min_length;
    case 'lower':
      return /[a-z]/.test(password);
    case 'upper':
      return /[A-Z]/.test(password);
    case 'digit':
      return /\d/.test(password);
    case 'symbol':
      return /[\p{P}\p{S}]/u.test(password);
    case 'contains_username':
      return username === '' || !password.toLowerCase().includes(username.toLowerCase());
  }
}
