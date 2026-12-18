"use client";

import { useEffect, useRef } from "react";

/** Poll only while visible, and schedule the next request after the current one settles. */
export function useVisiblePolling(
  refresh: () => void | Promise<void>,
  intervalMs: number,
  { enabled = true, immediate = true, resetKey, getNextDelayMs }: { enabled?: boolean; immediate?: boolean; resetKey?: string | null; getNextDelayMs?: () => number } = {},
) {
  const refreshRef = useRef(refresh);
  const delayRef = useRef(getNextDelayMs);
  useEffect(() => { refreshRef.current = refresh; }, [refresh]);
  useEffect(() => { delayRef.current = getNextDelayMs; }, [getNextDelayMs]);

  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    let running = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let nextAt = Date.now() + (immediate ? 0 : intervalMs);

    const clearTimer = () => {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    };
    const schedule = () => {
      clearTimer();
      if (stopped || running || document.hidden) return;
      timer = setTimeout(run, Math.max(0, nextAt - Date.now()));
    };
    const run = async () => {
      if (stopped || running || document.hidden) return;
      running = true;
      try {
        await refreshRef.current();
      } catch (error) {
        console.error("Background refresh failed:", error);
      } finally {
        running = false;
        nextAt = Date.now() + (delayRef.current?.() ?? intervalMs);
        schedule();
      }
    };
    document.addEventListener("visibilitychange", schedule);
    schedule();
    return () => {
      stopped = true;
      clearTimer();
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [enabled, immediate, intervalMs, resetKey]);
}