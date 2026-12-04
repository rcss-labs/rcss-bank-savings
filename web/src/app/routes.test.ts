import { describe, expect, it } from 'vitest';
import { matchPath } from '@/lib/router';
import { navItems } from './nav';
import { paths, routes } from './routes';

const PATH_FOR_ROUTE: Record<string, string> = {
  'sign-in': paths.signIn(),
  'change-password': paths.changePassword(),
  account: paths.account(),
  'kid-home': paths.kidHome(),
  'kid-plan': paths.kidPlan(7),
  'kid-rewards': paths.kidRewards(),
  'parent-overview': paths.parentOverview(),
  'parent-kid': paths.parentKid(3),
  'parent-plan': paths.parentPlan(7),
  'parent-deposit': paths.parentDeposit(7),
  'parent-withdraw': paths.parentWithdraw(7),
  'parent-pay-out': paths.parentPayOut(7),
  'parent-roll-over': paths.parentRollOver(7),
  'parent-reverse': paths.parentReverse(7, 9),
  'parent-plan-types': paths.parentPlanTypes(),
  'parent-plan-type-new': paths.parentPlanTypeNew(),
  'parent-plan-type': paths.parentPlanType(4),
  'parent-open-plan': paths.parentOpenPlan(),
  'parent-liability': paths.parentLiability(),
  'parent-people': paths.parentPeople(),
  'parent-security': paths.parentSecurity(),
  'parent-rewards': paths.parentRewards(),
};

describe('routes', () => {
  it('every route has a distinct path and a component', () => {
    const seen = new Set<string>();
    for (const route of routes) {
      expect(route.component, route.name).toBeTypeOf('function');
      expect(seen.has(route.path), `${route.name} repeats ${route.path}`).toBe(false);
      seen.add(route.path);
    }
    expect(new Set(routes.map((route) => route.name)).size).toBe(routes.length);
  });

  it('paths builders produce paths that match their route', () => {
    expect(Object.keys(PATH_FOR_ROUTE).sort()).toEqual(routes.map((route) => route.name).sort());
    for (const route of routes) {
      const built = PATH_FOR_ROUTE[route.name] as string;
      expect(matchPath(route.path, built.split('?')[0] as string), route.name).not.toBeNull();
      // The first route that matches must be the one the builder is for.
      const first = routes.find((candidate) => matchPath(candidate.path, built.split('?')[0] as string));
      expect(first?.name).toBe(route.name);
    }
  });

  it('builds the optional kid and next query strings', () => {
    expect(paths.parentOpenPlan(5)).toBe('/parent/open-plan?kid=5');
    expect(paths.signIn('/parent/people?x=1')).toBe('/sign-in?next=%2Fparent%2Fpeople%3Fx%3D1');
  });

  it('every enabled navigation item points at a route', () => {
    for (const role of ['kid', 'parent'] as const) {
      for (const item of navItems(role)) {
        expect(
          routes.some((route) => matchPath(route.path, item.to)),
          item.name,
        ).toBe(true);
      }
    }
  });
});
