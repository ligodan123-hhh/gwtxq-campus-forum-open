import {
  WORKFLOW_STAGE_LABELS,
  workflowStageIndex,
  type LostWorkflowKind,
  type WorkflowActionName,
  type WorkflowRole,
  type WorkflowStage,
  type WorkflowStatus,
  type WorkflowType,
} from "./workflow-state-machine";

export type WorkflowProfileSummary = {
  userId: string;
  nickname: string;
  initials: string;
};

export type WorkflowApiItem = {
  id: string;
  ownerId: string;
  participantId: string | null;
  entityType: WorkflowType;
  status: WorkflowStatus;
  stage: WorkflowStage;
  version: number;
  conversationId: string | null;
  dueAt?: string | null;
  cancelReason: string;
  updatedAt: string;
  completedAt: string | null;
  post: {
    id: string;
    title: string;
    status: string;
    type: string;
    featureData: Record<string, unknown>;
  };
  owner: WorkflowProfileSummary;
  counterpart: WorkflowProfileSummary | null;
  viewer: {
    role: WorkflowRole;
    availableActions: WorkflowActionName[];
    needsAction: boolean;
    review: {
      eligible: boolean;
      submitted: boolean;
      submittedAt: string | null;
    };
  };
  details: {
    preferredTime: string;
    note: string;
      lostKind?: LostWorkflowKind;
      verification?: string;
  };
};

export type WorkflowApiDetail = WorkflowApiItem & {
  events: Array<{
    id: string;
    action: string;
    fromStage: string | null;
    toStage: string;
    reason: string;
    actorId: string;
    createdAt: string;
  }>;
};

export type WorkflowTaskBucket = "pending" | "active" | "completed";
export type CollaborationVisiblePhase =
  | "waiting"
  | "collaborating"
  | "finished";

export type WorkflowActionPresentation = {
  action: WorkflowActionName;
  label: string;
  description: string;
  tone: "primary" | "secondary" | "danger";
  requiresReason: boolean;
};

export type WorkflowTaskViewModel = {
  raw: WorkflowApiItem;
  bucket: WorkflowTaskBucket;
  typeLabel: string;
  roleLabel: string;
  statusLabel: string;
  stageIndex: number;
  stages: string[];
  nextStep: string;
  primaryAction: WorkflowActionPresentation | null;
  secondaryActions: WorkflowActionPresentation[];
  reviewable: boolean;
  collaboration: CollaborationSummaryViewModel;
};

export type CollaborationSummaryViewModel = {
  workflowId: string;
  conversationId: string | null;
  type: WorkflowType;
  typeLabel: string;
  title: string;
  visiblePhase: CollaborationVisiblePhase;
  statusLabel: string;
  nextStep: string;
  primaryAction: WorkflowActionPresentation | null;
  place: string;
  dueAt: string | null;
  detailHref: string;
  conversationHref: string | null;
};

const typeLabels: Record<WorkflowType, string> = {
  market: "闲置流转",
  errand: "校园即时互助",
  skills: "技能预约",
  buddy: "搭子活动",
  lost: "失物互助",
};

const stageLabels: Record<WorkflowStage, string> = {
  intent_pending: "购买意向待处理",
  reserved: "商品已预留",
  handoff_pending: "等待对方确认",
  accepted: "协作进行中",
  completion_submitted: "已提交完成",
  request_pending: "申请待处理",
  scheduled: "预约进行中",
  joined: "小队沟通中",
  confirmation_pending: "等待成员确认",
  submitted: "信息待核对",
  completed: "已完成",
  cancelled: "已取消",
  rejected: "未被采纳",
  declined: "未参加",
  legacy: "历史协作",
};

function text(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : "";
}

export function workflowVisiblePhase(
  status: WorkflowStatus,
): CollaborationVisiblePhase {
  if (status === "completed" || status === "cancelled") return "finished";
  if (status === "pending") return "waiting";
  return "collaborating";
}

