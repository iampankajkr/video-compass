import { useEffect, useState } from 'react';

/** Lyrics move quickly, so they need to know the time more often than a chapter list does. */
export const POLL_MS = { normal: 1_000, lyrics: 250 };

/** Follows the player while the panel is visible. Null means unknown, for example during an ad. */
export function usePlayback(
  read: () => Promise<number | null>,
  enabled: boolean,
  pollMs: number = POLL_MS.normal,
): number | null {
  const [currentMs, setCurrentMs] = useState<number | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let reading = false;
    const update = async () => {
      if (reading || document.visibilityState !== 'visible') return;
      reading = true;
      try {
        const value = await read();
        if (active) setCurrentMs(value);
      } catch {
        if (active) setCurrentMs(null);
      } finally {
        reading = false;
      }
    };
    void update();
    const timer = window.setInterval(() => void update(), pollMs);
    return () => {
      active = false;
      window.clearInterval(timer);
      setCurrentMs(null);
    };
  }, [enabled, pollMs, read]);
  return currentMs;
}
