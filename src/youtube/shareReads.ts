/**
 * Two reads at once would both open YouTube's transcript panel, and the second would leave it open.
 * So a read that is still running is shared with everyone who asks for the same thing.
 */
export function shareReads<Result>() {
  const running = new Map<string, Promise<Result>>();
  return (key: string, read: () => Promise<Result>): Promise<Result> => {
    const current = running.get(key);
    if (current) return current;
    const started = read().finally(() => running.delete(key));
    running.set(key, started);
    return started;
  };
}
