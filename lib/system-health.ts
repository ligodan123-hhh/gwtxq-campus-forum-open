export type SystemHealthStatus = "healthy" | "degraded" | "unconfigured";

export type SystemHealthItem = {
  key: string;
  label: string;
  status: SystemHealthStatus;
  summary: string;
  checkedAt: string;
};

export type SystemHealthViewModel = {
  overall: SystemHealthStatus;
  items: SystemHealthItem[];
  note: string;
  registrationOpen?: boolean;
  monitor?: import("@/lib/server/site-monitor-status").SiteMonitorState;
  rateLimits?: {
    verificationResendIntervalSeconds: number;
    activeTemporaryRestrictions: number;
    recent429Total24h: number;
    policies: Array<{
      id: string;
      label: string;
      limit: number;
      windowSeconds: number;
    }>;
    recent429ByPolicy: Array<{
      id: string;
      label: string;
      count: number;
    }>;
  };
  operations?: AdminOperationalSnapshot;
};

// Existing browser bundles index these four values directly. Keep the wire
// contract stable; additional availability detail belongs in optional fields.
export type AdminOperationalState = "healthy" | "attention" | "failed" | "unavailable";

export type AdminOperationalAvailabilityReason = "not-configured" | "unit-not-found" | "read-unavailable";

export type AdminOperationalSnapshot = {
  capturedAt: string;
  environment: "Production" | "Staging" | "Local" | "Local QA" | "Development" | "Unknown";
  release: string;
  uptimeSeconds: number;
  host: {
    cpuUsagePercent: number | null;
    loadAverage: number[];
    memoryUsedBytes: number;
    memoryTotalBytes: number;
    swapUsedBytes: number | null;
    swapTotalBytes: number | null;
    diskUsedBytes: number | null;
    diskTotalBytes: number | null;
    diskAvailableBytes: number | null;
  };
  services: Array<{
    key: string;
    label: string;
    state: AdminOperationalState;
    availabilityReason?: AdminOperationalAvailabilityReason;
    detail: string;
  }>;
  timers: Array<{
    key: string;
    label: string;
    state: AdminOperationalState;
    availabilityReason?: AdminOperationalAvailabilityReason;
    detail?: string;
    nextRunAt: string | null;
    lastRunAt: string | null;
  }>;
  data: {
    databaseSizeBytes: number | null;
    tables: Array<{ name: string; rows: number; sizeBytes: number }>;
    mediaAssets: number;
    mediaDerivatives: number;
    mediaSourceBytes: number;
    backup: { state: AdminOperationalState; availabilityReason?: AdminOperationalAvailabilityReason; completedAt: string | null; detail?: string };
    restoreVerification: { state: AdminOperationalState; verifiedAt: string | null };
  };
};
