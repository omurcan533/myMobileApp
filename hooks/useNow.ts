import { useEffect, useState } from 'react';
import { serverNow } from '../lib/serverTime';

/** Sunucu saatine göre akan "şimdi" (ms). */
export function useNow(intervalMs = 250, monotonicOffset: number | null = null) {
  const [now, setNow] = useState(() => ({server: serverNow(), monotonic: performance.now()}));
  useEffect(() => {
    const id = setInterval(() => setNow({server: serverNow(), monotonic: performance.now()}), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return monotonicOffset === null ? now.server : now.monotonic + monotonicOffset;
}
