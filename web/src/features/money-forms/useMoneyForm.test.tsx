import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { useMoneyForm } from './useMoneyForm';

type Input = { amount: number };

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const settle = () => act(async () => vi.advanceTimersByTimeAsync(300));

type PreviewFn = (input: Input) => Promise<unknown>;
type CommitFn = (input: Input, key: string) => Promise<unknown>;

function setup(
  initial: Input | null,
  overrides: { preview?: Mock<PreviewFn>; commit?: Mock<CommitFn> } = {},
) {
  const preview = overrides.preview ?? vi.fn<PreviewFn>(async (input) => ({ echoed: input.amount }));
  const commit = overrides.commit ?? vi.fn<CommitFn>(async (input) => ({ recorded: input.amount }));
  const hook = renderHook(({ input }: { input: Input | null }) => useMoneyForm({ input, preview, commit }), {
    initialProps: { input: initial },
  });
  return { ...hook, preview, commit };
}

describe('useMoneyForm', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('previews a valid input after the pause', async () => {
    const { result, preview } = setup({ amount: 100 });
    expect(preview).not.toHaveBeenCalled();
    expect(result.current.preview.status).toBe('loading');
    await act(async () => vi.advanceTimersByTimeAsync(299));
    expect(preview).not.toHaveBeenCalled();
    await act(async () => vi.advanceTimersByTimeAsync(1));
    expect(preview).toHaveBeenCalledWith({ amount: 100 });
    expect(result.current.preview).toEqual({ status: 'ready', result: { echoed: 100 }, isCurrent: true });
  });

  it('does not preview an invalid input', async () => {
    const { result, preview } = setup(null);
    await settle();
    expect(preview).not.toHaveBeenCalled();
    expect(result.current.preview.status).toBe('idle');
    expect(result.current.canConfirm).toBe(false);
  });

  it('drops the answer to an older preview', async () => {
    const first = deferred<{ echoed: number }>();
    const preview = vi.fn<PreviewFn>((input) =>
      input.amount === 100 ? first.promise : Promise.resolve({ echoed: input.amount }),
    );
    const { result, rerender } = setup({ amount: 100 }, { preview });
    await settle();
    rerender({ input: { amount: 200 } });
    await settle();
    expect(result.current.preview.result).toEqual({ echoed: 200 });
    await act(async () => first.resolve({ echoed: 100 }));
    expect(result.current.preview.result).toEqual({ echoed: 200 });
    expect(result.current.canConfirm).toBe(true);
  });

  it('confirm is disabled until the preview matches the inputs', async () => {
    const { result, rerender } = setup({ amount: 100 });
    expect(result.current.canConfirm).toBe(false);
    await settle();
    expect(result.current.canConfirm).toBe(true);
    rerender({ input: { amount: 150 } });
    expect(result.current.canConfirm).toBe(false);
    expect(result.current.preview.result).toEqual({ echoed: 100 });
    await settle();
    expect(result.current.canConfirm).toBe(true);
    rerender({ input: null });
    expect(result.current.canConfirm).toBe(false);
  });

  it('a refused preview keeps confirm disabled and exposes the error', async () => {
    const error = new ApiError(409, 'cap_exceeded', 'cap_exceeded');
    const { result } = setup(
      { amount: 100 },
      { preview: vi.fn<PreviewFn>(async () => Promise.reject(error)) },
    );
    await settle();
    expect(result.current.preview).toEqual({ status: 'error', error, isCurrent: true });
    expect(result.current.canConfirm).toBe(false);
  });

  it('confirm sends the real request with an Idempotency-Key', async () => {
    const { result, commit } = setup({ amount: 100 });
    await settle();
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.confirm();
    });
    expect(commit).toHaveBeenCalledTimes(1);
    expect(commit).toHaveBeenCalledWith({ amount: 100 }, expect.stringMatching(/^[0-9a-f-]{36}$/));
    expect(outcome).toEqual({ recorded: 100 });
  });

  it('retrying after a network error reuses the same Idempotency-Key', async () => {
    const commit = vi
      .fn<CommitFn>()
      .mockRejectedValueOnce(new ApiError(0, 'network', 'down'))
      .mockResolvedValueOnce({ recorded: 100 });
    const { result } = setup({ amount: 100 }, { commit });
    await settle();
    await act(async () => {
      await result.current.confirm();
    });
    expect(result.current.confirmError?.code).toBe('network');
    await act(async () => {
      await result.current.confirm();
    });
    expect(commit).toHaveBeenCalledTimes(2);
    expect(commit.mock.calls[1]?.[1]).toBe(commit.mock.calls[0]?.[1]);
    expect(result.current.confirmError).toBeUndefined();
  });

  it('changing the input makes a new key', async () => {
    const commit = vi.fn<CommitFn>().mockRejectedValue(new ApiError(0, 'network', 'down'));
    const { result, rerender } = setup({ amount: 100 }, { commit });
    await settle();
    await act(async () => {
      await result.current.confirm();
    });
    rerender({ input: { amount: 200 } });
    await settle();
    await act(async () => {
      await result.current.confirm();
    });
    expect(commit.mock.calls[1]?.[1]).not.toBe(commit.mock.calls[0]?.[1]);
  });

  it('a rule failure on confirm shows the translated error and refreshes the preview', async () => {
    const commit = vi.fn<CommitFn>().mockRejectedValue(new ApiError(409, 'cap_exceeded', 'cap_exceeded'));
    const preview = vi
      .fn<PreviewFn>()
      .mockResolvedValueOnce({ echoed: 100 })
      .mockRejectedValueOnce(new ApiError(409, 'cap_exceeded', 'cap_exceeded'));
    const { result } = setup({ amount: 100 }, { commit, preview });
    await settle();
    await act(async () => {
      await result.current.confirm();
    });
    expect(result.current.confirmError?.code).toBe('cap_exceeded');
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(preview).toHaveBeenCalledTimes(2);
    expect(result.current.preview.status).toBe('error');
    expect(result.current.canConfirm).toBe(false);
  });

  it('a network failure on confirm does not refresh the preview', async () => {
    const commit = vi.fn<CommitFn>().mockRejectedValue(new ApiError(0, 'network', 'down'));
    const { result, preview } = setup({ amount: 100 }, { commit });
    await settle();
    await act(async () => {
      await result.current.confirm();
    });
    await settle();
    expect(preview).toHaveBeenCalledTimes(1);
    expect(result.current.canConfirm).toBe(true);
  });

  it('a second confirm while one is pending sends nothing', async () => {
    const pending = deferred<{ recorded: number }>();
    const commit = vi.fn<CommitFn>(() => pending.promise);
    const { result } = setup({ amount: 100 }, { commit });
    await settle();
    let first!: Promise<unknown>;
    act(() => {
      first = result.current.confirm();
    });
    expect(result.current.confirming).toBe(true);
    expect(result.current.canConfirm).toBe(false);
    await act(async () => {
      await result.current.confirm();
    });
    expect(commit).toHaveBeenCalledTimes(1);
    await act(async () => {
      pending.resolve({ recorded: 100 });
      await first;
    });
    expect(result.current.confirming).toBe(false);
  });

  it('a failure while making the key is shown, not swallowed', async () => {
    const { result, commit } = setup({ amount: 100 });
    await settle();
    vi.stubGlobal('crypto', {
      getRandomValues: () => {
        throw new Error('no entropy');
      },
    });
    try {
      await act(async () => {
        await result.current.confirm();
      });
    } finally {
      vi.unstubAllGlobals();
    }
    expect(commit).not.toHaveBeenCalled();
    expect(result.current.confirmError?.code).toBe('unknown');
    expect(result.current.confirming).toBe(false);
  });

  it('a late confirm failure is not attached to a newer input', async () => {
    const pending = deferred<{ recorded: number }>();
    const commit = vi.fn<CommitFn>(() => pending.promise);
    const { result, rerender } = setup({ amount: 100 }, { commit });
    await settle();
    let first!: Promise<unknown>;
    act(() => {
      first = result.current.confirm();
    });
    rerender({ input: { amount: 200 } });
    await act(async () => {
      pending.reject(new ApiError(409, 'cap_exceeded', 'cap_exceeded'));
      await first;
    });
    expect(result.current.confirmError).toBeUndefined();
  });

  it('retryPreview runs the dry run again for the same input', async () => {
    const preview = vi
      .fn<PreviewFn>()
      .mockRejectedValueOnce(new ApiError(0, 'network', 'down'))
      .mockResolvedValueOnce({ echoed: 100 });
    const { result } = setup({ amount: 100 }, { preview });
    await settle();
    expect(result.current.preview.status).toBe('error');
    act(() => result.current.retryPreview());
    expect(result.current.preview.status).toBe('loading');
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(result.current.preview.status).toBe('ready');
    expect(result.current.canConfirm).toBe(true);
  });
});
