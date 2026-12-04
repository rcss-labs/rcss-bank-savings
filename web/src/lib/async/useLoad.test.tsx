import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/errors';
import { useLoad } from './useLoad';

const later = <T,>(value: T, ms: number) => new Promise<T>((resolve) => setTimeout(() => resolve(value), ms));

describe('useLoad', () => {
  it('goes loading → ready', async () => {
    const { result } = renderHook(() => useLoad(async () => 'data', []));
    expect(result.current.status).toBe('loading');
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.data).toBe('data');
  });

  it('goes loading → error', async () => {
    const failure = new ApiError(500, 'internal', 'boom');
    const { result } = renderHook(() =>
      useLoad(async () => {
        throw failure;
      }, []),
    );
    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.error).toBe(failure);
  });

  it('refetches when deps change and drops the stale answer', async () => {
    const { result, rerender } = renderHook(
      ({ id }) => useLoad(() => later(`plan ${id}`, id === 1 ? 80 : 5), [id]),
      {
        initialProps: { id: 1 },
      },
    );
    rerender({ id: 2 });
    await waitFor(() => expect(result.current.data).toBe('plan 2'));
    await new Promise((resolve) => setTimeout(resolve, 120));
    expect(result.current.data).toBe('plan 2');
    expect(result.current.status).toBe('ready');
  });

  it('reload keeps the data while loading', async () => {
    let n = 0;
    const { result } = renderHook(() => useLoad(() => later(++n, 20), []));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    act(() => result.current.reload());
    expect(result.current.status).toBe('loading');
    expect(result.current.data).toBe(1);
    await waitFor(() => expect(result.current.data).toBe(2));
    expect(result.current.status).toBe('ready');
  });

  it('aborts on unmount', async () => {
    const signals: AbortSignal[] = [];
    const { unmount } = renderHook(() =>
      useLoad((signal) => {
        signals.push(signal);
        return new Promise<string>(() => {});
      }, []),
    );
    expect(signals[0]?.aborted).toBe(false);
    unmount();
    expect(signals[0]?.aborted).toBe(true);
  });

  it('aborts the previous request when deps change', () => {
    const signals: AbortSignal[] = [];
    const load = vi.fn((signal: AbortSignal) => {
      signals.push(signal);
      return new Promise<string>(() => {});
    });
    const { rerender } = renderHook(({ id }) => useLoad(load, [id]), { initialProps: { id: 1 } });
    rerender({ id: 2 });
    expect(signals[0]?.aborted).toBe(true);
    expect(signals[1]?.aborted).toBe(false);
  });
});
