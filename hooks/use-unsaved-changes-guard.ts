"use client";

import { useCallback, useEffect, useRef } from "react";

type UnsavedChangesGuardOptions = {
  active: boolean;
  onHistoryBack: () => void;
};

const GUARD_STATE_KEY = "__gwtxqUnsavedChangesGuard";

/**
 * Protects edits from refresh/close and browser back without silently saving.
 * A same-URL history entry lets us restore the editor before asking the user.
 */
export function useUnsavedChangesGuard({
  active,
  onHistoryBack,
}: UnsavedChangesGuardOptions) {
  const activeRef = useRef(active);
  const onHistoryBackRef = useRef(onHistoryBack);
  const armedRef = useRef(false);
  const bypassNextPopRef = useRef(false);
  const restoringGuardRef = useRef(false);
  const afterHistoryCleanupRef = useRef<(() => void) | null>(null);

  activeRef.current = active;
  onHistoryBackRef.current = onHistoryBack;

  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!activeRef.current) return;
      event.preventDefault();
      event.returnValue = "";
    };

    const handlePopState = () => {
      if (bypassNextPopRef.current) {
        bypassNextPopRef.current = false;
        const afterCleanup = afterHistoryCleanupRef.current;
        afterHistoryCleanupRef.current = null;
        afterCleanup?.();
        return;
      }

      if (restoringGuardRef.current) {
        restoringGuardRef.current = false;
        onHistoryBackRef.current();
        return;
      }

      if (!activeRef.current || !armedRef.current) return;
      restoringGuardRef.current = true;
      window.history.forward();
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    window.addEventListener("popstate", handlePopState);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      window.removeEventListener("popstate", handlePopState);
    };
  }, []);

  useEffect(() => {
    if (active && !armedRef.current) {
      const marker = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      window.history.pushState(
        {
          ...(window.history.state ?? {}),
          [GUARD_STATE_KEY]: marker,
        },
        "",
        window.location.href,
      );
      armedRef.current = true;
      return;
    }

    if (!active && armedRef.current) {
      armedRef.current = false;
      bypassNextPopRef.current = true;
      window.history.back();
    }
  }, [active]);

  const discardAndNavigate = useCallback((navigate: () => void) => {
    activeRef.current = false;
    if (!armedRef.current) {
      navigate();
      return;
    }
    armedRef.current = false;
    bypassNextPopRef.current = true;
    afterHistoryCleanupRef.current = navigate;
    window.history.back();
  }, []);

  const discardAndGoBack = useCallback(() => {
    activeRef.current = false;
    if (!armedRef.current) {
      window.history.back();
      return;
    }
    armedRef.current = false;
    bypassNextPopRef.current = true;
    window.history.go(-2);
  }, []);

  return { discardAndNavigate, discardAndGoBack };
}
