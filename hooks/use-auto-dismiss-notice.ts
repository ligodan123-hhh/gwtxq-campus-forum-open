"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export function useAutoDismissNotice(duration = 3000) {
  const [notice, setNoticeState] = useState("");
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setNotice = useCallback(
    (message: string) => {
      setNoticeState(message);
      if (timerRef.current) clearTimeout(timerRef.current);
      if (message) {
        timerRef.current = setTimeout(() => setNoticeState(""), duration);
      }
    },
    [duration],
  );

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  return [notice, setNotice] as const;
}