function visibleStatusLabel(item: WorkflowApiItem) {
  if (item.status === "cancelled") {
    if (item.stage === "rejected") return "未被采纳";
    if (item.stage === "declined") return "未参加";
    return "协作已结束";
  }
  if (item.status === "completed") {
    if (item.entityType === "market") return "流转已完成";
    if (item.entityType === "errand") return "校园互助已完成";
    if (item.entityType === "skills") return "服务已完成";
    if (item.entityType === "buddy") return "活动已结束";
    return item.details.lostKind === "claim" ? "物品已归还" : "物品已找回";
  }

  const labels: Partial<Record<WorkflowStage, string>> = {
    intent_pending: "等待卖家回应",
    reserved: "已预留，协商交付中",
    handoff_pending:
      item.entityType === "lost" ? "等待领取确认" : "等待收货确认",
    accepted:
      item.entityType === "errand" ? "校园互助进行中" : "核对与交接中",
    completion_submitted: "等待对方确认",
    request_pending:
      item.entityType === "errand"
        ? "等待发起人接受响应"
        : item.entityType === "buddy"
          ? "等待发起人接受申请"
          : "等待服务者回应",
    scheduled: "预约协作中",
    joined: "小队沟通中",
    confirmation_pending: "等待成员确认",
    submitted: "等待发布者核对",
    legacy: "历史协作",
  };
  return labels[item.stage] ?? "协作进行中";
}

function collaborationPlace(item: WorkflowApiItem) {
  const data = item.post.featureData;
  if (item.entityType === "errand") {
    const location = text(data.location);
    if (location) return location;
    const start = text(data.start);
    const end = text(data.end);
    return [start, end].filter(Boolean).join(" → ");
  }
  if (item.entityType === "market" || item.entityType === "buddy" || item.entityType === "lost") {
    return text(data.location);
  }
  return text(data.serviceMode) || text(data.availableTime);
}

function collaborationDueAt(item: WorkflowApiItem) {
  if (item.dueAt) return item.dueAt;
  const data = item.post.featureData;
  const candidate =
    text(data.deadline) || text(data.expiresAt) || text(data.time) || null;
  return candidate;
}

export function getWorkflowStageLabel(stage: WorkflowStage) {
  return stageLabels[stage];
}

function nextStep(item: WorkflowApiItem) {
  const owner = item.viewer.role === "owner";
  const clue = item.details.lostKind === "clue";
  const copy: Partial<Record<WorkflowStage, string>> = {
    intent_pending: owner
      ? "核对购买意向，决定是否为这位同学预留。"
      : "等待卖家处理意向；需要时可在交付前取消。",
    reserved: owner
      ? "与买家当面核对商品，完成线下交付后确认。"
      : "按约定当面核对商品，等待卖家确认交付。",
    handoff_pending:
      item.entityType === "lost"
        ? owner
          ? "等待对方确认已经领取物品。"
          : "核对物品无误后确认领取。"
        : owner
          ? "等待买家核对商品并确认收货。"
          : "核对商品无误后确认收货。",
    accepted:
      item.entityType === "errand"
        ? owner
          ? "保持联系，等待响应者提交完成。"
          : "完成任务后提交结果，等待发布者确认。"
        : clue
          ? owner
            ? "核实线索，确认是否已经找回物品。"
            : "等待发布者核实你提供的线索。"
          : owner
            ? "核对物品特征，交还后标记完成交接。"
            : "通过站内消息核对特征并约定交接。",
    completion_submitted:
      item.entityType === "skills"
        ? owner
          ? "等待预约者确认服务已经完成。"
          : "核对服务结果后确认完成。"
        : owner
          ? "核对任务结果后确认完成。"
          : "已提交完成，等待发布者确认。",
    request_pending:
      item.entityType === "errand"
        ? owner
          ? "查看响应同学，接受后会建立协作聊天。"
          : "响应已发送，等待发起人接受；接受前不会建立聊天。"
        : item.entityType === "buddy"
          ? owner
            ? "查看加入申请，接受后申请人会进入本次小队聊天。"
            : "加入申请已发送，等待发起人接受。"
          : owner
            ? "查看期望时间和留言，接受或拒绝这次预约。"
            : "预约已提交，等待服务者确认安排。",
    scheduled: owner
      ? "按约定提供服务，结束后提交完成。"
      : "按约定参加服务，等待服务者提交完成。",
    joined: owner
      ? "在小队聊天确认安排，活动结束后发起成员确认。"
      : "进入本次搭子聊天，确认时间和见面安排。",
    confirmation_pending: owner
      ? "活动已结束，等待每位成员分别确认。"
      : "确认你是否实际参加了本次活动。",
    submitted: owner
      ? "核对线索或认领信息，选择一条采纳。"
      : "信息已提交，等待发布者核对。",
    completed: "双方的有效确认已记录，本次协作完成。",
    cancelled: item.cancelReason
      ? `本次协作已取消：${item.cancelReason}`
      : "本次协作已取消。",
    rejected: item.cancelReason || "这次申请未被采纳。",
    declined: item.cancelReason || "成员标记未参加本次活动。",
    legacy: "这是旧版协作记录，可继续查看历史信息。",
  };
  return copy[item.stage] ?? "保持联系，按当前约定完成协作。";
}

