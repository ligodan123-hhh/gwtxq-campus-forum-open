import { useCallback, useEffect, useState } from "react";
import { dataRequestsApi } from "@/api/endpoints";
import type { AccountDataStatus } from "@/api/account-data-types";
import { useSessionOperation } from "@/auth/use-session-operation";

export function useAccountDataStatus() {
  const operation = useSessionOperation();
  const [status, setStatus] = useState<AccountDataStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    if (!operation.isCurrent()) return;
    setLoading(true);
    try {
      const value = await dataRequestsApi.status();
      if (operation.isCurrent()) { setStatus(value); setError(null); }
    } catch (cause) {
      if (operation.isCurrent()) setError(cause instanceof Error ? cause.message : "读取状态失败，请重试");
    } finally {
      if (operation.isCurrent()) setLoading(false);
    }
  }, [operation]);
  useEffect(() => { void reload(); }, [reload]);
  return { status, loading, error, reload, operation };
}
