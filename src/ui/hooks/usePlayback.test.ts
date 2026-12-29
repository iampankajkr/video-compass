import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { usePlayback } from './usePlayback';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it('keeps following the video after one reading fails', async () => {
  const read = vi
    .fn<() => Promise<number | null>>()
    .mockResolvedValueOnce(1_000)
    .mockRejectedValueOnce(new Error('The page is reloading.'))
    .mockResolvedValue(3_000);
  const { result } = renderHook(() => usePlayback(read, true, 250));
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(result.current).toBe(1_000);
  await act(() => vi.advanceTimersByTimeAsync(250));
  expect(result.current).toBeNull();
  await act(() => vi.advanceTimersByTimeAsync(250));
  expect(result.current).toBe(3_000);
});
