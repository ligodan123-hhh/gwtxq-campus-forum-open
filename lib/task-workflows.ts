import type { CircleFeatureType } from "@/lib/mock-data";
import {
  getErrandAssignment,
  getFunctionPostById,
  getLostFoundCases,
  getMarketTransaction,
  getProfileById,
  type MockStoreState,
  type TaskCenterItem,
} from "@/lib/mock-store";
import {
  getAvailableWorkflowActions,
  type WorkflowActionName,
  type WorkflowRole,
} from "@/lib/workflow-state-machine";
import {
  createWorkflowTaskViewModel,
  type WorkflowActionPresentation,
  type WorkflowApiItem,
} from "@/lib/workflow-view-model";

export type TaskWorkflowBucket = "pending" | "active" | "completed";
export type TaskWorkflowActionTone = "primary" | "secondary" | "danger";
export type TaskWorkflowActionId =
  | "accept_market_intent"
  | "confirm_market_handoff"
  | "confirm_market_receipt"
  | "cancel_market"
  | "delist_market"
  | "relist_market"
  | "review"
  | "cancel_errand"
  | "mark_errand_delivered"
  | "confirm_errand"
  | "leave_buddy"
  | "accept_lost_case"
  | "mark_lost_handoff"
  | "complete_lost_case"
  | "close_lost"
  | "toggle_skill"
  | "workflow_action";

export type TaskWorkflowAction = {
  id: TaskWorkflowActionId;
  label: string;
  tone: TaskWorkflowActionTone;
  targetId?: string;
  participantId?: string;
  workflowAction?: WorkflowActionName;
  confirmTitle?: string;
  confirmDescription?: string;
};

export type TaskWorkflowTimelineItem = {
  label: string;
  state: "completed" | "current" | "upcoming";
};

export type TaskWorkflowViewModel = {
  id: string;
  type: CircleFeatureType;
  title: string;
  subtitle: string;
  source: string;
  role: TaskCenterItem["role"] | "owner" | "participant";
  statusLabel: string;
  bucket: TaskWorkflowBucket;
  stageIndex: number;
  stages: string[];
  timeline: TaskWorkflowTimelineItem[];
  nextStep: string;
  detailHref: string;
  conversationHref?: string;
  updatedAt?: string;
  primaryAction?: TaskWorkflowAction;
  secondaryActions: TaskWorkflowAction[];
  raw?: TaskCenterItem;
};

const stageLabels: Record<Exclude<CircleFeatureType, "treehole">, string[]> = {
  market: ["意向", "预留", "线下交付", "双方确认"],
  errand: ["接单", "进行中", "提交完成", "发布者确认"],
  buddy: ["加入", "小队沟通", "参加活动", "活动结束"],
  lost: ["提交线索", "核对信息", "物品交接", "双方确认"],
  skills: ["咨询", "确认安排", "提供服务", "双方确认"],
};

function timeline(stages: string[], stageIndex: number): TaskWorkflowTimelineItem[] {
  return stages.map((label, index) => ({
    label,
    state: index < stageIndex ? "completed" : index === stageIndex ? "current" : "upcoming",
  }));
}

function terminalStatus(status: string) {
  return ["已完成", "已取消", "已关闭", "已找回", "已归还", "已售出", "已过期"].some((value) => status.includes(value));
}

function createView(
  item: TaskCenterItem,
  input: Omit<TaskWorkflowViewModel, "id" | "type" | "title" | "subtitle" | "source" | "role" | "statusLabel" | "detailHref" | "timeline" | "raw">,
): TaskWorkflowViewModel {
  return {
    id: item.id,
    type: item.featureType,
    title: item.title,
    subtitle: item.subtitle,
    source: item.source,
    role: item.role,
    statusLabel: item.status,
    detailHref: item.detailHref,
    ...input,
    timeline: timeline(input.stages, input.stageIndex),
    raw: item,
  };
}

