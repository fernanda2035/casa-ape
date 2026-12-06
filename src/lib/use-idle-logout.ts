import { useCallback, useEffect, useRef, useState } from 'react';

/** Activity that keeps the session open. scroll does not bubble, so it is heard in the capture phase. */
export const activityEvents = ['pointerdown', 'keydown', 'touchstart', 'wheel', 'scroll'] as const;
export const IDLE_LIMIT_MS = 15 * 60 * 1000;
export const IDLE_WARNING_MS = 60 * 1000;

/**
 * Signs out after `limitMs` without activity. `warningMs` before that, `warning` turns true so the screen
 * can offer "Continuar conectado" (`stay`). Any activity also restarts the count and hides the warning.
 */
export function useIdleLogout(onTimeout: () => void, limitMs = IDLE_LIMIT_MS, warningMs = IDLE_WARNING_MS) {
  const [warning, setWarning] = useState(false);
  const timers = useRef<{ warn: number; end: number }>({ warn: 0, end: 0 });
  const latest = useRef(onTimeout);
  useEffect(() => { latest.current = onTimeout; }, [onTimeout]);

  const stay = useCallback(() => {
    window.clearTimeout(timers.current.warn); window.clearTimeout(timers.current.end);
    setWarning(false);
    timers.current.warn = window.setTimeout(() => setWarning(true), Math.max(0, limitMs - warningMs));
    timers.current.end = window.setTimeout(() => { setWarning(false); latest.current(); }, limitMs);
  }, [limitMs, warningMs]);

  useEffect(() => {
    const options = { passive: true, capture: true } as const;
    activityEvents.forEach((event) => window.addEventListener(event, stay, options));
    stay();
    const current = timers.current;
    return () => {
      window.clearTimeout(current.warn); window.clearTimeout(current.end);
      activityEvents.forEach((event) => window.removeEventListener(event, stay, options));
    };
  }, [stay]);

  return { warning, stay };
}
