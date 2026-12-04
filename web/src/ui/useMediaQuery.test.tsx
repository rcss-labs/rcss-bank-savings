import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { setViewport } from '@/test/viewport';
import { useMediaQuery } from './useMediaQuery';

describe('useMediaQuery', () => {
  it('reports the current match and follows changes', () => {
    const { result } = renderHook(() => useMediaQuery('(min-width: 720px)'));
    expect(result.current).toBe(true);
    act(() => setViewport('phone'));
    expect(result.current).toBe(false);
  });
});
