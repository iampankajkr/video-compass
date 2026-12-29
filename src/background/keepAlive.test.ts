import { afterEach, expect, it, vi } from 'vitest';
import { keepAlive } from './keepAlive';

afterEach(() => vi.useRealTimers());

it('pings while work is pending and stops when it fails', async () => {
  vi.useFakeTimers();
  const ping = vi.fn();
  let fail!: (error: Error) => void;
  const result = keepAlive(() => new Promise((_resolve, reject) => (fail = reject)), ping);
  await vi.advanceTimersByTimeAsync(65_000);
  expect(ping).toHaveBeenCalledTimes(3);
  fail(new Error('stopped'));
  await expect(result).rejects.toThrow('stopped');
  await vi.advanceTimersByTimeAsync(60_000);
  expect(ping).toHaveBeenCalledTimes(3);
});
