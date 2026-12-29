import { useEffect, useState } from 'react';

/** Seconds since this appeared, so a slow step does not look stuck. */
export function Elapsed() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const timer = window.setInterval(
      () => setSeconds(Math.floor((Date.now() - started) / 1_000)),
      1_000,
    );
    return () => window.clearInterval(timer);
  }, []);
  // Hidden from screen readers, which would announce every second.
  return (
    <span className="elapsed" aria-hidden="true">
      {seconds}s
    </span>
  );
}
