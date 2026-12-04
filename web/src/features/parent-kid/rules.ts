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
