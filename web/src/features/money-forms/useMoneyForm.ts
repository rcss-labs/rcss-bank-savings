import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, newIdempotencyKey } from '@/lib/api';
import { unexpected } from '@/lib/async/unexpected';

export type PreviewState<R> = {
  status: 'idle' | 'loading' | 'ready' | 'error';
  /** The last figures that arrived; kept while a newer preview loads so the panel can dim them. */
  result?: R;
  error?: ApiError;
  /** True when `result` or `error` answers the input as it is now, not an earlier one. */
  isCurrent?: boolean;
};

export type MoneyFormOptions<I, R> = {
  /** null while the form is invalid on the client; then there is nothing to preview. */
  input: I | null;
  preview(input: I): Promise<R>;
  commit(input: I, idempotencyKey: string): Promise<R>;
  debounceMs?: number;
};

export type MoneyForm<R> = {
  preview: PreviewState<R>;
  canConfirm: boolean;
  confirm(): Promise<R | undefined>;
  /** Runs the dry run again for the same input, for a preview that failed to arrive. */
  retryPreview(): void;
  confirming: boolean;
  confirmError?: ApiError;
};

type InternalPreview<R> = PreviewState<R> & { forKey: string | null };

export const DEFAULT_DEBOUNCE_MS = 300;

/**
 * Failures where the server says nothing about the rules, so the same attempt may simply be retried;
 * for a confirm, also those where it is not certain whether the request was recorded.
 */
export const RETRYABLE_CODES = new Set<string>(['network', 'request_in_progress', 'internal', 'unknown']);

/**
 * The preview-then-confirm flow of every money form: a dry run follows the typed input after a pause,
 * and the real request is only possible while the latest dry run answered for exactly that input.
 */
export function useMoneyForm<I, R>(options: MoneyFormOptions<I, R>): MoneyForm<R> {
  const { input, debounceMs = DEFAULT_DEBOUNCE_MS } = options;
  const inputKey = input === null ? null : JSON.stringify(input);

  const [state, setState] = useState<InternalPreview<R>>({ status: 'idle', forKey: null });
  const [confirming, setConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState<ApiError | undefined>(undefined);
  const [refreshTick, setRefreshTick] = useState(0);

  const latest = useRef({ ...options, inputKey });
  latest.current = { ...options, inputKey };
  const skipPause = useRef(false);
  const inFlight = useRef(false);
  const attempt = useRef<{ inputKey: string; key: string } | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: refreshTick only re-runs the preview for the same input
  useEffect(() => {
    const current = latest.current;
    if (current.input === null || current.inputKey === null) {
      skipPause.current = false;
      setState({ status: 'idle', forKey: null });
      setConfirmError(undefined);
      return;
    }
    const { input: previewInput, inputKey: previewKey } = {
      input: current.input,
      inputKey: current.inputKey,
    };
    const refreshing = skipPause.current;
    skipPause.current = false;
    if (!refreshing) setConfirmError(undefined);
    setState((previous) => {
      const next: InternalPreview<R> = { status: 'loading', forKey: null };
      if (previous.result !== undefined) next.result = previous.result;
      return next;
    });

    let cancelled = false;
    const timer = setTimeout(
      () => {
        latest.current.preview(previewInput).then(
          (result) => {
            if (!cancelled) setState({ status: 'ready', result, forKey: previewKey });
          },
          (caught: unknown) => {
            if (cancelled) return;
            const error = caught instanceof ApiError ? caught : unexpected(caught);
            setState({ status: 'error', error, forKey: previewKey });
          },
        );
      },
      refreshing ? 0 : debounceMs,
    );
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [inputKey, refreshTick, debounceMs]);

  const canConfirm =
    inputKey !== null && state.status === 'ready' && state.forKey === inputKey && !confirming;

  const confirm = useCallback(async (): Promise<R | undefined> => {
    const current = latest.current;
    if (inFlight.current || current.input === null || current.inputKey === null) return undefined;
    if (!(state.status === 'ready' && state.forKey === current.inputKey)) return undefined;

    inFlight.current = true;
    setConfirming(true);
    setConfirmError(undefined);
    try {
      // One key per distinct input: a retry of the same submit must not record twice.
      if (attempt.current?.inputKey !== current.inputKey) {
        attempt.current = { inputKey: current.inputKey, key: newIdempotencyKey() };
      }
      return await current.commit(current.input, attempt.current.key);
    } catch (caught) {
      const error = caught instanceof ApiError ? caught : unexpected(caught);
      if (error.code === 'idempotency_key_reused') attempt.current = null;
      // The parent has already moved on to other figures: this verdict is about the old ones.
      if (latest.current.inputKey !== current.inputKey) return undefined;
      setConfirmError(error);
      if (!RETRYABLE_CODES.has(error.code)) {
        skipPause.current = true;
        setRefreshTick((tick) => tick + 1);
      }
      return undefined;
    } finally {
      inFlight.current = false;
      setConfirming(false);
    }
  }, [state.status, state.forKey]);

  const retryPreview = useCallback(() => {
    skipPause.current = true;
    setRefreshTick((tick) => tick + 1);
  }, []);

  const preview: PreviewState<R> = {
    status: state.status,
    isCurrent: inputKey !== null && state.forKey === inputKey,
  };
  if (state.result !== undefined) preview.result = state.result;
  if (state.error !== undefined && state.status === 'error') preview.error = state.error;

  return confirmError
    ? { preview, canConfirm, confirm, retryPreview, confirming, confirmError }
    : { preview, canConfirm, confirm, retryPreview, confirming };
}
