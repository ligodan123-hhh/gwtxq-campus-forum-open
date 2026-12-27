import { useCallback } from "react";
import { AppState } from "react-native";
import { useFocusEffect } from "@react-navigation/native";

/** One bounded refresh loop for the visible inbox/thread; stops on blur and background. */
export function useInboxRefresh(refresh: (reason: "focus" | "resume" | "interval") => void) {
  useFocusEffect(useCallback(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    let active = AppState.currentState === "active";
    const stop = () => { if (timer !== undefined) clearInterval(timer); timer = undefined; };
    const start = (reason: "focus" | "resume") => {
      stop();
      if (!active) return;
      refresh(reason);
      timer = setInterval(() => refresh("interval"), 15_000);
    };
    const subscription = AppState.addEventListener("change", status => {
      const wasActive = active;
      active = status === "active";
      if (!active) stop();
      else if (!wasActive) start("resume");
    });
    start("focus");
    return () => { stop(); subscription.remove(); };
  }, [refresh]));
}
