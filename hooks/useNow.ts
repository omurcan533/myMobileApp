import { useEffect, useState } from 'react';
import { serverNow } from '../lib/serverTime';

/** Sunucu saatine göre akan "şimdi" (ms). */
export function useNow(intervalMs = 250, monotonicOffset: number | null = null, enabled = true) {
  const [now, setNow] = useState(() => ({server: serverNow(), monotonic: performance.now()}));
  useEffect(() => {
    if (!enabled) return;
    const id = setInterval(() => setNow({server: serverNow(), monotonic: performance.now()}), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs, enabled]);
  return monotonicOffset === null ? now.server : now.monotonic + monotonicOffset;
}
