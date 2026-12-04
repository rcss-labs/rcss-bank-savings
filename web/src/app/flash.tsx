import { createContext, type ReactNode, use, useCallback, useMemo, useState } from 'react';

type Flash = { message: string; shownOn: string | null };

type FlashApi = {
  flash: Flash | null;
  /** `message` is already translated, so a screen can show its own without editing app/. */
  show(message: string): void;
  /** The shell calls this on every render of a page: the first page shows it, the next one clears it. */
  settle(pathname: string): void;
};

const FlashContext = createContext<FlashApi | null>(null);

/** A one-time success message that survives one navigation, shown by the shell above the page. */
export function FlashProvider({ children }: { children: ReactNode }) {
  const [flash, setFlash] = useState<Flash | null>(null);
  const show = useCallback((message: string) => setFlash({ message, shownOn: null }), []);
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
