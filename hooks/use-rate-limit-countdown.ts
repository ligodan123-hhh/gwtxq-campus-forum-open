"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import type { ApiClientError } from "@/lib/api-client";

function compactHash(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function storageKey(scope: string, subject: string) {
  return `gwtxq-cooldown:${scope}:${compactHash(subject.trim().toLowerCase())}`;
}

export function useRateLimitCountdown(scope: string, subject: string) {
  const key = useMemo(() => storageKey(scope, subject), [scope, subject]);
  const [resetAt, setResetAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    try {
      const stored = Number(window.localStorage.getItem(key) ?? 0);
      setResetAt(Number.isFinite(stored) && stored > Date.now() ? stored : 0);
    } catch {
      setResetAt(0);
    }
  }, [key]);

  useEffect(() => {
    if (resetAt <= Date.now()) return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [resetAt]);

  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key !== key) return;
      const next = Number(event.newValue ?? 0);
      setResetAt(Number.isFinite(next) ? next : 0);
      setNow(Date.now());
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [key]);

  const start = useCallback((seconds: number, exactResetAt?: string, serverTime?: string) => {
    const parsed = exactResetAt ? Date.parse(exactResetAt) : Number.NaN;
    const parsedServerTime = serverTime ? Date.parse(serverTime) : Number.NaN;
    const serverDuration = Number.isFinite(parsed) && Number.isFinite(parsedServerTime)
      ? Math.max(0, parsed - parsedServerTime)
      : Number.NaN;
    let next = Number.isFinite(serverDuration)
      ? Date.now() + serverDuration
      : Number.isFinite(parsed)
        ? parsed
        : Date.now() + Math.max(0, seconds) * 1_000;
    try {
      const stored = Number(window.localStorage.getItem(key) ?? 0);
      if (!exactResetAt && stored > Date.now()) next = stored;
      window.localStorage.setItem(key, String(next));
    } catch {
      // A private browsing context may reject storage; the in-memory timer remains valid.
    }
    setResetAt(next);
    setNow(Date.now());
  }, [key]);

  const startFromError = useCallback((error: ApiClientError) => {
    const seconds = Number(error.details?.retryAfterSeconds ?? 0);
    const exactResetAt = typeof error.details?.resetAt === "string"
      ? error.details.resetAt
      : undefined;
    const serverTime = typeof error.details?.serverTime === "string"
      ? error.details.serverTime
      : undefined;
    if (seconds > 0 || exactResetAt) start(Math.max(1, seconds), exactResetAt, serverTime);
  }, [start]);

  const clear = useCallback(() => {
    setResetAt(0);
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Nothing else to clear.
    }
  }, [key]);

  const remainingSeconds = Math.max(0, Math.ceil((resetAt - now) / 1_000));
  return { remainingSeconds, resetAt, start, startFromError, clear };
}
