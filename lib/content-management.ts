export type ManagedContentType =
  | "daily"
  | "circle"
  | "market"
  | "errand"
  | "skills"
  | "buddy"
  | "lost"
  | "treehole";

export type ManagedContentStatusGroup =
  | "draft"
  | "scheduled"
  | "review"
  | "active"
  | "stopped"
  | "completed";

export type ManagedContentStatus = {
  key: string;
  label: string;
  group: ManagedContentStatusGroup;
};

export type ManagedContentAction = {
  id: "stop" | "restore" | "close" | "cancel_schedule" | "publish_now";
  label: string;
  targetStatus?: string;
  targetPublicationState?: "scheduled" | "published" | "stopped";
  tone?: "default" | "danger";
};

export type ManagedContentViewModel = {
  id: string;
  type: ManagedContentType;
  typeLabel: string;
  title: string;
  summary: string;
  sourceName: string;
  sourceHref?: string;
  sourceAvatarUrl?: string | null;
  detailHref: string;
  editHref: string;
  createdAt: string;
  updatedAt: string;
  scheduledAt?: string | null;
  auditStatus?: "pending" | "approved" | "rejected" | "hidden";
  status: ManagedContentStatus;
  stats: {
    likes: number;
    comments: number;
    saves: number;
  };
  relatedTaskCount: number;
  canEdit: boolean;
  editBlockedReason?: string;
  statusActions: ManagedContentAction[];
  moderation?: {
    hidden: boolean;
    actionId: string;
    reason: string;
    appealEligible: boolean;
    appealDeadline: string | null;
  };
};

export type ManagedContentFilter = {
  query: string;
  type: "all" | ManagedContentType;
  status: "all" | ManagedContentStatusGroup;
};

export type EditableContentField =
  | "title"
  | "body"
  | "tags"
  | "media"
  | "price"
  | "originalPrice"
  | "condition"
  | "category"
  | "location"
  | "campusPlaceId"
  | "locationNote"
  | "taskType"
  | "reward"
  | "start"
  | "end"
  | "deadline"
  | "urgency"
  | "serviceType"
  | "serviceMode"
  | "availableTime"
  | "buddyType"
  | "time"
  | "startsAt"
  | "endsAt"
  | "budget"
  | "targetPeople"
  | "preference"
  | "kind"
  | "itemType"
  | "happenedAt"
  | "mood";

export type ContentEditPolicy = {
  canEdit: boolean;
  reason?: string;
  lockedFields: Partial<Record<EditableContentField, string>>;
};

export type EditableContentViewModel = {
  id: string;
  type: ManagedContentType;
  typeLabel: string;
  title: string;
  body: string;
  tags: string[];
  sourceName: string;
  sourceHref?: string;
  status: string;
  featureData: Record<string, unknown>;
  policy: ContentEditPolicy;
};

export const MANAGED_CONTENT_TYPE_LABELS: Record<ManagedContentType, string> = {
  daily: "校园日常",
  circle: "圈子内容",
  market: "二手闲置",
  errand: "校园即时互助",
  skills: "技能服务",
  buddy: "寻找搭子",
  lost: "失物招领",
  treehole: "匿名树洞",
};

const ACTIVE_STATUSES = new Set([
  "active",
  "published",
  "reserved",
  "in_progress",
  "awaiting_confirmation",
  "在售",
  "待接单",
  "进行中",
  "待确认",
  "已预定",
  "认领中",
  "核对中",
  "待处理意向",
  "寻找中",
  "待认领",
  "招募中",
  "展示中",
]);

const COMPLETED_STATUSES = new Set([
  "sold",
  "completed",
  "found",
  "returned",
  "已售出",
  "已完成",
  "已找回",
  "已认领",
  "已归还",
]);

const STATUS_LABELS: Record<string, string> = {
  active: "展示中",
  published: "已发布",
  reserved: "已预留",
  sold: "已售出",
  hidden: "已停止",
  closed: "已关闭",
  in_progress: "进行中",
  awaiting_confirmation: "待确认",
  completed: "已完成",
  cancelled: "已取消",
  found: "已找回",
  returned: "已归还",
};

