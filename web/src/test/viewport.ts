// Both breakpoints of the design (tables from 720 px, side bar from 1024 px) follow the one test viewport.
const DESKTOP_QUERIES = ['(min-width: 720px)', '(min-width: 1024px)'];

type Listener = (event: MediaQueryListEvent) => void;

let currentSize: 'phone' | 'desktop' = 'desktop';
const listeners = new Map<string, Set<Listener>>();

function matches(query: string): boolean {
  return DESKTOP_QUERIES.includes(query) ? currentSize === 'desktop' : false;
}

function listenersFor(query: string): Set<Listener> {
  let set = listeners.get(query);
  if (!set) {
    set = new Set();
    listeners.set(query, set);
  }
  return set;
}

function installMatchMedia(): void {
  window.matchMedia = (query: string): MediaQueryList => {
    const set = listenersFor(query);
    const list = {
      get matches() {
        return matches(query);
      },
      media: query,
      onchange: null as ((event: MediaQueryListEvent) => void) | null,
      addEventListener: (_type: string, listener: Listener) => set.add(listener),
      removeEventListener: (_type: string, listener: Listener) => set.delete(listener),
      addListener: (listener: Listener) => set.add(listener),
      removeListener: (listener: Listener) => set.delete(listener),
      dispatchEvent: () => true,
    };
    const wrapped: Listener = (event) => list.onchange?.(event);
    set.add(wrapped);
    return list as unknown as MediaQueryList;
  };
}

/** Drops every registered listener; setup.ts calls it after each test so unmounted components leave nothing behind. */
export function clearViewportListeners(): void {
  listeners.clear();
}

/** Makes `(min-width: 720px)` and `(min-width: 1024px)` true ('desktop') or false ('phone') and notifies change listeners. */
export function setViewport(size: 'phone' | 'desktop'): void {
  currentSize = size;
  installMatchMedia();
  for (const [query, set] of listeners) {
    const event = { matches: matches(query), media: query } as MediaQueryListEvent;
    for (const listener of [...set]) listener(event);
  }
}
