import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { mockApi } from '../../test/mockApi';
import { request } from '../api/client';
import { useAction } from './useAction';

describe('useAction', () => {
  it('pending is true during the call', async () => {
    mockApi({ 'POST /api/v1/x': { body: { ok: true }, delayMs: 30 } });
    const { result } = renderHook(() => useAction(() => request('POST', '/x')));
    let promise: Promise<unknown> | undefined;
    act(() => {
      promise = result.current.run();
    });
    expect(result.current.pending).toBe(true);
    await expect(promise).resolves.toEqual({ ok: true });
    await waitFor(() => expect(result.current.pending).toBe(false));
  });

  it('a second run while pending is ignored', async () => {
    const api = mockApi({ 'POST /api/v1/x': { body: {}, delayMs: 30 } });
    const { result } = renderHook(() => useAction(() => request('POST', '/x')));
    let second: Promise<unknown> | undefined;
    act(() => {
      void result.current.run();
      second = result.current.run();
    });
    await expect(second).resolves.toBeUndefined();
    await waitFor(() => expect(result.current.pending).toBe(false));
    expect(api.calls).toHaveLength(1);
  });

  it('the error is exposed and reset clears it', async () => {
    mockApi({ 'POST /api/v1/x': { status: 409, body: { error: { code: 'conflict', message: 'm' } } } });
    const { result } = renderHook(() => useAction(() => request('POST', '/x')));
    let outcome: unknown = 'unset';
    await act(async () => {
      outcome = await result.current.run();
    });
    expect(outcome).toBeUndefined();
    expect(result.current.error).toMatchObject({ code: 'conflict', status: 409 });
    act(() => result.current.reset());
    expect(result.current.error).toBeUndefined();
  });

  it('passes its arguments to the action', async () => {
    const { result } = renderHook(() => useAction(async (a: number, b: number) => a + b));
    let sum: number | undefined;
    await act(async () => {
      sum = await result.current.run(2, 3);
    });
    expect(sum).toBe(5);
  });
});
