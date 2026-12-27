import { useLayoutEffect, useMemo, useRef } from "react";

import { useAuth } from "./auth-context";
import { getCachedToken } from "./token-store";

/** Bind a multi-step write to the session and screen that rendered its callback. */
export function useSessionOperation(operationScope?: string) {
  const { session, sessionEpoch } = useAuth();
  const userId = session?.user.id;
  // Capture now, before an OS picker or local file read can outlive this screen.
  const token = getCachedToken();
  const scope = useMemo(() => ({ active: false }), [userId, sessionEpoch, token, operationScope]);
  const currentScope = useRef(scope);
  currentScope.current = scope;

  useLayoutEffect(() => {
    scope.active = true;
    return () => { scope.active = false; };
  }, [scope]);

  return useMemo(() => {
    const isCurrent = () => Boolean(
      userId && token && scope.active && currentScope.current === scope && getCachedToken() === token,
    );
    return {
      isCurrent,
      check() {
        if (!isCurrent()) throw new Error("当前操作所属的登录会话已结束。");
      },
    };
  }, [scope, token, userId]);
}
