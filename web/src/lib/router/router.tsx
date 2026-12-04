import {
  createContext,
  type MouseEvent,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { matchPath } from './match';

interface Location {
  pathname: string;
  search: string;
}

type Navigate = (to: string, options?: { replace?: boolean }) => void;

const LocationContext = createContext<Location | null>(null);
const NavigateContext = createContext<Navigate | null>(null);

function splitTarget(to: string): Location {
  const hashless = to.split('#')[0] ?? '';
  const queryStart = hashless.indexOf('?');
  if (queryStart === -1) return { pathname: hashless || '/', search: '' };
  return { pathname: hashless.slice(0, queryStart) || '/', search: hashless.slice(queryStart) };
}

function readWindowLocation(): Location {
  return { pathname: window.location.pathname, search: window.location.search };
}

function focusPageHeading() {
  // Screens render their page <h1> inside <main> even while loading, so it exists at this point.
  const heading = document.querySelector<HTMLElement>('main h1');
  if (!heading) return;
  if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
  heading.focus({ preventScroll: true });
}

/** `initialPath` is for tests: it switches to an in-memory history instead of `window.history`. */
export function RouterProvider({ children, initialPath }: { children: ReactNode; initialPath?: string }) {
  const inMemory = initialPath !== undefined;
  const [location, setLocation] = useState<Location>(() =>
    inMemory ? splitTarget(initialPath) : readWindowLocation(),
  );
  const navigationCount = useRef(0);
  const [handledCount, setHandledCount] = useState(0);
  const scrollToTop = useRef(false);
  const locationRef = useRef(location);
  locationRef.current = location;

  useEffect(() => {
    if (inMemory) return;
    const onPop = () => {
      scrollToTop.current = false; // the browser restores its own scroll position
      navigationCount.current += 1;
      setLocation(readWindowLocation());
      setHandledCount(navigationCount.current);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [inMemory]);

  const navigate = useCallback<Navigate>(
    (to, options) => {
      const next = splitTarget(to);
      const isCurrent =
        next.pathname === locationRef.current.pathname && next.search === locationRef.current.search;
      if (!inMemory) {
        if (options?.replace || isCurrent) window.history.replaceState(null, '', to);
        else window.history.pushState(null, '', to);
      }
      scrollToTop.current = true;
      navigationCount.current += 1;
      setLocation(next);
      setHandledCount(navigationCount.current);
    },
    [inMemory],
  );

  // After each navigation the new page's heading takes focus, so screen readers announce the page.
  useEffect(() => {
    if (handledCount === 0) return;
    if (scrollToTop.current) window.scrollTo(0, 0);
    focusPageHeading();
  }, [handledCount]);

  return (
    <NavigateContext.Provider value={navigate}>
      <LocationContext.Provider value={location}>{children}</LocationContext.Provider>
    </NavigateContext.Provider>
  );
}

function useRequired<T>(value: T | null): T {
  if (value === null) throw new Error('Router hooks need a <RouterProvider>');
  return value;
}

export function useLocation(): Location {
  return useRequired(useContext(LocationContext));
}

export function useNavigate(): Navigate {
  return useRequired(useContext(NavigateContext));
}

export function useSearchParam(name: string): string | null {
  const { search } = useLocation();
  return new URLSearchParams(search).get(name);
}

const trimTrailingSlash = (path: string) => (path.length > 1 ? path.replace(/\/+$/, '') : path);

export function Link({ to, children }: { to: string; children: ReactNode }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isCurrent = trimTrailingSlash(splitTarget(to).pathname) === trimTrailingSlash(pathname);

  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    const plainLeftClick =
      event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
    if (event.defaultPrevented || !plainLeftClick) return;
    event.preventDefault();
    navigate(to);
  };

  return (
    <a href={to} onClick={onClick} aria-current={isCurrent ? 'page' : undefined}>
      {children}
    </a>
  );
}

export function Routes<R extends { path: string }>({
  routes,
  render,
  notFound,
}: {
  routes: R[];
  render: (route: R, params: Record<string, string>) => ReactNode;
  notFound: ReactNode;
}) {
  const { pathname } = useLocation();
  for (const route of routes) {
    const params = matchPath(route.path, pathname);
    if (params) return <>{render(route, params)}</>;
  }
  return <>{notFound}</>;
}
