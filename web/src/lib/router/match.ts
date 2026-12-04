const segmentsOf = (path: string): string[] => path.split('/').filter((segment) => segment !== '');

/** Matches literal and `:name` segments; trailing slashes are ignored and there are no wildcards. */
export function matchPath(pattern: string, pathname: string): Record<string, string> | null {
  const patternSegments = segmentsOf(pattern);
  const pathSegments = segmentsOf(pathname);
  if (patternSegments.length !== pathSegments.length) return null;

  const params: Record<string, string> = {};
  for (let index = 0; index < patternSegments.length; index++) {
    const expected = patternSegments[index] as string;
    const actual = pathSegments[index] as string;
    if (expected.startsWith(':')) {
      try {
        params[expected.slice(1)] = decodeURIComponent(actual);
      } catch {
        return null;
      }
    } else if (expected !== actual) {
      return null;
    }
  }
  return params;
}