export function createMockTaskWorkflowViewModel(
  state: MockStoreState,
  item: TaskCenterItem,
  viewerId = state.profile.id,
): TaskWorkflowViewModel {
  const workflow = item.workflowId
    ? state.workflows.find((record) => record.id === item.workflowId)
    : undefined;
  if (workflow) {
    const role: WorkflowRole = workflow.ownerId === viewerId ? "owner" : "participant";
    const post = getFunctionPostById(state, workflow.entityId);
    const owner = getProfileById(state, workflow.ownerId);
    const counterpartId = role === "owner" ? workflow.participantId : workflow.ownerId;
    const counterpart = getProfileById(state, counterpartId);
    const existingReview = state.workflowReviews.find(
      (review) =>
        review.featureType === workflow.entityType &&
        review.postId === workflow.entityId &&
        review.reviewerId === viewerId,
    );
    const raw: WorkflowApiItem = {
      id: workflow.id,
      ownerId: workflow.ownerId,
      participantId: workflow.participantId,
      entityType: workflow.entityType,
      status: workflow.status,
      stage: workflow.stage,
      version: workflow.version,
      conversationId: workflow.conversationId ?? null,
      cancelReason: workflow.cancelReason ?? "",
      updatedAt: workflow.updatedAt,
      completedAt: workflow.completedAt ?? null,
      post: {
        id: workflow.entityId,
        title: post?.title ?? item.title,
        status: post?.status ?? "active",
        type: workflow.entityType,
        featureData: post?.functionData ?? {},
      },
      owner: {
        userId: workflow.ownerId,
        nickname: owner?.nickname ?? owner?.name ?? "同学",
        initials: owner?.initials ?? "同",
      },
      counterpart: {
        userId: counterpartId,
        nickname: counterpart?.nickname ?? counterpart?.name ?? "同学",
        initials: counterpart?.initials ?? "同",
      },
      viewer: {
        role,
        availableActions: getAvailableWorkflowActions({
          type: workflow.entityType,
          stage: workflow.stage,
          role,
        }),
        needsAction: false,
        review: {
          eligible:
            workflow.status === "completed" &&
            ["errand", "skills"].includes(workflow.entityType),
          submitted: Boolean(existingReview),
          submittedAt: existingReview?.createdAt ?? null,
        },
      },
      details: {
        preferredTime: workflow.payload.preferredTime ?? "",
        note: workflow.payload.note ?? "",
      },
    };
    raw.viewer.needsAction = raw.viewer.availableActions.some((action) =>
      ["accept", "handoff", "submit_completion", "confirm", "confirm_clue", "end"].includes(action),
    );
    const shared = createWorkflowTaskViewModel(raw);
    const toAction = (action: WorkflowActionPresentation): TaskWorkflowAction => ({
      id: "workflow_action",
      label: action.label,
      tone: action.tone,
      targetId: workflow.id,
      workflowAction: action.action,
      confirmTitle: action.requiresReason ? undefined : `${action.label}？`,
      confirmDescription: action.description,
    });
    return {
      id: workflow.id,
      type: workflow.entityType,
      title: item.title,
      subtitle: item.subtitle,
      source: item.source,
      role: item.role,
      statusLabel: shared.statusLabel,
      bucket: shared.bucket,
      stageIndex: shared.stageIndex,
      stages: shared.stages,
      timeline: timeline(shared.stages, shared.stageIndex),
      nextStep: shared.nextStep,
      detailHref: item.detailHref,
      conversationHref: workflow.conversationId
        ? `/messages?mode=chat&conversation=${encodeURIComponent(workflow.conversationId)}&workflow=${encodeURIComponent(workflow.id)}`
        : undefined,
      updatedAt: workflow.updatedAt,
      primaryAction: shared.primaryAction
        ? toAction(shared.primaryAction)
        : shared.reviewable
          ? {
              id: "review",
              label: "评价这次协作",
              tone: "secondary",
              targetId: workflow.id,
            }
          : undefined,
      secondaryActions: shared.secondaryActions.map(toAction),
      raw: item,
    };
  }

  if (item.featureType === "market") {
    const stages = stageLabels.market;
    const transaction = getMarketTransaction(state, item.id);
    const secondaryActions: TaskWorkflowAction[] = [];
    let primaryAction: TaskWorkflowAction | undefined;
    let stageIndex = 0;
    let bucket: TaskWorkflowBucket = terminalStatus(item.status) ? "completed" : "active";
    let nextStep = item.role === "发布者"
      ? "等待同学发起购买意向；交易只在线下当面完成。"
      : "等待卖家回应购买意向。";

    if (transaction?.status === "requested") {
      nextStep = item.role === "发布者" ? "确认是否为这位同学预留商品。" : "等待卖家接受；需要时可以取消意向。";
      if (item.role === "发布者") {
        bucket = "pending";
        primaryAction = { id: "accept_market_intent", label: "接受意向", tone: "primary", participantId: transaction.buyerId };
      } else {
        secondaryActions.push({ id: "cancel_market", label: "取消意向", tone: "danger", confirmTitle: "取消购买意向？", confirmDescription: "取消后商品不会再为你保留。" });
      }
    } else if (transaction?.status === "reserved") {
      stageIndex = 1;
      nextStep = item.role === "发布者" ? "与买家当面核对商品，交付后再确认。" : "按约定当面核对商品，等待卖家确认交付。";
      if (item.role === "发布者") {
        primaryAction = { id: "confirm_market_handoff", label: "确认已交付", tone: "primary", confirmTitle: "确认线下交付？", confirmDescription: "确认后将等待买家核对并确认收货。" };
      }
      secondaryActions.push({ id: "cancel_market", label: "取消这次交易", tone: "danger", confirmTitle: "取消这次交易？", confirmDescription: "取消后商品会恢复在售。" });
    } else if (transaction?.status === "seller_confirmed" || transaction?.status === "pending") {
      stageIndex = 2;
      nextStep = item.role === "参与者" ? "核对商品无误后确认收货。" : "等待买家核对商品并确认收货。";
      if (item.role === "参与者") {
        bucket = "pending";
        primaryAction = { id: "confirm_market_receipt", label: "确认收货", tone: "primary", confirmTitle: "确认已经收到商品？", confirmDescription: "确认后本次线下流转完成，并可互相评价。" };
      }
    } else if (transaction?.status === "completed" || item.status.includes("已售出") || item.status.includes("已完成")) {
      stageIndex = 3;
      bucket = "completed";
      nextStep = "本次线下流转已由双方确认，完成记录已计入双方的可信协作次数。";
    } else if (item.role === "发布者") {
      if (item.status.includes("下架")) {
        nextStep = "商品当前已下架，需要时可以重新上架。";
        primaryAction = { id: "relist_market", label: "重新上架", tone: "primary" };
      } else if (!terminalStatus(item.status)) {
        secondaryActions.push({ id: "delist_market", label: "下架商品", tone: "danger", confirmTitle: "下架商品？", confirmDescription: "下架后不会出现在市场里，但可以重新上架。" });
      }
    }

    return createView(item, { bucket, stageIndex, stages, nextStep, primaryAction, secondaryActions });
  }

  if (item.featureType === "errand") {
    const stages = stageLabels.errand;
    const assignment = getErrandAssignment(state, item.id);
    const secondaryActions: TaskWorkflowAction[] = [];
    let primaryAction: TaskWorkflowAction | undefined;
    let stageIndex = 0;
    let bucket: TaskWorkflowBucket = terminalStatus(item.status) ? "completed" : "active";
    let nextStep = "等待一位同学接单；任务尚未开始。";

    if (assignment?.status === "in_progress") {
      stageIndex = 1;
      nextStep = item.role === "参与者" ? "完成任务后提交送达，等待发布者确认。" : "保持联系，等待接单者提交完成。";
      if (item.role === "参与者") {
        primaryAction = { id: "mark_errand_delivered", label: "提交已完成", tone: "primary", confirmTitle: "确认任务已完成？", confirmDescription: "提交后需要发布者核对并确认。" };
        secondaryActions.push({ id: "cancel_errand", label: "退出任务", tone: "danger", confirmTitle: "退出这次跑腿？", confirmDescription: "退出后任务会重新开放给其他同学。" });
      }
    } else if (assignment?.status === "awaiting_confirmation") {
      stageIndex = 2;
      nextStep = item.role === "发布者" ? "核对服务结果后确认完成。" : "已提交完成，等待发布者确认。";
      if (item.role === "发布者") {
        bucket = "pending";
        primaryAction = { id: "confirm_errand", label: "确认完成", tone: "primary", confirmTitle: "确认跑腿已完成？", confirmDescription: "确认后双方可以评价本次协作。" };
      }
    } else if (assignment?.status === "completed" || item.status.includes("已完成")) {
      stageIndex = 3;
      bucket = "completed";
      nextStep = "任务已由双方确认完成。";
      primaryAction = { id: "review", label: "评价这次协作", tone: "secondary" };
    } else if (item.role === "发布者" && !terminalStatus(item.status)) {
      secondaryActions.push({ id: "cancel_errand", label: "取消任务", tone: "danger", confirmTitle: "取消跑腿任务？", confirmDescription: "未被接单的任务取消后不会继续展示。" });
    }

    return createView(item, { bucket, stageIndex, stages, nextStep, primaryAction, secondaryActions });
  }

  if (item.featureType === "lost") {
    const stages = stageLabels.lost;
    const cases = getLostFoundCases(state, item.id);
    const ownCase = cases.find((record) => record.participantId === viewerId && !["cancelled", "rejected"].includes(record.status));
    const submitted = cases.find((record) => record.status === "submitted");
    const activeCase = cases.find((record) => ["accepted", "handoff_pending", "completed"].includes(record.status));
    const currentCase = item.role === "发布者" ? activeCase ?? submitted : ownCase;
    const secondaryActions: TaskWorkflowAction[] = [];
    let primaryAction: TaskWorkflowAction | undefined;
    let stageIndex = 0;
    let bucket: TaskWorkflowBucket = terminalStatus(item.status) ? "completed" : "active";
    let nextStep = item.role === "发布者" ? "等待同学提交线索或认领申请。" : "等待发布者核对你的信息。";

    if (currentCase?.status === "submitted") {
      nextStep = item.role === "发布者" ? "核对信息后决定是否采纳。" : "申请已提交，等待发布者核对。";
      if (item.role === "发布者") {
        bucket = "pending";
        primaryAction = { id: "accept_lost_case", label: "采纳并联系", tone: "primary", targetId: currentCase.id };
      }
    } else if (currentCase?.status === "accepted") {
      stageIndex = 1;
      if (currentCase.kind === "claim") {
        nextStep = item.role === "发布者" ? "核对物品特征，完成交接后标记已交还。" : "通过私信核对特征并约定交接。";
        if (item.role === "发布者") primaryAction = { id: "mark_lost_handoff", label: "标记已交还", tone: "primary", targetId: currentCase.id };
      } else {
        nextStep = item.role === "发布者" ? "核实线索后确认是否已经找回。" : "等待发布者核实你提供的线索。";
        if (item.role === "发布者") primaryAction = { id: "complete_lost_case", label: "确认已找回", tone: "primary", targetId: currentCase.id };
      }
    } else if (currentCase?.status === "handoff_pending") {
      stageIndex = 2;
      nextStep = item.role === "参与者" ? "领取并核对物品后确认。" : "等待对方领取并确认。";
      if (item.role === "参与者") {
        bucket = "pending";
        primaryAction = { id: "complete_lost_case", label: "确认已领取", tone: "primary", targetId: currentCase.id };
      }
    } else if (currentCase?.status === "completed" || terminalStatus(item.status)) {
      stageIndex = 3;
      bucket = "completed";
      nextStep = "这条互助记录已经完成，不会继续出现在活跃列表。";
    } else if (item.role === "发布者") {
      secondaryActions.push({ id: "close_lost", label: "关闭信息", tone: "danger", confirmTitle: "关闭失物信息？", confirmDescription: "关闭后其他同学不会继续从活跃列表联系你。" });
    }

    return createView(item, { bucket, stageIndex, stages, nextStep, primaryAction, secondaryActions });
  }

  if (item.featureType === "buddy") {
    const stages = stageLabels.buddy;
    const completed = terminalStatus(item.status);
    const stageIndex = completed ? 3 : item.role === "参与者" ? 1 : 0;
    const secondaryActions: TaskWorkflowAction[] = item.role === "参与者" && !completed
      ? [{ id: "leave_buddy", label: "退出这个搭子", tone: "danger", confirmTitle: "退出这个搭子？", confirmDescription: "退出后人数会恢复，并离开对应的小队聊天。" }]
      : [];
    return createView(item, {
      bucket: completed ? "completed" : "active",
      stageIndex,
      stages,
      nextStep: completed
        ? "活动已经结束。"
        : item.role === "参与者"
          ? "进入小队聊天，确认活动时间和见面安排。"
          : "等待同学加入，并在小队聊天里确认安排。",
      secondaryActions,
      conversationHref: "/messages",
    });
  }

  const stages = stageLabels.skills;
  const completed = terminalStatus(item.status);
  const paused = item.status.includes("暂停");
  return createView(item, {
    bucket: completed ? "completed" : "active",
    stageIndex: completed ? 3 : 0,
    stages,
    nextStep: completed
      ? "服务记录已关闭。"
      : item.role === "发布者"
        ? paused ? "服务当前暂停，需要时可以恢复展示。" : "保持服务说明和可约时间准确。"
        : "通过私信确认服务范围、时间和线下安排。",
    primaryAction: item.role === "发布者" && !completed
      ? { id: "toggle_skill", label: paused ? "恢复接单" : "暂停接单", tone: paused ? "primary" : "secondary" }
      : undefined,
    secondaryActions: [],
    conversationHref: item.role === "参与者" ? "/messages" : undefined,
  });
}

