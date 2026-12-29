const PING_MS = 20_000;

/**
 * Chrome stops an extension's service worker when a fetch takes more than 30 seconds to answer,
 * which a slow model can. Calling any extension API resets that timer.
 */
export async function keepAlive<T>(
  work: () => Promise<T>,
  ping: () => unknown,
  intervalMs = PING_MS,
): Promise<T> {
  const timer = setInterval(() => void ping(), intervalMs);
  try {
    return await work();
  } finally {
    clearInterval(timer);
  }
}
