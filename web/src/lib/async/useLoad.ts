import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../api/errors';
import { unexpected } from './unexpected';

export interface LoadState<T> {
  status: 'loading' | 'ready' | 'error';
  data?: T;
  error?: ApiError;
  reload(): void;
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

/** Runs `load` on mount and whenever `deps` change; the previous request is aborted each time. */
export function useLoad<T>(load: (signal: AbortSignal) => Promise<T>, deps: unknown[]): LoadState<T> {
  const [state, setState] = useState<Omit<LoadState<T>, 'reload'>>({ status: 'loading' });
  const [reloadCount, setReloadCount] = useState(0);
  const keepDataOnLoad = useRef(false);
  const latestLoad = useRef(load);
  latestLoad.current = load;

  // biome-ignore lint/correctness/useExhaustiveDependencies: the caller's deps array decides when to refetch
  useEffect(() => {
    const controller = new AbortController();
    const keepData = keepDataOnLoad.current;
    keepDataOnLoad.current = false;
    setState((previous) =>
      keepData && previous.data !== undefined
        ? { status: 'loading', data: previous.data }
        : { status: 'loading' },
    );

    latestLoad
      .current(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setState({ status: 'ready', data });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || isAbort(error)) return;
        const apiError = error instanceof ApiError ? error : unexpected(error);
        setState({ status: 'error', error: apiError });
      });

    return () => controller.abort();
  }, [...deps, reloadCount]);

  const reload = useCallback(() => {
    keepDataOnLoad.current = true;
    setReloadCount((count) => count + 1);
  }, []);

  return { ...state, reload };
}
