import { expect, it, vi } from 'vitest';
import { shareReads } from './shareReads';

it('shares a read that is still running, and reads again after it ends', async () => {
  const share = shareReads<string>();
  const read = vi.fn(() => Promise.resolve('rows'));
  await expect(Promise.all([share('a', read), share('a', read)])).resolves.toEqual([
    'rows',
    'rows',
  ]);
  expect(read).toHaveBeenCalledTimes(1);
  await Promise.all([share('a', read), share('b', read)]);
  expect(read).toHaveBeenCalledTimes(3);
});

it('does not keep a failed read', async () => {
  const share = shareReads<string>();
  await expect(share('a', () => Promise.reject(new Error('closed')))).rejects.toThrow('closed');
  await expect(share('a', () => Promise.resolve('rows'))).resolves.toBe('rows');
});
