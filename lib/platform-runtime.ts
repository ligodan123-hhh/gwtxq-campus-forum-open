export const PLATFORM_RUNTIME_MODES = [
  "normal",
  "maintenance",
  "read_only",
] as const;

export type PlatformRuntimeMode = (typeof PLATFORM_RUNTIME_MODES)[number];

export type PlatformRuntimeActor = {
  id: string;
  nickname: string;
};

export type PlatformRuntimeViewModel = {
  mode: PlatformRuntimeMode;
  statusLabel: string;
  reason: string;
  announcement: string;
  expectedRecoveryAt: string | null;
  version: number;
  updatedAt: string;
  updatedBy: PlatformRuntimeActor | null;
  affectedFeatures: string[];
};

export type PlatformRuntimePublicState = Pick<
  PlatformRuntimeViewModel,
  | "mode"
  | "statusLabel"
  | "announcement"
  | "expectedRecoveryAt"
  | "updatedAt"
  | "affectedFeatures"
>;

export type PlatformRuntimeHistoryItem = {
  id: string;
  action: "platform_runtime.updated" | "platform_runtime.rolled_back";
  actor: PlatformRuntimeActor;
  reason: string;
  beforeMode: PlatformRuntimeMode;
  afterMode: PlatformRuntimeMode;
  beforeReason: string;
  afterReason: string;
  beforeAnnouncement: string;
  afterAnnouncement: string;
  beforeExpectedRecoveryAt: string | null;
  afterExpectedRecoveryAt: string | null;
  createdAt: string;
};

export type PlatformRuntimeAdminResponse = {
  state: PlatformRuntimeViewModel;
  history: PlatformRuntimeHistoryItem[];
  registration: {
    mode: "open" | "closed";
    open: boolean;
  };
};

export const platformRuntimeModeLabels: Record<
  PlatformRuntimeMode,
  string
> = {
  normal: "正常运行",
  maintenance: "维护模式",
  read_only: "只读模式",
};

export function affectedFeaturesForMode(mode: PlatformRuntimeMode) {
  if (mode === "maintenance") {
    return ["社区页面访问", "公开内容读取", "普通业务写入", "协作与消息"];
  }
  if (mode === "read_only") {
    return ["内容发布与互动", "消息发送", "资料与资源管理", "协作状态变更"];
  }
  return [];
}