export function normalizeManagedContentStatus(
  rawStatus: string,
  publicationState?: "draft" | "scheduled" | "published" | "stopped",
  auditStatus?: "pending" | "approved" | "rejected" | "hidden",
) {
  if (publicationState === "draft")
    return { key: "draft", label: "草稿", group: "draft" } satisfies ManagedContentStatus;
  if (publicationState === "scheduled")
    return {
      key: "scheduled",
      label: auditStatus === "approved" ? "已排期" : "审核中 · 已排期",
      group: auditStatus === "approved" ? "scheduled" : "review",
    } satisfies ManagedContentStatus;
  if (publicationState === "stopped")
    return {
      key: "stopped",
      label: "已停止",
      group: "stopped",
    } satisfies ManagedContentStatus;
  if (auditStatus && auditStatus !== "approved")
    return {
      key: auditStatus,
      label:
        auditStatus === "pending"
          ? "审核中"
          : auditStatus === "rejected"
            ? "未通过审核"
            : "展示受限",
      group: auditStatus === "pending" ? "review" : "stopped",
    } satisfies ManagedContentStatus;
  const key = rawStatus || "active";
  const group: ManagedContentStatusGroup = COMPLETED_STATUSES.has(key)
    ? "completed"
    : ACTIVE_STATUSES.has(key)
      ? "active"
      : "stopped";
  return {
    key,
    label: STATUS_LABELS[key] ?? key,
    group,
  } satisfies ManagedContentStatus;
}

export function getManagedContentStatusActions(
  type: ManagedContentType,
  status: ManagedContentStatus,
) {
  if (status.group === "draft") return [];
  if (status.group === "scheduled")
    return [
      {
        id: "cancel_schedule",
        label: "取消排期",
        targetPublicationState: "stopped",
        tone: "danger",
      },
    ] satisfies ManagedContentAction[];
  if (status.group === "completed") return [];
  if (status.group === "stopped") {
    return [
      {
        id: "restore",
        label: type === "market" ? "重新上架" : "恢复展示",
        targetStatus: "active",
        targetPublicationState: "published",
      },
    ] satisfies ManagedContentAction[];
  }
  return [
    {
      id: "stop",
      label:
        type === "market"
          ? "下架内容"
          : type === "skills"
            ? "暂停展示"
            : "停止展示",
      targetStatus: "hidden",
      targetPublicationState: "stopped",
      tone: "danger",
    },
  ] satisfies ManagedContentAction[];
}

export function inferManagedContentType(input: {
  featureType?: string;
  kind?: string;
  sourceType?: string;
  type?: string;
}): ManagedContentType {
  const explicit = input.type ?? input.featureType;
  if (
    explicit === "market" ||
    explicit === "errand" ||
    explicit === "skills" ||
    explicit === "buddy" ||
    explicit === "lost" ||
    explicit === "treehole" ||
    explicit === "circle" ||
    explicit === "daily"
  ) {
    return explicit;
  }
  if (input.kind === "treehole") return "treehole";
  if (input.sourceType === "circle" || input.kind === "circle") return "circle";
  return "daily";
}

export function createContentEditPolicy(input: {
  type: ManagedContentType;
  status?: string;
  hasWorkflow: boolean;
}) {
  const status = normalizeManagedContentStatus(input.status ?? "active");
  if (status.group === "completed" && !["daily", "circle", "treehole"].includes(input.type)) {
    return {
      canEdit: false,
      reason: "协作已经完成，为保证双方记录一致，这条内容只可查看。",
      lockedFields: {},
    } satisfies ContentEditPolicy;
  }

  const reason = "已有同学参与，关键信息已锁定，避免双方看到不同内容。";
  const lockedFields: ContentEditPolicy["lockedFields"] = {};
  if (input.hasWorkflow) {
    if (input.type === "market") {
      lockedFields.price = reason;
      lockedFields.originalPrice = reason;
      lockedFields.condition = reason;
      lockedFields.location = reason;
    }
    if (input.type === "errand") {
      lockedFields.reward = reason;
      lockedFields.start = reason;
      lockedFields.end = reason;
      lockedFields.deadline = reason;
      lockedFields.campusPlaceId = reason;
      lockedFields.locationNote = reason;
      lockedFields.urgency = reason;
      lockedFields.taskType = reason;
    }
    if (input.type === "skills") {
      lockedFields.price = reason;
      lockedFields.serviceMode = reason;
      lockedFields.availableTime = reason;
    }
    if (input.type === "buddy") {
      lockedFields.targetPeople = reason;
    }
    if (input.type === "lost") {
      lockedFields.kind = reason;
      lockedFields.itemType = reason;
      lockedFields.location = reason;
      lockedFields.happenedAt = reason;
      lockedFields.body = reason;
    }
  }

  return { canEdit: true, lockedFields } satisfies ContentEditPolicy;
}

export function filterManagedContent(
  items: ManagedContentViewModel[],
  filter: ManagedContentFilter,
) {
  const keyword = filter.query.trim().toLocaleLowerCase("zh-CN");
  return items.filter((item) => {
    if (filter.type !== "all" && item.type !== filter.type) return false;
    if (filter.status !== "all" && item.status.group !== filter.status) return false;
    if (!keyword) return true;
    return `${item.title} ${item.summary} ${item.sourceName} ${item.typeLabel}`
      .toLocaleLowerCase("zh-CN")
      .includes(keyword);
  });
}
