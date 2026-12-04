import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../api/errors';
import { unexpected } from './unexpected';

export interface ActionState<A extends unknown[], T> {
  run(...args: A): Promise<T | undefined>;
  pending: boolean;
  error?: ApiError;
  reset(): void;
}

/** Wraps a write: ignores a second call while one is pending and exposes the failure instead of throwing. */
export function useAction<A extends unknown[], T>(run: (...args: A) => Promise<T>): ActionState<A, T> {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError | undefined>(undefined);
  const inFlight = useRef(false);
  const mounted = useRef(true);
  const latestRun = useRef(run);
  latestRun.current = run;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const start = useCallback(async (...args: A): Promise<T | undefined> => {
    if (inFlight.current) return undefined;
    inFlight.current = true;
    setPending(true);
    setError(undefined);
    try {
      return await latestRun.current(...args);
    } catch (caught) {
      if (mounted.current) setError(caught instanceof ApiError ? caught : unexpected(caught));
      return undefined;
    } finally {
      inFlight.current = false;
      if (mounted.current) setPending(false);
    }
  }, []);

  const reset = useCallback(() => setError(undefined), []);

  return error ? { run: start, pending, error, reset } : { run: start, pending, reset };
}
