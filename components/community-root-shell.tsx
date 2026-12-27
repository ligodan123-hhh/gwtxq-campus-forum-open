import type { ReactNode } from "react";

import { PerformanceTelemetry } from "@/components/performance-telemetry";
import { PlatformRuntimeProvider } from "@/components/platform-runtime-provider";
import { CommunityProvider } from "@/components/server-state-provider";
import { SiteShell } from "@/components/site-shell";
import { ThemeProvider } from "@/components/theme-provider";
import type { PlatformRuntimePublicState } from "@/lib/platform-runtime";

export function CommunityRootShell({
  children,
  databaseEnabled,
  authenticated,
  initialPlatformRuntime,
}: {
  children: ReactNode;
  databaseEnabled: boolean;
  authenticated: boolean;
  initialPlatformRuntime?: PlatformRuntimePublicState;
}) {
  return (
    <CommunityProvider
      enabled={databaseEnabled}
      bootstrapEnabled={authenticated}
    >
      <PlatformRuntimeProvider
        enabled={authenticated}
        initialState={initialPlatformRuntime}
      >
        <ThemeProvider>
          <PerformanceTelemetry enabled={authenticated} />
          <SiteShell serverAuthenticated={authenticated}>{children}</SiteShell>
        </ThemeProvider>
      </PlatformRuntimeProvider>
    </CommunityProvider>
  );
}
