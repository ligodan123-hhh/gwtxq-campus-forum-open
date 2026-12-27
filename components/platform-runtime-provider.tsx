"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  type ReactNode,
} from "react";
import { useQuery } from "@tanstack/react-query";

import { useDatabaseBackend } from "@/components/server-state-provider";
import { apiRequest } from "@/lib/api-client";
import type { PlatformRuntimePublicState } from "@/lib/platform-runtime";

type PlatformRuntimeContextValue = {
  state: PlatformRuntimePublicState;
  readOnly: boolean;
  writeDisabledReason: string;
};

const normalState: PlatformRuntimePublicState = {
  mode: "normal",
  statusLabel: "正常运行",
  announcement: "",
  expectedRecoveryAt: null,
  updatedAt: new Date(0).toISOString(),
  affectedFeatures: [],
};

const PlatformRuntimeContext =
  createContext<PlatformRuntimeContextValue | null>(null);

export const platformRuntimeQueryKey = ["app", "runtime"] as const;

export function PlatformRuntimeProvider({
  children,
  enabled = true,
  initialState,
}: {
  children: ReactNode;
  enabled?: boolean;
  initialState?: PlatformRuntimePublicState;
}) {
  const databaseBackend = useDatabaseBackend();
  const query = useQuery({
    queryKey: platformRuntimeQueryKey,
    queryFn: () =>
      apiRequest<PlatformRuntimePublicState>("/api/app/runtime"),
    enabled: databaseBackend && enabled,
    initialData: initialState,
    initialDataUpdatedAt: initialState ? Date.now() : undefined,
    staleTime: 5_000,
    refetchInterval: 15_000,
    refetchOnWindowFocus: true,
  });
  const state = databaseBackend && enabled ? query.data ?? normalState : normalState;
  const value = useMemo<PlatformRuntimeContextValue>(
    () => ({
      state,
      readOnly: state.mode === "read_only",
      writeDisabledReason:
        state.mode === "read_only"
          ? state.announcement ||
            "平台当前为只读模式，你仍可浏览，暂时不能提交修改。"
          : "",
    }),
    [state],
  );

  useEffect(() => {
    document.documentElement.dataset.platformMode = state.mode;
    return () => {
      delete document.documentElement.dataset.platformMode;
    };
  }, [state.mode]);

  return (
    <PlatformRuntimeContext.Provider value={value}>
      {children}
    </PlatformRuntimeContext.Provider>
  );
}

export function usePlatformRuntime() {
  const value = useContext(PlatformRuntimeContext);
  if (!value) {
    throw new Error(
      "usePlatformRuntime 必须在 PlatformRuntimeProvider 内使用。",
    );
  }
  return value;
}