export type ServerTaskWorkflowInput = {
  id: string;
  entityType?: string;
  status: "active" | "awaiting_confirmation" | "completed" | "cancelled";
  updatedAt: string;
  participantId: string | null;
  post: { id: string; title: string; status: string; type: string };
  owner: { id: string; nickname: string; initials: string };
  viewer: { role: "owner" | "participant"; needsAction: boolean };
};

export function createServerTaskWorkflowViewModel(item: ServerTaskWorkflowInput): TaskWorkflowViewModel {
  const type = (["market", "errand", "skills", "buddy", "lost"] as CircleFeatureType[]).includes(item.post.type as CircleFeatureType)
    ? item.post.type as CircleFeatureType
    : "errand";
  const stages = type === "treehole" ? stageLabels.errand : stageLabels[type];
  const completed = item.status === "completed" || item.status === "cancelled";
  const stageIndex = completed ? 3 : item.status === "awaiting_confirmation" ? 2 : 1;
  const generic = item.entityType !== "errand";
  let primaryAction: TaskWorkflowAction | undefined;
  let nextStep = "保持联系，按约定完成当前事项。";

  if (item.status === "completed") {
    nextStep = "双方已经确认完成，可以留下评价。";
    primaryAction = { id: "review", label: "评价这次协作", tone: "secondary" };
  }
  else if (item.status === "cancelled") nextStep = "这条协作已经取消。";
  else if (!generic && item.viewer.role === "participant" && item.status === "active") {
    nextStep = "完成后提交送达，等待发布者确认。";
    primaryAction = { id: "mark_errand_delivered", label: "提交已完成", tone: "primary" };
  } else if (!generic && item.viewer.role === "owner" && item.status === "awaiting_confirmation") {
    nextStep = "核对服务结果后确认完成。";
    primaryAction = { id: "confirm_errand", label: "确认完成", tone: "primary" };
  } else if (generic && item.viewer.role === "participant" && item.status === "awaiting_confirmation") {
    nextStep = "确认线下事项确实完成。";
    primaryAction = { id: "complete_lost_case", label: "确认已完成", tone: "primary" };
  }

  return {
    id: item.id,
    type,
    title: item.post.title,
    subtitle: item.viewer.role === "owner" ? "我发布的事项" : `发布者：${item.owner.nickname}`,
    source: type,
    role: item.viewer.role,
    statusLabel: item.status === "awaiting_confirmation" ? "待确认" : item.status === "active" ? "进行中" : item.status === "completed" ? "已完成" : "已取消",
    bucket: completed ? "completed" : item.viewer.needsAction ? "pending" : "active",
    stageIndex,
    stages,
    timeline: timeline(stages, stageIndex),
    nextStep,
    detailHref: `/posts/${item.post.id}`,
    updatedAt: item.updatedAt,
    primaryAction,
    secondaryActions: !generic && item.viewer.role === "participant" && item.status === "active"
      ? [{ id: "cancel_errand", label: "退出任务", tone: "danger" }]
      : [],
  };
}
