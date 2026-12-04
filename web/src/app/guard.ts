import type { Me } from '@/lib/api';
import { matchPath } from '@/lib/router';
import { paths, startPath } from './paths';
import { type AppRoute, routes } from './routes';

export function findRoute(pathname: string): { route: AppRoute; params: Record<string, string> } | null {
  for (const route of routes) {
    const params = matchPath(route.path, pathname);
    if (params) return { route, params };
  }
  return null;
}

const canOpen = (route: AppRoute, role: Me['role']) => route.access === 'any' || route.access === role;

/** The `next` target when it is a path inside the app that this role may open; anything else is ignored. */
export function safeNext(search: string, role: Me['role']): string | null {
  const next = new URLSearchParams(search).get('next');
  if (!next?.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return null;
  const found = findRoute(next.split(/[?#]/)[0] ?? '');
  return found && canOpen(found.route, role) ? next : null;
}

type GuardInput = {
  status: 'loading' | 'signed-out' | 'signed-in' | 'unavailable';
  me: Me | null;
  pathname: string;
  search: string;
  route: AppRoute | null;
};

/** Where this visitor must go instead of the page they asked for, or null when they may stay. */
export function redirectFor({ status, me, pathname, search, route }: GuardInput): string | null {
  if (status === 'loading' || status === 'unavailable') return null;
  if (status === 'signed-out' || !me) {
    return route?.access === 'public' ? null : paths.signIn(`${pathname}${search}`);
  }
  if (me.password_change_required) {
    return pathname === paths.changePassword() ? null : paths.changePassword();
  }
  if (route?.access === 'public') return safeNext(search, me.role) ?? startPath(me.role);
  if (route && !canOpen(route, me.role)) return startPath(me.role);
  return null;
}
