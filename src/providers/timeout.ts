/** Aborts with a TimeoutError unless `touch` is called at least once per period. */
export function createIdleTimeout(idleMs: number, outer?: AbortSignal) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const touch = () => {
    clearTimeout(timer);
    timer = setTimeout(
      () => controller.abort(new DOMException('No reply in time.', 'TimeoutError')),
      idleMs,
    );
  };
  touch();
  return {
    signal: outer ? AbortSignal.any([outer, controller.signal]) : controller.signal,
    touch,
    stop: () => clearTimeout(timer),
  };
}

export function sleep(milliseconds: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const stop = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', stop);
      resolve();
    }, milliseconds);
    signal?.addEventListener('abort', stop, { once: true });
  });
}
