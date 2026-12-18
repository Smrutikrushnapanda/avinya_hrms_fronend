"use client";

import { useEffect, useRef } from "react";
import { createMessageSocket } from "@/lib/socket";

/** REST snapshot on entry/reconnect, then coalesced socket invalidations only. */
export function useSocketRefresh(
  event: "attendance:changed" | "attendance:own-changed" | "wfh:activity-changed",
  refresh: (isCurrent: () => boolean) => void | Promise<void>,
  { enabled = true, resetKey, organizationId, minIntervalMs = 1000 }:
    { enabled?: boolean; resetKey?: string | null; organizationId?: string | null; minIntervalMs?: number } = {},
) {
  const refreshRef = useRef(refresh);
  useEffect(() => { refreshRef.current = refresh; }, [refresh]);

  useEffect(() => {
    if (!enabled) return;
    const token = localStorage.getItem("access_token");
    if (!token) return;
    const socket = createMessageSocket(token);
    let stopped = false;
    let running = false;
    let dirty = false;
    let lastStart = -Infinity;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let initialTimer: ReturnType<typeof setTimeout> | undefined;

    const clearTimers = () => {
      if (timer !== undefined) clearTimeout(timer);
      if (initialTimer !== undefined) clearTimeout(initialTimer);
      timer = undefined;
      initialTimer = undefined;
    };
    const schedule = () => {
      if (stopped || running || !dirty || document.hidden || timer !== undefined) return;
      timer = setTimeout(() => {
        timer = undefined;
        void run();
      }, Math.max(0, lastStart + minIntervalMs - Date.now()));
    };
    const run = async () => {
      if (stopped || running || document.hidden || !dirty) return;
      running = true;
      dirty = false;
      lastStart = Date.now();
      try {
        await refreshRef.current(() => !stopped);
      } catch (error) {
        console.error("Live view refresh failed:", error);
      } finally {
        running = false;
        schedule();
      }
    };
    const invalidate = () => {
      if (stopped) return;
      dirty = true;
      schedule();
    };
    const onEvent = (payload?: { organizationId?: string }) => {
      if (organizationId && payload?.organizationId !== organizationId) return;
      invalidate();
    };
    const onConnect = () => {
      if (initialTimer !== undefined) clearTimeout(initialTimer);
      initialTimer = undefined;
      // A reconnect must read a fresh snapshot to recover missed changes.
      invalidate();
    };
    const onVisibility = () => {
      if (document.hidden) {
        clearTimers();
        socket.disconnect();
        return;
      }
      if (socket.connected) {
        onConnect();
        return;
      }
      socket.connect();
      // Load even if WebSocket is unavailable (one shot, not polling).
      if (initialTimer === undefined) initialTimer = setTimeout(() => {
        initialTimer = undefined;
        invalidate();
      }, 1500);
    };
    socket.on(event, onEvent);
    socket.on("connect", onConnect);
    document.addEventListener("visibilitychange", onVisibility);
    onVisibility();
    return () => {
      stopped = true;
      clearTimers();
      socket.off(event, onEvent);
      socket.off("connect", onConnect);
      socket.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [enabled, event, resetKey, organizationId, minIntervalMs]);
}