export function workflowActionPresentation(
  item: Pick<WorkflowApiItem, "entityType" | "stage"> & {
    viewer: Pick<WorkflowApiItem["viewer"], "role">;
  },
  action: WorkflowActionName,
): WorkflowActionPresentation {
  const labels: Record<WorkflowActionName, string> = {
    accept:
      item.entityType === "market"
        ? "接受并预留"
        : item.entityType === "errand"
          ? "接受响应"
          : item.entityType === "buddy"
            ? "接受加入"
        : item.entityType === "skills"
          ? "接受预约"
          : "采纳并联系",
    reject:
      item.entityType === "errand"
        ? "婉拒响应"
        : item.entityType === "buddy"
          ? "拒绝加入"
          : item.entityType === "skills"
            ? "拒绝预约"
            : "不采纳",
    handoff: item.entityType === "lost" ? "标记已交还" : "确认已交付",
    submit_completion:
      item.entityType === "skills" ? "提交服务完成" : "提交已完成",
    confirm:
      item.entityType === "market"
        ? "确认收货"
        : item.entityType === "skills"
          ? "确认服务完成"
          : item.entityType === "buddy"
            ? "确认参加"
            : item.entityType === "lost"
              ? "确认已领取"
              : "确认任务完成",
    confirm_clue: "确认已找回",
    end: "结束活动",
    decline: "未参加",
    leave: "退出搭子",
    cancel:
      item.entityType === "errand" && item.viewer.role === "participant"
        ? item.stage === "request_pending" ? "撤回响应" : "退出互助"
        : item.stage === "intent_pending" || item.stage === "request_pending"
          ? "取消申请"
          : "取消协作",
  };
  const descriptions: Record<WorkflowActionName, string> = {
    accept: "确认后会建立或更新双方协作关系。",
    reject: "对方会收到结果，这条申请将结束。",
    handoff: "确认后将进入对方核对阶段。",
    submit_completion: "提交后不能直接取消，需要对方确认。",
    confirm: "确认后本次协作将完成并保留记录。",
    confirm_clue: "确认后这条失物信息会标记为已找回。",
    end: "所有成员会分别收到参加确认。",
    decline: "只记录你未参加，不影响其他成员确认。",
    leave: "退出后会离开对应的小队群聊。",
    cancel: "取消会保留操作者、原因和时间记录。",
  };
  const danger = ["reject", "decline", "leave", "cancel"].includes(action);
  return {
    action,
    label: labels[action],
    description: descriptions[action],
    tone: danger ? "danger" : action === "end" ? "secondary" : "primary",
    requiresReason: action === "cancel" || action === "leave",
  };
}

export function createWorkflowTaskViewModel(
  item: WorkflowApiItem,
): WorkflowTaskViewModel {
  const terminal = ["completed", "cancelled"].includes(item.status);
  const bucket: WorkflowTaskBucket = terminal
    ? "completed"
    : item.viewer.needsAction
      ? "pending"
      : "active";
  const actions = item.viewer.availableActions.map((action) =>
    workflowActionPresentation(item, action),
  );
  const primaryIndex = actions.findIndex(
    (action) => action.tone === "primary" || action.action === "end",
  );
  const primaryAction = primaryIndex >= 0 ? actions[primaryIndex] : null;
  const secondaryActions = actions.filter((_, index) => index !== primaryIndex);
  const collaboration: CollaborationSummaryViewModel = {
    workflowId: item.id,
    conversationId: item.conversationId,
    type: item.entityType,
    typeLabel: typeLabels[item.entityType],
    title: item.post.title,
    visiblePhase: workflowVisiblePhase(item.status),
    statusLabel: visibleStatusLabel(item),
    nextStep: nextStep(item),
    primaryAction,
    place: collaborationPlace(item),
    dueAt: collaborationDueAt(item),
    detailHref: `/me/tasks?workflow=${item.id}`,
    conversationHref: item.conversationId
      ? `/messages?mode=chat&conversation=${item.conversationId}&workflow=${item.id}`
      : null,
  };
  return {
    raw: item,
    bucket,
    typeLabel: typeLabels[item.entityType],
    roleLabel: item.viewer.role === "owner" ? "我发布的" : "我参与的",
    statusLabel: collaboration.statusLabel,
    stageIndex: workflowStageIndex(item.entityType, item.stage),
    stages: WORKFLOW_STAGE_LABELS[item.entityType],
    nextStep: nextStep(item),
    primaryAction,
    secondaryActions,
    reviewable:
      item.viewer.review.eligible && !item.viewer.review.submitted,
    collaboration,
  };
}
