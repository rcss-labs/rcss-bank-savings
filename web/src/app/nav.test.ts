import { describe, expect, it } from 'vitest';
import { isNavCurrent, navItems } from './nav';

describe('isNavCurrent', () => {
  it.each(['kid', 'parent'] as const)('the password screen belongs to Account for a %s', (role) => {
    const account = navItems(role).find((item) => item.name === 'account');
    expect(account && isNavCurrent(account, '/change-password')).toBe(true);
  });
});
