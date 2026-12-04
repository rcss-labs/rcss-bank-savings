import { createContext, type ReactNode, use, useCallback, useMemo, useState } from 'react';
import type { AppKey } from './messages';

type FlashKey = Extract<AppKey, 'password_changed'>;
type Flash = { key: FlashKey; shownOn: string | null };

type FlashApi = {
  flash: Flash | null;
  show(key: FlashKey): void;
  /** The shell calls this on every render of a page: the first page shows it, the next one clears it. */
  settle(pathname: string): void;
};

const FlashContext = createContext<FlashApi | null>(null);

/** A one-time success message that survives one navigation, shown by the shell above the page. */
export function FlashProvider({ children }: { children: ReactNode }) {
  const [flash, setFlash] = useState<Flash | null>(null);
  const show = useCallback((key: FlashKey) => setFlash({ key, shownOn: null }), []);
  const settle = useCallback((pathname: string) => {
    setFlash((current) => {
      if (!current) return current;
      if (current.shownOn === null) return { ...current, shownOn: pathname };
      return current.shownOn === pathname ? current : null;
    });
  }, []);
  const value = useMemo(() => ({ flash, show, settle }), [flash, show, settle]);
  return <FlashContext value={value}>{children}</FlashContext>;
}

export function useFlash(): FlashApi {
  const api = use(FlashContext);
  if (!api) throw new Error('useFlash must be used inside <FlashProvider>');
  return api;
}
