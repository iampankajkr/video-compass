import { useEffect, useState } from 'react';

const POLL_MS = 1_000;

/** Follows the player while the panel is visible. Null means unknown, for example during an ad. */
export function usePlayback(read: () => Promise<number | null>, enabled: boolean): number | null {
  const [currentMs, setCurrentMs] = useState<number | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const update = async () => {
      if (document.visibilityState !== 'visible') return;
      const value = await read();
      if (active) setCurrentMs(value);
    };
    void update();
    const timer = window.setInterval(() => void update(), POLL_MS);
    return () => {
      active = false;
      window.clearInterval(timer);
      setCurrentMs(null);
    };
  }, [enabled, read]);
  return currentMs;
}
