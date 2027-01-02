type Listener = (event: MediaQueryListEvent) => void;

const WIDTHS = { phone: 390, desktop: 1440 };

let currentWidth = WIDTHS.desktop;
const listeners = new Map<string, Set<Listener>>();

function matches(query: string): boolean {
  const minWidth = /^\(min-width: (\d+)px\)$/.exec(query)?.[1];
  return minWidth !== undefined && currentWidth >= Number(minWidth);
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

/** Sets the width every `(min-width: Npx)` query answers for ('phone' 390, 'desktop' 1440) and notifies. */
export function setViewport(size: 'phone' | 'desktop' | number): void {
  currentWidth = typeof size === 'number' ? size : WIDTHS[size];
  installMatchMedia();
  for (const [query, set] of listeners) {
    const event = { matches: matches(query), media: query } as MediaQueryListEvent;
    for (const listener of [...set]) listener(event);
  }
}
