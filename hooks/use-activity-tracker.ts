"use client";

import { useEffect, useRef } from "react";

import { useDatabaseBackend } from "@/components/server-state-provider";
import { apiRequest } from "@/lib/api-client";

const LOCK_KEY = "gdufs-activity-lock-v1";
const HEARTBEAT_MS = 60_000;
const IDLE_MS = 5 * 60_000;
/** Event the mock store root listens for to record active time in local/mock mode. */
export const MOCK_ACTIVITY_EVENT = "gdufs-record-active-time";

export function useActivityTracker(enabled = true) {
  const databaseBackend = useDatabaseBackend();
  const lastInteractionRef = useRef(Date.now());
  const tabIdRef = useRef("");

  useEffect(() => {
    if (!enabled) return;
    tabIdRef.current = crypto.randomUUID();
    const markActive = () => { lastInteractionRef.current = Date.now(); };
    const events: (keyof WindowEventMap)[] = ["pointerdown", "keydown", "touchstart", "scroll"];
    events.forEach((event) => window.addEventListener(event, markActive, { passive: true }));

    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible" || Date.now() - lastInteractionRef.current > IDLE_MS) return;
      // In mock/local mode the viewer id lives in the mock store; a stable local
      // id is enough for the single-tab lock. The heavy store itself records the
      // active seconds via MOCK_ACTIVITY_EVENT so this hook stays mock-free.
      const userId = databaseBackend ? "server-session" : "local-viewer";
      const now = Date.now();
      try {
        const raw = localStorage.getItem(LOCK_KEY);
        const lock = raw ? JSON.parse(raw) as { tabId?: string; userId?: string; expiresAt?: number } : null;
        if (lock?.expiresAt && lock.expiresAt > now && (lock.tabId !== tabIdRef.current || lock.userId !== userId)) return;
        localStorage.setItem(LOCK_KEY, JSON.stringify({ tabId: tabIdRef.current, userId, expiresAt: now + HEARTBEAT_MS + 15_000 }));
      } catch {
        // Activity can still be counted when lock storage is unavailable.
      }
      if (databaseBackend) void apiRequest("/api/me/activity", { method: "POST", body: JSON.stringify({ activeSeconds: 60 }) }).catch(() => undefined);
      else window.dispatchEvent(new CustomEvent(MOCK_ACTIVITY_EVENT, { detail: { seconds: 60 } }));
    }, HEARTBEAT_MS);

    return () => {
      window.clearInterval(timer);
      events.forEach((event) => window.removeEventListener(event, markActive));
      try {
        const raw = localStorage.getItem(LOCK_KEY);
        const lock = raw ? JSON.parse(raw) as { tabId?: string } : null;
        if (lock?.tabId === tabIdRef.current) localStorage.removeItem(LOCK_KEY);
      } catch {
        // Ignore browsers with storage disabled.
      }
    };
  }, [databaseBackend, enabled]);
}
