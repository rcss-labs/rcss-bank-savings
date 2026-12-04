import { describe, expect, it } from 'vitest';
import { matchPath } from './match';

describe('matchPath', () => {
  it('matches a static path', () => {
    expect(matchPath('/plan-types', '/plan-types')).toEqual({});
  });
  it('captures one parameter', () => {
    expect(matchPath('/plans/:planId', '/plans/42')).toEqual({ planId: '42' });
  });
  it('captures two parameters', () => {
    expect(matchPath('/kids/:kidId/plans/:planId', '/kids/3/plans/9')).toEqual({ kidId: '3', planId: '9' });
  });
  it('ignores trailing slashes', () => {
    expect(matchPath('/plans/:id/', '/plans/7/')).toEqual({ id: '7' });
    expect(matchPath('/', '/')).toEqual({});
  });
  it('returns null when nothing matches', () => {
    expect(matchPath('/plans/:id', '/kids/7')).toBeNull();
  });
  it('does not match when the pattern is only a prefix of the path', () => {
    expect(matchPath('/plans', '/plans/7')).toBeNull();
    expect(matchPath('/plans/:id', '/plans')).toBeNull();
  });
  it('decodes parameter values', () => {
    expect(matchPath('/u/:name', '/u/a%20b')).toEqual({ name: 'a b' });
  });
});
