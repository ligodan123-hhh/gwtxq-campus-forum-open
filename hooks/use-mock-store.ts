"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  MOCK_STORE_STORAGE_KEY,
  createMockViewerState,
  getErrandAssignment,
  getFunctionPostById,
  getCircleFromStore,
  getCircleMemberIds,
  getLostFoundCases,
  getMarketTransaction,
  getPostItemByDetailId,
  getProfileName,
  isOfficialCircle,
  persistMockStore,
  readMockStoreFromStorage,
  type CreateCircleInput,
  type ExpirableStatus,
  type MarketReview,
  type MockDraftRecord,
  type MockDraftType,
  type MockCircleSettings,
  type MockConversation,
  type MockFunctionPost,
  type MockMessage,
  type MockNotification,
  type MockNotificationCategory,
  type MockReportRecord,
  type MockReportStatus,
  type MockReportTargetType,
  type MockStoreState,
  type MockWorkflowRecord,
  type MockUserComment,
  type WorkflowReview,
  type PublishDraftInput,
  type PublishFunctionInput,
} from "@/lib/mock-store";
import { circles, getAllUsers, getCurrentUserId, homeFeed, profiles, setCurrentUserId, type Circle, type CircleFeatureType, type PrivacySettings, type Profile } from "@/lib/mock-data";
import type { FeedLayout } from "@/components/feed-card";
import type { ThemeKey } from "@/lib/themes";
import type { MediaAsset } from "@/lib/media-types";
import { deleteMediaBlob } from "@/lib/media-repository";
import { BADGE_DEFINITIONS, evaluateUserBadges } from "@/lib/badges";
import { getLocalPostDetailHref } from "@/lib/post-routes";
import { translateStatus } from "@/lib/utils";
import { canPublishToCircle } from "@/lib/circle-publishing";
import {
  appendCircleContribution,
  getCircleCreationEligibility,
  type CircleOwnershipInvitation,
} from "@/lib/circle-governance";
import type { MessageContentCardViewModel, MessageTaskCardViewModel } from "@/lib/message-center";
import {
  createEmptyPrivateProfile,
  type PrivateAddress,
  type PrivateProfileDetails,
} from "@/lib/profile";
import {
  resolveWorkflowTransition,
  workflowStageStatus,
  type WorkflowActionName,
  type WorkflowRole,
  type WorkflowStage,
} from "@/lib/workflow-state-machine";

const MOCK_STORE_EVENT = "gdufs-mock-store-change";
const MOCK_STORE_CHANNEL = "gdufs-community-store-v1";
let storeChannel: BroadcastChannel | null = null;

function getStoreChannel() {
  if (typeof window === "undefined" || !("BroadcastChannel" in window)) return null;
  storeChannel ??= new BroadcastChannel(MOCK_STORE_CHANNEL);
  return storeChannel;
}

function dispatchMockStoreChange() {
  window.dispatchEvent(new Event(MOCK_STORE_EVENT));
  getStoreChannel()?.postMessage({ type: "store-updated", at: Date.now() });
}

function nowText() {
  return "刚刚";
}

function prependNotification(notifications: MockNotification[], notification: MockNotification) {
  if (notification.eventKey && notifications.some((item) => item.eventKey === notification.eventKey)) {
    return notifications;
  }
  return [notification, ...notifications];
}

function createWorkflowNotification(input: {
  eventKey: string;
  recipientId: string;
  action: string;
  postId: string;
  postTitle: string;
}): MockNotification {
  return {
    id: `notif-${input.eventKey.replace(/[^a-zA-Z0-9-]/g, "-")}`,
    recipientId: input.recipientId,
    eventKey: input.eventKey,
    category: "system",
    subtype: "system",
    actorId: getCurrentUserId(),
    actorName: getProfileName(getCurrentUserId()),
    actorInitials: getProfileName(getCurrentUserId()).slice(0, 1),
    action: input.action,
    postId: input.postId,
    postTitle: input.postTitle,
    time: nowText(),
    read: false,
  };
}

function isCurrentUserNotification(notification: MockNotification, state: MockStoreState) {
  return (notification.recipientId ?? state.profile.id) === getCurrentUserId();
}

function createLocalPost(input: PublishDraftInput) {
  const id = `local-${Date.now()}`;
  const title = input.title.trim() || input.body.trim().slice(0, 28) || "校园动态";

  return {
    id: `feed-${id}`,
    detailId: id,
    detailHref: getLocalPostDetailHref(id),
    kind: input.kind ?? "post",
    title,
    excerpt: input.body.trim() || "这是本地 mock 发布内容。",
    source: input.source,
    authorId: getCurrentUserId(),
    authorName: getProfileName(getCurrentUserId()),
    authorInitials: getProfileName(getCurrentUserId()).slice(0, 1),
    campus: "广外校园",
    createdAt: "刚刚",
    tags: input.tags.length > 0 ? input.tags : ["校园生活"],
    auditStatus: input.limitedAuthor ? ("approved" as const) : ("pending" as const),
    visualTone: input.visualTone ?? "teal",
    meta: input.meta ?? "待审核",
    sourceSlug: input.sourceSlug,
    sourceType: input.sourceType ?? "hall",
    featureType: input.featureType,
    summaryMeta: input.summaryMeta,
    anonymous: input.anonymous,
    createdAtIso: input.createdAtIso ?? new Date().toISOString(),
    expiresAt: input.expiresAt,
    status: input.status,
    publicationState: input.publicationState ?? "published",
    scheduledAt: input.scheduledAt ?? null,
    publishedAt:
      input.publicationState === "scheduled"
        ? null
        : input.createdAtIso ?? new Date().toISOString(),
    visibility: input.visibility ?? "public",
    commentPermission: input.commentPermission ?? "everyone",
    contentDisclosure: input.contentDisclosure ?? "original",
    sourceNote: input.sourceNote ?? "",
    locationLabel: input.locationLabel ?? "",
    coauthorIds: input.coauthorIds ?? [],
    mediaType: input.mediaType ?? "text",
    mediaPlaceholder: input.mediaPlaceholder ?? "本地 mock 发布",
    mediaAssetIds: input.mediaAssets?.map((asset) => asset.id) ?? [],
    hasExplicitTitle: input.hasExplicitTitle ?? Boolean(input.title.trim()),
    presentation: input.presentation ?? (input.mediaAssets?.length ? "media" : input.featureType ? "feature" : "text"),
    limitedAuthor: input.limitedAuthor,
    stats: {
      likes: 0,
      comments: 0,
      saves: 0,
    },
  };
}

const featureMeta: Record<
  CircleFeatureType,
  {
    source: string;
    slug: string;
    kind: MockFunctionPost["kind"];
    tone: Circle["accent"];
    placeholder: string;
  }
> = {
  market: {
    source: "二手市场",
    slug: "market",
    kind: "market",
    tone: "gold",
    placeholder: "二手商品",
  },
  errand: {
    source: "校园跑腿",
    slug: "errand",
    kind: "buddy",
    tone: "mint",
    placeholder: "跑腿任务",
  },
  skills: {
    source: "同校技能服务",
    slug: "skills",
    kind: "post",
    tone: "blue",
    placeholder: "技能服务",
  },
  buddy: {
    source: "寻找搭子",
    slug: "buddy",
    kind: "buddy",
    tone: "teal",
    placeholder: "搭子卡片",
  },
  lost: {
    source: "失物招领互助",
    slug: "lost-found",
    kind: "topic",
    tone: "coral",
    placeholder: "失物招领",
  },
  treehole: {
    source: "树洞与吐槽",
    slug: "treehole",
    kind: "treehole",
    tone: "mint",
    placeholder: "匿名树洞",
  },
};

function createLocalFunctionPost(input: PublishFunctionInput): MockFunctionPost {
  const meta = featureMeta[input.featureType];
  const item = createLocalPost({
    ...input,
    source: input.source || meta.source,
    sourceSlug: input.sourceSlug || meta.slug,
    sourceType: "feature",
    kind: input.kind ?? meta.kind,
    visualTone: input.visualTone ?? meta.tone,
    mediaPlaceholder: input.mediaPlaceholder ?? meta.placeholder,
    meta: input.meta ?? meta.source,
  });

  return {
    ...item,
    featureType: input.featureType,
    sourceSlug: input.sourceSlug || meta.slug,
    sourceType: "feature",
    functionData: input.functionData,
  };
}

function addUnique(values: string[], value: string) {
  return Array.from(new Set([...values, value].filter(Boolean)));
}

function removeValue(values: string[], value: string) {
  return values.filter((item) => item !== value);
}

function dataText(value: unknown, fallback = "") {
  return typeof value === "string" && value.trim() ? value : fallback;
}

function rebuildSummaryMeta(
  item: { featureType?: string; summaryMeta?: string },
  mergedData: Record<string, string | number | boolean | string[] | undefined>,
): string | undefined {
  if (item.featureType === "market") {
    return `${dataText(mergedData.price, "价格面议")} · ${translateStatus(dataText(mergedData.status || "active"))} · ${dataText(mergedData.location, "校内面交")}`;
  }
  if (item.featureType === "errand") {
    return `${dataText(mergedData.reward, "赏金面议")} · ${dataText(mergedData.status || "待接单")} · ${dataText(mergedData.start, "起点")} → ${dataText(mergedData.end, "终点")}`;
  }
  if (item.featureType === "lost") {
    return `${dataText(mergedData.kind, "lost") === "found" ? "我捡到" : "我丢了"} · ${dataText(mergedData.status, "寻找中")} · ${dataText(mergedData.location, "地点待补充")}`;
  }
  if (item.featureType === "buddy") {
    const tp = typeof mergedData.targetPeople === "number" ? mergedData.targetPeople : 2;
    return `${dataText(mergedData.time, "时间待定")} · ${dataText(mergedData.location, "地点待定")} · ${tp}人局`;
  }
  if (item.featureType === "skills") {
    return `${dataText(mergedData.price, "方式可聊")} · ${dataText(mergedData.availableTime, "时间可约")}`;
  }
  return item.summaryMeta;
}

function buildDirectConversation(profileId: string): MockConversation {
  const profile = profiles.find((item) => item.id === profileId);
  const name = profile?.nickname ?? "同学";

  return {
    id: `dm-${profileId}`,
    tab: "dm",
    targetId: profileId,
    name,
    initials: profile?.initials ?? name.slice(0, 1),
    lastMessage: "可以开始 mock 私信了",
    lastTime: "刚刚",
    unread: 0,
    meta: "站内私信",
    status: "刚刚",
    participantIds: [getCurrentUserId(), profileId],
    messages: [],
  };
}

function appendDirectTaskCard(
  current: MockStoreState,
  targetId: string,
  taskCard: MessageTaskCardViewModel,
) {
  const actorId = getCurrentUserId();
  if (!targetId || targetId === actorId) return current;

  const createdAtIso = new Date().toISOString();
  const summary = `${taskCard.status} · ${taskCard.title}`;
  const message: MockMessage = {
    id: `task-${taskCard.taskType}-${taskCard.taskId}-${actorId}-${Date.now()}`,
    kind: "task",
    from: "me",
    senderId: actorId,
    text: "",
    time: "刚刚",
    createdAtIso,
    taskCard,
    status: "sent",
  };

  const sourceConversation = current.conversations.find(
    (conversation) => conversation.tab === "dm" && conversation.targetId === targetId,
  ) ?? buildDirectConversation(targetId);
  const nextSourceConversation: MockConversation = {
    ...sourceConversation,
    lastMessage: summary,
    lastTime: "刚刚",
    unread: 0,
    participantIds: sourceConversation.participantIds ?? [actorId, targetId],
    messages: [...sourceConversation.messages, message],
  };
  const conversations = [
    nextSourceConversation,
    ...current.conversations.filter((conversation) => conversation.id !== nextSourceConversation.id),
  ];

  const targetProfile = current.viewerStateByUser[targetId]?.profile
    ?? profiles.find((profile) => profile.id === targetId);
  const targetViewer = current.viewerStateByUser[targetId]
    ?? (targetProfile ? createMockViewerState(targetProfile) : undefined);
  if (!targetViewer) return { ...current, conversations };

  const targetConversation = targetViewer.conversations.find(
    (conversation) => conversation.tab === "dm" && conversation.targetId === actorId,
  );
  const mirroredMessage: MockMessage = { ...message, from: "them" };
  const nextTargetConversation: MockConversation = targetConversation
    ? {
        ...targetConversation,
        lastMessage: summary,
        lastTime: "刚刚",
        unread: targetConversation.unread + 1,
        messages: [...targetConversation.messages, mirroredMessage],
      }
    : {
        id: `dm-${actorId}`,
        tab: "dm",
        targetId: actorId,
        name: current.profile.nickname,
        initials: current.profile.initials,
        lastMessage: summary,
        lastTime: "刚刚",
        unread: 1,
        meta: "站内私信",
        status: "刚刚",
        participantIds: [targetId, actorId],
        messages: [mirroredMessage],
      };

  return {
    ...current,
    conversations,
    viewerStateByUser: {
      ...current.viewerStateByUser,
      [targetId]: {
        ...targetViewer,
        conversations: [
          nextTargetConversation,
          ...targetViewer.conversations.filter((conversation) => conversation.id !== nextTargetConversation.id),
        ],
      },
    },
  };
}

function buildCircleGroupConversation(circle: Circle): MockConversation {
  return {
    id: `group-${circle.slug}`,
    tab: "group",
    targetId: circle.slug,
    name: circle.name,
    initials: circle.shortName.slice(0, 1),
    avatarMediaId: circle.avatarMediaId ?? null,
    avatarUrl: circle.avatarUrl ?? null,
    lastMessage: `${circle.name} 群聊已恢复到本地 mock 列表。`,
    lastTime: "刚刚",
    unread: 0,
    meta: `来自 ${circle.name}`,
    status: "圈子群聊",
    messages: [
      {
        id: `group-${circle.slug}-${Date.now()}`,
        from: "them",
        text: `欢迎来到 ${circle.name} 的圈子群聊。加入圈子即加入该群聊，退出圈子后会同步退出。`,
        time: "刚刚",
      },
    ],
  };
}

function buildBuddyGroupConversation(matchId: string, title: string): MockConversation {
  return {
    id: `buddy-group-${matchId}`,
    tab: "group",
    targetId: `buddy-${matchId}`,
    name: title.trim() || "搭子小队",
    initials: "搭",
    lastMessage: "搭子小队聊天已创建，只包含本次搭子的发起人和已加入成员。",
    lastTime: "刚刚",
    unread: 0,
    meta: "来自 寻找搭子 · 搭子小队",
    status: "搭子小队",
    messages: [
      {
        id: `buddy-group-${matchId}-${Date.now()}`,
        from: "them",
        text: "加入后会进入本次搭子的小队聊天，不是公开圈子群。",
        time: "刚刚",
      },
    ],
  };
}

function appendMockWorkflowEvent(
  current: MockStoreState,
  input: {
    workflowId: string;
    action: string;
    toStage: MockWorkflowRecord["stage"];
    fromStage?: MockWorkflowRecord["stage"];
    reason?: string;
  },
) {
  const now = new Date().toISOString();
  return {
    ...current,
    workflowEvents: [
      {
        id: `workflow-event-${input.workflowId}-${input.action}-${Date.now()}`,
        workflowId: input.workflowId,
        actorId: getCurrentUserId(),
        action: input.action,
        fromStage: input.fromStage,
        toStage: input.toStage,
        reason: input.reason,
        createdAt: now,
      },
      ...current.workflowEvents,
    ],
  };
}

function createMockSkillBooking(
  current: MockStoreState,
  serviceId: string,
  preferredTime: string,
  note: string,
) {
  const post = getFunctionPostById(current, serviceId);
  const participantId = getCurrentUserId();
  if (
    !post ||
    post.featureType !== "skills" ||
    post.authorId === participantId ||
    preferredTime.trim().length < 2 ||
    current.workflows.some(
      (workflow) =>
        workflow.entityType === "skills" &&
        workflow.entityId === serviceId &&
        workflow.participantId === participantId &&
        ["pending", "active", "awaiting_confirmation"].includes(workflow.status),
    )
  ) {
    return current;
  }
  const now = new Date().toISOString();
  const workflow: MockWorkflowRecord = {
    id: `workflow-skills-${serviceId}-${participantId}-${Date.now()}`,
    entityType: "skills",
    entityId: serviceId,
    ownerId: post.authorId,
    participantId,
    status: "pending",
    stage: "request_pending",
    version: 1,
    payload: { preferredTime: preferredTime.trim(), note: note.trim() },
    createdAt: now,
    updatedAt: now,
  };
  const notification = createWorkflowNotification({
    eventKey: `skills-request:${workflow.id}`,
    recipientId: post.authorId,
    action: "提交了技能预约",
    postId: serviceId,
    postTitle: post.title,
  });
  let next = appendMockWorkflowEvent(
    {
      ...current,
      workflows: [workflow, ...current.workflows],
      functionInteractions: {
        ...current.functionInteractions,
        reservedSkillIds: addUnique(current.functionInteractions.reservedSkillIds, serviceId),
      },
      notifications: prependNotification(current.notifications, notification),
    },
    { workflowId: workflow.id, action: "create", toStage: "request_pending" },
  );
  next = appendDirectTaskCard(next, post.authorId, {
    taskId: serviceId,
    workflowId: workflow.id,
    taskType: "skills",
    title: post.title,
    status: "预约申请 · 待服务者处理",
    stage: "request_pending",
    href: `/me/tasks?workflow=${workflow.id}`,
  });
  const conversationId = next.conversations.find(
    (conversation) => conversation.tab === "dm" && conversation.targetId === post.authorId,
  )?.id;
  return {
    ...next,
    workflows: next.workflows.map((item) =>
      item.id === workflow.id ? { ...item, conversationId } : item,
    ),
  };
}

function joinMockBuddy(current: MockStoreState, matchId: string) {
  const post = getFunctionPostById(current, matchId);
  const participantId = getCurrentUserId();
  if (!post || post.featureType !== "buddy" || post.authorId === participantId) return current;
  if (
    current.workflows.some(
      (workflow) =>
        workflow.entityType === "buddy" &&
        workflow.entityId === matchId &&
        workflow.participantId === participantId &&
        ["pending", "active", "awaiting_confirmation"].includes(workflow.status),
    )
  ) return current;
  const blocked = current.blockedUserIds.includes(post.authorId)
    || current.viewerStateByUser[post.authorId]?.blockedUserIds.includes(participantId);
  if (blocked) return current;
  const currentPeople = typeof post.functionData.currentPeople === "number" ? post.functionData.currentPeople : 1;
  const targetPeople = typeof post.functionData.targetPeople === "number" ? post.functionData.targetPeople : 2;
  if (currentPeople >= targetPeople) return current;
  const now = new Date().toISOString();
  const workflow: MockWorkflowRecord = {
    id: `workflow-buddy-${matchId}-${participantId}-${Date.now()}`,
    entityType: "buddy",
    entityId: matchId,
    ownerId: post.authorId,
    participantId,
    status: "pending",
    stage: "request_pending",
    version: 1,
    payload: {},
    createdAt: now,
    updatedAt: now,
  };
  const notification = createWorkflowNotification({
    eventKey: `buddy-request:${workflow.id}`,
    recipientId: post.authorId,
    action: "申请加入你的搭子活动",
    postId: matchId,
    postTitle: post.title,
  });
  let next = appendMockWorkflowEvent(
    {
      ...current,
      workflows: [workflow, ...current.workflows],
      notifications: prependNotification(current.notifications, notification),
    },
    { workflowId: workflow.id, action: "create", toStage: "request_pending" },
  );
  return next;
}

function mockWorkflowActionLabel(action: WorkflowActionName) {
  const labels: Record<WorkflowActionName, string> = {
    accept: "接受了协作申请",
    reject: "未接受协作申请",
    handoff: "已标记完成交接",
    submit_completion: "已提交完成，等待确认",
    confirm: "已确认协作完成",
    confirm_clue: "已确认通过线索找回物品",
    end: "已结束搭子活动，等待成员确认",
    decline: "标记未参加本次活动",
    leave: "退出了本次搭子",
    cancel: "取消了本次协作",
  };
  return labels[action];
}

function applyCampusRealLifePostAction(
  entry: MockFunctionPost,
  workflow: MockWorkflowRecord,
  action: WorkflowActionName,
  nextStage: WorkflowStage,
) {
  if (entry.detailId !== workflow.entityId) return entry;
  if (workflow.entityType === "errand") {
    const status = action === "accept"
      ? "进行中"
      : action === "submit_completion"
        ? "待确认"
        : nextStage === "completed"
          ? "已完成"
          : action === "cancel" && workflow.stage === "accepted"
            ? "待接单"
            : entry.status;
    return {
      ...entry,
      status: status as ExpirableStatus,
      functionData: { ...entry.functionData, status },
    };
  }
  if (workflow.entityType === "buddy") {
    const currentPeople = Math.max(
      1,
      typeof entry.functionData.currentPeople === "number"
        ? entry.functionData.currentPeople
        : 1,
    );
    const targetPeople = Math.max(
      2,
      typeof entry.functionData.targetPeople === "number"
        ? entry.functionData.targetPeople
        : 2,
    );
    const people = action === "accept"
      ? Math.min(targetPeople, currentPeople + 1)
      : action === "leave"
        ? Math.max(1, currentPeople - 1)
        : currentPeople;
    const status = people >= targetPeople ? "已满员" : "active";
    return {
      ...entry,
      status: status as ExpirableStatus,
      functionData: { ...entry.functionData, currentPeople: people, status },
    };
  }
  return entry;
}

function actOnMockWorkflowState(
  current: MockStoreState,
  workflowId: string,
  action: WorkflowActionName,
  reason = "",
) {
  const selected = current.workflows.find((workflow) => workflow.id === workflowId);
  if (!selected || ["completed", "cancelled"].includes(selected.status)) return current;
  const actorId = getCurrentUserId();
  const role: WorkflowRole | null =
    selected.ownerId === actorId
      ? "owner"
      : selected.participantId === actorId
        ? "participant"
        : null;
  if (!role || (["cancel", "leave"].includes(action) && reason.trim().length < 2)) return current;
  const now = new Date().toISOString();
  const post = getFunctionPostById(current, selected.entityId);
  if (!post) return current;

  if (
    selected.entityType === "buddy" &&
    role === "owner" &&
    (action === "end" || action === "cancel")
  ) {
    const nextStage: WorkflowStage =
      action === "end" ? "confirmation_pending" : "cancelled";
    const affected = current.workflows.filter(
      (workflow) =>
        workflow.entityType === "buddy" &&
        workflow.entityId === selected.entityId &&
        workflow.stage === "joined",
    );
    let notifications = current.notifications;
    let workflowEvents = current.workflowEvents;
    for (const workflow of affected) {
      const notification = createWorkflowNotification({
        eventKey: `buddy-${action}:${workflow.id}`,
        recipientId: workflow.participantId,
        action: action === "end" ? "结束了搭子活动，请确认是否参加" : "取消了搭子活动",
        postId: workflow.entityId,
        postTitle: post.title,
      });
      notifications = prependNotification(notifications, notification);
      workflowEvents = [
        {
          id: `workflow-event-${workflow.id}-${action}-${Date.now()}`,
          workflowId: workflow.id,
          actorId,
          action,
          fromStage: workflow.stage,
          toStage: nextStage,
          reason: reason.trim() || undefined,
          createdAt: now,
        },
        ...workflowEvents,
      ];
    }
    return {
      ...current,
      workflows: current.workflows.map((workflow) =>
        affected.some((item) => item.id === workflow.id)
          ? {
              ...workflow,
              stage: nextStage,
              status: workflowStageStatus(nextStage),
              version: workflow.version + 1,
              cancelReason: action === "cancel" ? reason.trim() : undefined,
              updatedAt: now,
            }
          : workflow,
      ),
      workflowEvents,
      notifications,
      functionPosts: current.functionPosts.map((entry) =>
        entry.detailId === selected.entityId
          ? {
              ...entry,
              status: action === "end" ? "已完成" : "已关闭",
              functionData: {
                ...entry.functionData,
                status: action === "end" ? "已完成" : "已关闭",
              },
            }
          : entry,
      ),
    };
  }

  const transition = resolveWorkflowTransition({
    type: selected.entityType,
    stage: selected.stage,
    role,
    action,
  });
  if (!transition) return current;
  const buddyAcceptance =
    selected.entityType === "buddy" && action === "accept" && transition.nextStage === "joined";
  const buddyGroup = buddyAcceptance
    ? current.conversations.find((conversation) => conversation.id === `buddy-group-${selected.entityId}`)
      ?? {
        ...buildBuddyGroupConversation(selected.entityId, post.title),
        participantIds: [selected.ownerId, selected.participantId].filter(Boolean) as string[],
      }
    : null;
  const updated: MockWorkflowRecord = {
    ...selected,
    stage: transition.nextStage,
    status: transition.nextStatus,
    conversationId: buddyGroup?.id ?? selected.conversationId,
    version: selected.version + 1,
    cancelReason: transition.nextStatus === "cancelled" ? reason.trim() : undefined,
    completedAt: transition.nextStatus === "completed" ? now : selected.completedAt,
    updatedAt: now,
  };
  const targetPeople = Math.max(
    2,
    typeof post.functionData.targetPeople === "number" ? post.functionData.targetPeople : 2,
  );
  const currentPeople = Math.max(
    1,
    typeof post.functionData.currentPeople === "number" ? post.functionData.currentPeople : 1,
  );
  const buddyBecomesFull = buddyAcceptance && currentPeople + 1 >= targetPeople;
  const superseded = current.workflows.filter(
    (workflow) =>
      workflow.id !== selected.id &&
      workflow.entityType === selected.entityType &&
      workflow.entityId === selected.entityId &&
      workflow.stage === "request_pending" &&
      action === "accept" &&
      (selected.entityType === "errand" || buddyBecomesFull),
  );
  const nextWorkflows = current.workflows.map((workflow) => {
    if (workflow.id === selected.id) return updated;
    if (!superseded.some((candidate) => candidate.id === workflow.id)) return workflow;
    return {
      ...workflow,
      stage: "rejected" as const,
      status: "cancelled" as const,
      cancelReason: selected.entityType === "errand"
        ? "发起人已接受其他同学的响应"
        : "搭子活动名额已满",
      version: workflow.version + 1,
      updatedAt: now,
    };
  });
  const recipientId = role === "owner" ? selected.participantId : selected.ownerId;
  const notification = createWorkflowNotification({
    eventKey: `workflow-${action}:${selected.id}:${updated.version}`,
    recipientId,
    action: mockWorkflowActionLabel(action),
    postId: selected.entityId,
    postTitle: post.title,
  });
  let next = appendMockWorkflowEvent(
    {
      ...current,
      workflows: nextWorkflows,
      notifications: prependNotification(current.notifications, notification),
      functionInteractions: {
        ...current.functionInteractions,
        reservedSkillIds:
          selected.entityType === "skills" &&
          ["cancelled", "rejected"].includes(transition.nextStage)
            ? removeValue(current.functionInteractions.reservedSkillIds, selected.entityId)
            : current.functionInteractions.reservedSkillIds,
        joinedBuddyIds:
          selected.entityType === "buddy" && action === "accept"
            ? addUnique(current.functionInteractions.joinedBuddyIds, selected.entityId)
            : selected.entityType === "buddy" && ["leave", "decline"].includes(action)
              ? removeValue(current.functionInteractions.joinedBuddyIds, selected.entityId)
              : current.functionInteractions.joinedBuddyIds,
        acceptedErrandIds:
          selected.entityType === "errand" && action === "accept"
            ? addUnique(current.functionInteractions.acceptedErrandIds, selected.entityId)
            : selected.entityType === "errand" && action === "cancel" && selected.stage === "accepted"
              ? removeValue(current.functionInteractions.acceptedErrandIds, selected.entityId)
              : current.functionInteractions.acceptedErrandIds,
        errandStatusById:
          selected.entityType === "errand"
            ? {
                ...current.functionInteractions.errandStatusById,
                [selected.entityId]:
                  action === "accept"
                    ? "进行中"
                    : action === "submit_completion"
                      ? "待确认"
                      : transition.nextStage === "completed"
                        ? "已完成"
                        : action === "cancel" && selected.stage === "accepted"
                          ? "待接单"
                          : current.functionInteractions.errandStatusById[selected.entityId] ?? "待接单",
              }
            : current.functionInteractions.errandStatusById,
      },
      functionPosts: current.functionPosts.map((entry) =>
        applyCampusRealLifePostAction(entry, selected, action, transition.nextStage),
      ),
      errandAssignments:
        selected.entityType === "errand" && action === "accept" && selected.participantId
          ? [
              {
                id: selected.id,
                taskId: selected.entityId,
                publisherId: selected.ownerId,
                runnerId: selected.participantId,
                status: "in_progress" as const,
                createdAt: selected.createdAt,
                updatedAt: now,
              },
              ...current.errandAssignments.filter((assignment) => assignment.taskId !== selected.entityId),
            ]
          : current.errandAssignments.map((assignment) =>
              assignment.taskId === selected.entityId && assignment.runnerId === selected.participantId
                ? {
                    ...assignment,
                    status:
                      action === "submit_completion"
                        ? "awaiting_confirmation" as const
                        : transition.nextStage === "completed"
                          ? "completed" as const
                          : action === "cancel" && selected.stage === "accepted"
                            ? "cancelled" as const
                            : assignment.status,
                    updatedAt: now,
                  }
                : assignment,
            ),
      conversations:
        buddyGroup
          ? [buddyGroup, ...current.conversations.filter((conversation) => conversation.id !== buddyGroup.id)]
          : selected.entityType === "buddy" && action === "leave" && selected.conversationId?.startsWith("buddy-group-")
          ? current.conversations.filter((conversation) => conversation.id !== selected.conversationId)
          : current.conversations,
    },
    {
      workflowId: selected.id,
      action,
      fromStage: selected.stage,
      toStage: transition.nextStage,
      reason: reason.trim() || undefined,
    },
  );
  for (const candidate of superseded) {
    const reasonText = selected.entityType === "errand"
      ? "发起人已接受其他同学的响应"
      : "搭子活动名额已满";
    next = appendMockWorkflowEvent(
      {
        ...next,
        notifications: prependNotification(next.notifications, createWorkflowNotification({
          eventKey: `workflow-superseded:${candidate.id}`,
          recipientId: candidate.participantId,
          action: reasonText,
          postId: candidate.entityId,
          postTitle: post.title,
        })),
      },
      {
        workflowId: candidate.id,
        action: "superseded",
        fromStage: candidate.stage,
        toStage: "rejected",
        reason: reasonText,
      },
    );
  }
  if (buddyGroup && selected.participantId) {
    const targetViewer = next.viewerStateByUser[selected.participantId];
    if (targetViewer) {
      next = {
        ...next,
        viewerStateByUser: {
          ...next.viewerStateByUser,
          [selected.participantId]: {
            ...targetViewer,
            conversations: [
              buddyGroup,
              ...targetViewer.conversations.filter((conversation) => conversation.id !== buddyGroup.id),
            ],
          },
        },
      };
    }
  }
  if (
    (selected.entityType === "errand" || selected.entityType === "buddy") &&
    selected.stage === "request_pending" &&
    action !== "accept"
  ) return next;

  if (updated.conversationId?.startsWith("buddy-group-")) {
    const taskCard: MessageTaskCardViewModel = {
      taskId: selected.entityId,
      taskType: selected.entityType,
      title: post.title,
      status: mockWorkflowActionLabel(action),
      stage: transition.nextStage,
      href: "/me/tasks",
    };
    const message: MockMessage = {
      id: `task-${selected.id}-${updated.version}`,
      kind: "task",
      senderId: actorId,
      from: "me",
      text: "",
      time: "刚刚",
      createdAtIso: now,
      taskCard,
      status: "sent",
    };
    next = {
      ...next,
      conversations: next.conversations.map((conversation) =>
        conversation.id === updated.conversationId
          ? {
              ...conversation,
              lastMessage: `${taskCard.status} · ${taskCard.title}`,
              lastTime: "刚刚",
              messages: [...conversation.messages, message],
            }
          : conversation,
      ),
    };
  } else {
    next = appendDirectTaskCard(next, recipientId, {
      taskId: selected.entityId,
      workflowId: selected.id,
      taskType: selected.entityType,
      title: post.title,
      status: mockWorkflowActionLabel(action),
      stage: transition.nextStage,
      href: `/me/tasks?workflow=${selected.id}`,
    });
    if (!updated.conversationId) {
      const conversationId = next.conversations.find(
        (conversation) => conversation.tab === "dm" && conversation.targetId === recipientId,
      )?.id;
      if (conversationId) {
        next = {
          ...next,
          workflows: next.workflows.map((workflow) =>
            workflow.id === selected.id ? { ...workflow, conversationId } : workflow,
          ),
        };
      }
    }
  }
  return next;
}

function upsertCircleGroupConversation(current: MockStoreState, slug: string) {
  const circle = findCircleInState(current, slug);
  if (!circle) {
    return current;
  }

  const existing = current.conversations.find(
    (conversation) => conversation.tab === "group" && conversation.targetId === slug,
  );

  if (existing) {
    return {
      ...current,
      conversations: [
        { ...existing, blocked: false },
        ...current.conversations.filter((conversation) => conversation.id !== existing.id),
      ],
    };
  }

  return {
    ...current,
    conversations: [buildCircleGroupConversation(circle), ...current.conversations],
  };
}

function buildCircleSlug(name: string) {
  const compact = name
    .trim()
    .toLowerCase()
    .replace(/[^\da-z]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return compact ? `local-${compact}-${Date.now()}` : `local-circle-${Date.now()}`;
}

function createLocalCircle(input: CreateCircleInput): Circle {
  const name = input.name.trim();
  const description = input.description.trim();
  const profileName = getProfileName(getCurrentUserId());
  const tags = input.tags.length > 0 ? input.tags : [input.category];

  return {
    slug: buildCircleSlug(name),
    name,
    shortName: name.slice(0, 2) || "圈子",
    description,
    category: input.category,
    type: "user",
    access: input.access,
    campus: "广外校园",
    members: 1,
    heat: "新圈子",
    activeToday: 1,
    ownerName: profileName,
    ownerId: getCurrentUserId(),
    isOfficial: false,
    visibility: "public",
    password: "",
    adminIds: [],
    memberIds: [getCurrentUserId()],
    joinRequests: [],
    checkInCount: 0,
    customNotice: input.rules.trim() || "这是本地 mock 创建的圈子，圈主可以在圈子详情里继续调整设置。",
    rules: input.rules.trim(),
    announcement: "圈子已公开创建，可以邀请同学加入并开始讨论。",
    verified: false,
    createdAt: new Date().toISOString().slice(0, 10),
    coverNote: description,
    tags,
    accent: "mint",
    auditStatus: "approved",
    lifecycleStatus: "active",
  };
}

function findCircleInState(current: MockStoreState, slug: string) {
  return [...circles, ...current.createdCircles].find((circle) => circle.slug === slug);
}

function withCircleSettings(
  current: MockStoreState,
  slug: string,
  updates: MockCircleSettings | ((settings: MockCircleSettings) => MockCircleSettings),
) {
  const existing = current.circleSettings[slug] ?? {};
  const nextSettings = typeof updates === "function" ? updates(existing) : { ...existing, ...updates };

  return {
    ...current,
    circleSettings: {
      ...current.circleSettings,
      [slug]: nextSettings,
    },
  };
}

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

export function useMockStore() {
  const [state, setState] = useState<MockStoreState>(() => readMockStoreFromStorage());
  const stateRef = useRef(state);
  const [ready, setReady] = useState(false);
  stateRef.current = state;

  useEffect(() => {
    const initialState = readMockStoreFromStorage();
    stateRef.current = initialState;
    setState(initialState);
    setReady(true);

    function syncFromStorage() {
      const nextState = readMockStoreFromStorage();
      stateRef.current = nextState;
      setState(nextState);
    }

    window.addEventListener("storage", syncFromStorage);
    window.addEventListener(MOCK_STORE_EVENT, syncFromStorage);
    const channel = getStoreChannel();
    channel?.addEventListener("message", syncFromStorage);

    return () => {
      window.removeEventListener("storage", syncFromStorage);
      window.removeEventListener(MOCK_STORE_EVENT, syncFromStorage);
      channel?.removeEventListener("message", syncFromStorage);
    };
  }, []);

  const commit = useCallback((recipe: (current: MockStoreState) => MockStoreState) => {
    const actorId = getCurrentUserId();
    const recipeNext = recipe(stateRef.current);
    const badgeResult = evaluateUserBadges(recipeNext, actorId);
    const notifications = badgeResult.newlyAwarded.reduce((items, badge) => prependNotification(items, {
      id: `notice-badge-${actorId}-${badge.id}`,
      recipientId: actorId,
      eventKey: `badge-award:${actorId}:${badge.id}`,
      category: "system",
      subtype: "system",
      actorName: "成长记录",
      actorInitials: "章",
      action: `获得了「${badge.name}」徽章`,
      time: "刚刚",
      read: false,
    }), recipeNext.notifications);
    const next = { ...recipeNext, userBadges: badgeResult.badges, notifications };
    stateRef.current = next;
    setState(next);

    try {
      persistMockStore(next);
      queueMicrotask(dispatchMockStoreChange);
    } catch {
      // UI state still updates even if browser storage is unavailable.
    }
  }, []);

  // Receives heartbeats from the shell activity tracker (which stays mock-free)
  // in local/mock mode so active-time / growth recording keeps working.
  useEffect(() => {
    function onActivityEvent(event: Event) {
      const seconds = (event as CustomEvent<{ seconds?: number }>).detail?.seconds ?? 0;
      if (!Number.isFinite(seconds) || seconds <= 0) return;
      const userId = getCurrentUserId();
      const day = new Date().toISOString().slice(0, 10);
      commit((current) => {
        const existing = current.activityByUser[userId] ?? { activeSeconds: 0, activeDays: [] as string[] };
        return {
          ...current,
          activityByUser: {
            ...current.activityByUser,
            [userId]: {
              activeSeconds: existing.activeSeconds + Math.min(60, Math.round(seconds)),
              activeDays: Array.from(new Set([...existing.activeDays, day])),
              lastActiveAt: new Date().toISOString(),
            },
          },
        };
      });
    }
    window.addEventListener("gdufs-record-active-time", onActivityEvent);
    return () => window.removeEventListener("gdufs-record-active-time", onActivityEvent);
  }, [commit]);

  const actions = useMemo(
    () => ({
      registerMediaAssets(assets: MediaAsset[]) {
        if (assets.length === 0) return;
        commit((current) => ({
          ...current,
          mediaAssets: {
            ...current.mediaAssets,
            ...Object.fromEntries(assets.map((asset) => [asset.id, asset])),
          },
        }));
      },
      recordActiveTime(seconds: number) {
        if (!Number.isFinite(seconds) || seconds <= 0) return;
        const userId = getCurrentUserId();
        const day = new Date().toISOString().slice(0, 10);
        commit((current) => {
          const existing = current.activityByUser[userId] ?? { activeSeconds: 0, activeDays: [] };
          return {
            ...current,
            activityByUser: {
              ...current.activityByUser,
              [userId]: {
                activeSeconds: existing.activeSeconds + Math.min(60, Math.round(seconds)),
                activeDays: Array.from(new Set([...existing.activeDays, day])),
                lastActiveAt: new Date().toISOString(),
              },
            },
          };
        });
      },
      evaluateCurrentUserBadges() {
        commit((current) => current);
      },
      setPrimaryBadge(badgeId: string) {
        const userId = getCurrentUserId();
        commit((current) => {
          const definition = BADGE_DEFINITIONS.find((item) => item.id === badgeId);
          const canShowcase = definition && definition.kind !== "certification" && definition.kind !== "role";
          const isEarned = current.userBadges.some((badge) => badge.userId === userId && badge.badgeId === badgeId && badge.status === "active");
          if (!canShowcase || !isEarned) return current;
          return {
            ...current,
            userBadges: current.userBadges.map((badge) => badge.userId === userId ? { ...badge, visible: badge.badgeId === badgeId ? true : badge.visible, isPrimary: badge.badgeId === badgeId, showcaseSlot: badge.badgeId === badgeId ? 1 : badge.showcaseSlot === 1 ? undefined : badge.showcaseSlot } : badge),
          };
        });
      },
      setBadgeShowcaseSlot(badgeId: string, slot: 1 | 2 | 3 | null) {
        const userId = getCurrentUserId();
        commit((current) => {
          const definition = BADGE_DEFINITIONS.find((item) => item.id === badgeId);
          const canShowcase = definition && definition.kind !== "certification" && definition.kind !== "role";
          const isEarned = current.userBadges.some((badge) => badge.userId === userId && badge.badgeId === badgeId && badge.status === "active");
          if (slot && (!canShowcase || !isEarned)) return current;
          const selectedPreviousSlot = current.userBadges.find(
            (badge) => badge.userId === userId && badge.badgeId === badgeId,
          )?.showcaseSlot;
          return {
            ...current,
            userBadges: current.userBadges.map((badge) => {
              if (badge.userId !== userId) return badge;
              if (slot && badge.showcaseSlot === slot && badge.badgeId !== badgeId)
                return {
                  ...badge,
                  showcaseSlot: selectedPreviousSlot,
                  isPrimary: selectedPreviousSlot === 1,
                };
              if (badge.badgeId !== badgeId) return badge;
              return {
                ...badge,
                visible: slot ? true : badge.visible,
                showcaseSlot: slot ?? undefined,
                isPrimary: slot === 1,
              };
            }),
          };
        });
      },
      setBadgeShowcaseLayout(
        layout: Array<{
          slot: 1 | 2 | 3;
          badgeId: string | null;
        }>,
      ) {
        const userId = getCurrentUserId();
        commit((current) => {
          const normalized = ([1, 2, 3] as const).map((slot) => ({
            slot,
            badgeId:
              layout.find((entry) => entry.slot === slot)?.badgeId ?? null,
          }));
          const selectedIds = normalized
            .map((entry) => entry.badgeId)
            .filter((badgeId): badgeId is string => Boolean(badgeId));
          if (new Set(selectedIds).size !== selectedIds.length) return current;

          const canSave = selectedIds.every((badgeId) => {
            const definition = BADGE_DEFINITIONS.find(
              (item) => item.id === badgeId,
            );
            const record = current.userBadges.find(
              (badge) =>
                badge.userId === userId &&
                badge.badgeId === badgeId &&
                badge.status === "active",
            );
            return (
              definition?.showcasePolicy === "public_optional" &&
              Boolean(record)
            );
          });
          if (!canSave) return current;

          const slotByBadgeId = new Map(
            normalized
              .filter(
                (
                  entry,
                ): entry is { slot: 1 | 2 | 3; badgeId: string } =>
                  Boolean(entry.badgeId),
              )
              .map((entry) => [entry.badgeId, entry.slot]),
          );
          return {
            ...current,
            userBadges: current.userBadges.map((badge) => {
              if (badge.userId !== userId) return badge;
              const slot = slotByBadgeId.get(badge.badgeId);
              return {
                ...badge,
                visible: slot ? true : badge.visible,
                showcaseSlot: slot,
                isPrimary: slot === 1,
              };
            }),
          };
        });
      },
      toggleBadgeVisibility(badgeId: string) {
        const userId = getCurrentUserId();
        commit((current) => ({
          ...current,
          userBadges: current.userBadges.map((badge) => badge.userId === userId && badge.badgeId === badgeId ? { ...badge, visible: !badge.visible, isPrimary: badge.visible ? false : badge.isPrimary } : badge),
        }));
      },
      updateProfile(updates: Partial<Profile>) {
        commit((current) => ({
          ...current,
          profile: {
            ...current.profile,
            ...updates,
            privacySettings: {
              ...current.profile.privacySettings,
              ...updates.privacySettings,
              fieldVisibility: {
                ...current.profile.privacySettings.fieldVisibility,
                ...updates.privacySettings?.fieldVisibility,
              },
            },
          },
        }));
      },
      updatePrivateProfile(
        value: PrivateAddress | Omit<PrivateProfileDetails, "updatedAt">,
      ) {
        commit((current) => ({
          ...current,
          privateProfile: {
            ...(current.privateProfile ?? createEmptyPrivateProfile()),
            ...("address" in value
              ? {
                  address: { ...value.address },
                  campusAddress: { ...value.campusAddress },
                  socialAccounts: { ...value.socialAccounts },
                }
              : { address: { ...value } }),
            updatedAt: new Date().toISOString(),
          },
        }));
      },
      setUserRemark(profileId: string, remarkName: string, currentName: string) {
        const cleanRemark = remarkName.trim();
        if (!profileId || !cleanRemark) {
          return;
        }

        commit((current) => {
          const existing = current.userRemarks[profileId];
          const profile = profiles.find((item) => item.id === profileId);
          const resolvedCurrentName = currentName.trim() || profile?.nickname || existing?.currentName || "同学";

          return {
            ...current,
            userRemarks: {
              ...current.userRemarks,
              [profileId]: {
                remarkName: cleanRemark,
                originalName: existing?.originalName || resolvedCurrentName,
                currentName: resolvedCurrentName,
                updatedAt: nowText(),
                pinned: existing?.pinned ?? false,
              },
            },
          };
        });
      },
      clearUserRemark(profileId: string) {
        commit((current) => {
          const existing = current.userRemarks[profileId];
          if (existing?.pinned) {
            return {
              ...current,
              userRemarks: {
                ...current.userRemarks,
                [profileId]: {
                  ...existing,
                  remarkName: "",
                  updatedAt: nowText(),
                },
              },
            };
          }
          const { [profileId]: _removed, ...rest } = current.userRemarks;

          return {
            ...current,
            userRemarks: rest,
          };
        });
      },
      setContactPinned(
        profileId: string,
        pinned: boolean,
        currentName: string,
      ) {
        if (!profileId) return;
        commit((current) => {
          const existing = current.userRemarks[profileId];
          if (!pinned && !existing?.remarkName) {
            const { [profileId]: _removed, ...rest } = current.userRemarks;
            return { ...current, userRemarks: rest };
          }
          const profile = profiles.find((item) => item.id === profileId);
          const resolvedCurrentName =
            currentName.trim() ||
            profile?.nickname ||
            existing?.currentName ||
            "同学";
          return {
            ...current,
            userRemarks: {
              ...current.userRemarks,
              [profileId]: {
                remarkName: existing?.remarkName ?? "",
                originalName: existing?.originalName || resolvedCurrentName,
                currentName: resolvedCurrentName,
                updatedAt: nowText(),
                pinned,
              },
            },
          };
        });
      },
      saveDraft(input: {
        id?: string;
        type: MockDraftType;
        circleSlug?: string;
        title: string;
        summary: string;
        payload: Record<string, unknown>;
      }) {
        const draft: MockDraftRecord = {
          id: input.id ?? `draft-${Date.now()}`,
          type: input.type,
          circleSlug: input.circleSlug,
          title: input.title.trim() || "未命名草稿",
          summary: input.summary.trim() || "还没有写内容",
          payload: input.payload,
          savedAt: "刚刚",
        };
        commit((current) => ({
          ...current,
          drafts: [draft, ...current.drafts.filter((item) => item.id !== draft.id)],
        }));
        return draft;
      },
      deleteDraft(draftId: string) {
        commit((current) => {
          const draft = current.drafts.find((item) => item.id === draftId);
          const assets = Array.isArray(draft?.payload.mediaAssets) ? draft.payload.mediaAssets as MediaAsset[] : [];
          assets.forEach((asset) => void deleteMediaBlob(asset.id).catch(() => undefined));
          return { ...current, drafts: current.drafts.filter((item) => item.id !== draftId) };
        });
      },
      addReportRecord(input: {
        targetType: MockReportTargetType;
        targetId?: string;
        targetTitle: string;
        reason: string;
        detail?: string;
        handlingNote?: string;
      }) {
        const record: MockReportRecord = {
          id: `report-${Date.now()}`,
          targetType: input.targetType,
          targetId: input.targetId,
          targetTitle: input.targetTitle.trim() || "未命名对象",
          reason: input.reason.trim() || "其他",
          detail: input.detail?.trim() || undefined,
          status: "已收到",
          createdAt: "刚刚",
          handlingNote: input.handlingNote ?? "已收到你的反馈，后续真实审核后台接入后会继续处理。",
        };
        commit((current) => ({
          ...current,
          reportRecords: [record, ...current.reportRecords],
        }));
        return record;
      },
      updateReportStatusMock(reportId: string, status: MockReportStatus) {
        commit((current) => ({
          ...current,
          reportRecords: current.reportRecords.map((record) =>
            record.id === reportId
              ? {
                  ...record,
                  status,
                  handlingNote:
                    status === "已处理"
                      ? "已完成 mock 处理。真实审核系统接入前不会产生实际处罚。"
                      : status === "处理中"
                        ? "已进入 mock 处理队列。"
                        : "已收到你的反馈，后续真实审核后台接入后会继续处理。",
                }
              : record,
          ),
        }));
      },
      updatePrivacy(updates: Partial<PrivacySettings>) {
        commit((current) => ({
          ...current,
          profile: {
            ...current.profile,
            privacySettings: {
              ...current.profile.privacySettings,
              ...updates,
            },
          },
        }));
      },
      addPost(input: PublishDraftInput) {
        if (input.sourceType === "circle") {
          const circle = getCircleFromStore(stateRef.current, input.sourceSlug ?? "");
          if (!canPublishToCircle(circle, {
            id: getCurrentUserId(),
            joinedCircleSlugs: stateRef.current.joinedCircleSlugs,
          })) return null;
        }
        const item = createLocalPost(input);
        commit((current) => {
          const next = {
            ...current,
            myPosts: [item, ...current.myPosts],
            mediaAssets: {
              ...current.mediaAssets,
              ...Object.fromEntries((input.mediaAssets ?? []).map((asset) => [asset.id, asset])),
            },
          };
          return input.sourceType === "circle" && input.sourceSlug
            ? {
                ...next,
                circleContributionEvents: appendCircleContribution(next, {
                  eventKey: `circle-post:${item.detailId}`,
                  circleSlug: input.sourceSlug,
                  userId: getCurrentUserId(),
                  type: "approved_post",
                  entityId: item.detailId,
                }),
              }
            : next;
        });
        return item;
      },
      publishFunctionContent(input: PublishFunctionInput) {
        const item = createLocalFunctionPost(input);
        commit((current) => ({
          ...current,
          functionPosts: [item, ...current.functionPosts],
          mediaAssets: {
            ...current.mediaAssets,
            ...Object.fromEntries((input.mediaAssets ?? []).map((asset) => [asset.id, asset])),
          },
        }));
        return item;
      },
      createCircle(input: CreateCircleInput) {
        const eligibility = getCircleCreationEligibility(stateRef.current, getCurrentUserId());
        if (!eligibility.canCreate) return null;
        const circle = createLocalCircle(input);
        commit((current) => ({
          ...current,
          createdCircles: [circle, ...current.createdCircles],
          joinedCircleSlugs: Array.from(new Set([circle.slug, ...current.joinedCircleSlugs])),
          conversations: [buildCircleGroupConversation(circle), ...current.conversations],
          notifications: [
            {
              id: `notice-circle-${circle.slug}`,
              recipientId: getCurrentUserId(),
              eventKey: `system:circle-created:${getCurrentUserId()}:${circle.slug}`,
              category: "system",
              actorName: "圈子创建",
              actorInitials: "圈",
              action: `${circle.name} 已创建并公开展示，你现在是圈主。`,
              time: "刚刚",
              read: false,
            },
            ...current.notifications,
          ],
        }));
        return circle;
      },
      archiveCircle(slug: string) {
        let archived = false;
        commit((current) => {
          const circle = findCircleInState(current, slug);
          if (
            !circle ||
            isOfficialCircle(circle) ||
            circle.ownerId !== getCurrentUserId() ||
            circle.lifecycleStatus === "archived"
          ) {
            return current;
          }
          archived = true;
          const archivedAt = new Date().toISOString();
          return {
            ...current,
            circleSettings: {
              ...current.circleSettings,
              [slug]: {
                ...current.circleSettings[slug],
                lifecycleStatus: "archived" as const,
                archivedAt,
                archiveReason: "圈主主动删除圈子",
              },
            },
            createdCircles: current.createdCircles.map((item) =>
              item.slug === slug
                ? {
                    ...item,
                    lifecycleStatus: "archived" as const,
                    archivedAt,
                    archiveReason: "圈主主动删除圈子",
                  }
                : item,
            ),
            joinedCircleSlugs: current.joinedCircleSlugs.filter(
              (item) => item !== slug,
            ),
            conversations: current.conversations.map((conversation) =>
              conversation.tab === "group" && conversation.targetId === slug
                ? {
                    ...conversation,
                    closedAt: archivedAt,
                    status: "圈子已关闭 · 仅保留历史消息",
                  }
                : conversation,
            ),
          };
        });
        return archived;
      },
      deletePost(detailId: string) {
        commit((current) => {
          const item = getPostItemByDetailId(current, detailId);
          if (item && item.authorId !== getCurrentUserId() && item.authorId !== "me") return current;
          const mediaIds = item?.mediaAssetIds ?? [];
          mediaIds.forEach((id) => void deleteMediaBlob(id).catch(() => undefined));
          const mediaAssets = { ...current.mediaAssets };
          mediaIds.forEach((id) => delete mediaAssets[id]);
          return {
            ...current,
            mediaAssets,
            deletedPostIds: Array.from(new Set([...current.deletedPostIds, detailId])),
            myPosts: current.myPosts.filter((post) => post.detailId !== detailId),
            functionPosts: current.functionPosts.filter((post) => post.detailId !== detailId),
            savedPostIds: current.savedPostIds.filter((postId) => postId !== detailId),
          };
        });
      },
      updatePost(
        detailId: string,
        updates: {
          title: string;
          excerpt: string;
          content?: string;
          tags?: string[];
          mediaAssets?: MediaAsset[];
        },
      ) {
        commit((current) => {
          const item = getPostItemByDetailId(current, detailId);
          if (item && item.authorId !== getCurrentUserId() && item.authorId !== "me") return current;
          const mediaAssetIds = updates.mediaAssets?.map((asset) => asset.id);
          if (mediaAssetIds) {
            const removedIds = (item?.mediaAssetIds ?? []).filter((id) => !mediaAssetIds.includes(id));
            removedIds.forEach((id) => void deleteMediaBlob(id).catch(() => undefined));
          }
          return ({
          ...current,
          mediaAssets: updates.mediaAssets
            ? {
                ...current.mediaAssets,
                ...Object.fromEntries(updates.mediaAssets.map((asset) => [asset.id, asset])),
              }
            : current.mediaAssets,
          postEdits: {
            ...current.postEdits,
            [detailId]: {
              ...current.postEdits[detailId],
              title: updates.title,
              excerpt: updates.excerpt,
              content: updates.content,
              tags: updates.tags,
              ...(mediaAssetIds ? { mediaAssetIds } : {}),
            },
          },
          myPosts: current.myPosts.map((item) =>
            item.detailId === detailId
              ? {
                  ...item,
                  title: updates.title,
                  excerpt: updates.excerpt,
                  tags: updates.tags ?? item.tags,
                  ...(mediaAssetIds
                    ? {
                        mediaAssetIds,
                        mediaType: mediaAssetIds.length ? "image" as const : "text" as const,
                        presentation: mediaAssetIds.length ? "media" as const : "text" as const,
                      }
                    : {}),
                }
              : item,
          ),
          functionPosts: current.functionPosts.map((item) =>
            item.detailId === detailId
              ? {
                  ...item,
                  title: updates.title,
                  excerpt: updates.excerpt,
                  tags: updates.tags ?? item.tags,
                  ...(mediaAssetIds
                    ? {
                        mediaAssetIds,
                        mediaType: mediaAssetIds.length ? "image" as const : "text" as const,
                        presentation: mediaAssetIds.length ? "media" as const : "feature" as const,
                      }
                    : {}),
                }
              : item,
          ),
          });
        });
      },
      updateFunctionPost(
        detailId: string,
        updates: {
          title: string;
          excerpt: string;
          tags?: string[];
          functionData?: Record<string, string | number | boolean | string[] | undefined>;
          mediaAssets?: MediaAsset[];
        },
      ) {
        commit((current) => {
          const item = getPostItemByDetailId(current, detailId);
          if (item && item.authorId !== getCurrentUserId() && item.authorId !== "me") return current;
          const previousFunctionData = item && "functionData" in item
            ? item.functionData as Record<string, unknown>
            : {};
          const nextFunctionData = updates.functionData
            ? { ...previousFunctionData, ...updates.functionData }
            : previousFunctionData;
          const buddyCriticalChanged = item?.featureType === "buddy" && Boolean(updates.functionData) && (
            String(previousFunctionData.startsAt ?? "") !== String(nextFunctionData.startsAt ?? "") ||
            String(previousFunctionData.endsAt ?? "") !== String(nextFunctionData.endsAt ?? "") ||
            String(previousFunctionData.campusPlaceId ?? "") !== String(nextFunctionData.campusPlaceId ?? "")
          );
          let notifications = current.notifications;
          if (buddyCriticalChanged) {
            const participantIds = [...new Set(
              current.workflows
                .filter((workflow) =>
                  workflow.entityType === "buddy" &&
                  workflow.entityId === detailId &&
                  workflow.stage === "joined" &&
                  workflow.status === "active" &&
                  Boolean(workflow.participantId),
                )
                .map((workflow) => workflow.participantId),
            )];
            for (const participantId of participantIds) {
              notifications = prependNotification(
                notifications,
                createWorkflowNotification({
                  eventKey: `buddy-critical-update:${detailId}:${Date.now()}:${participantId}`,
                  recipientId: participantId,
                  action: "更新了搭子的活动时间或集合地点，请确认最新安排",
                  postId: detailId,
                  postTitle: updates.title || item?.title || "搭子活动",
                }),
              );
            }
          }
          const mediaAssetIds = updates.mediaAssets?.map((asset) => asset.id);
          if (mediaAssetIds) {
            const removedIds = (item?.mediaAssetIds ?? []).filter((id) => !mediaAssetIds.includes(id));
            removedIds.forEach((id) => void deleteMediaBlob(id).catch(() => undefined));
          }
          return {
            ...current,
            notifications,
            mediaAssets: updates.mediaAssets
              ? {
                  ...current.mediaAssets,
                  ...Object.fromEntries(updates.mediaAssets.map((asset) => [asset.id, asset])),
                }
              : current.mediaAssets,
            postEdits: {
              ...current.postEdits,
              [detailId]: {
                ...current.postEdits[detailId],
                title: updates.title,
                excerpt: updates.excerpt,
                tags: updates.tags,
                functionData: updates.functionData,
                ...(mediaAssetIds ? { mediaAssetIds } : {}),
              },
            },
            myPosts: current.myPosts.map((post) =>
              post.detailId === detailId
                ? {
                    ...post,
                    title: updates.title,
                    excerpt: updates.excerpt,
                    tags: updates.tags ?? post.tags,
                    ...(mediaAssetIds
                      ? {
                          mediaAssetIds,
                          mediaType: mediaAssetIds.length ? "image" as const : "text" as const,
                          presentation: mediaAssetIds.length ? "media" as const : "feature" as const,
                        }
                      : {}),
                  }
                : post,
            ),
            functionPosts: current.functionPosts.map((post) =>
              post.detailId === detailId
                ? {
                    ...post,
                    title: updates.title,
                    excerpt: updates.excerpt,
                    tags: updates.tags ?? post.tags,
                    ...(mediaAssetIds
                      ? {
                          mediaAssetIds,
                          mediaType: mediaAssetIds.length ? "image" as const : "text" as const,
                          presentation: mediaAssetIds.length ? "media" as const : "feature" as const,
                        }
                      : {}),
                    functionData: updates.functionData
                      ? { ...post.functionData, ...updates.functionData }
                      : post.functionData,
                    summaryMeta: updates.functionData
                      ? rebuildSummaryMeta(post, updates.functionData)
                      : post.summaryMeta,
                  }
                : post,
            ),
          };
        });
      },
      updatePostStatus(detailId: string, status: string) {
        commit((current) => {
          const item = getPostItemByDetailId(current, detailId);
          if (item && item.authorId !== getCurrentUserId() && item.authorId !== "me") return current;
          const existing = current.postEdits[detailId];
          return {
            ...current,
            postEdits: {
              ...current.postEdits,
              [detailId]: {
                ...(existing ?? {
                  title: item?.title ?? "无标题",
                  excerpt: item?.excerpt ?? "",
                }),
                status,
              },
            },
            myPosts: current.myPosts.map((post) =>
              post.detailId === detailId ? { ...post, status } : post,
            ),
          };
        });
      },
      updatePublicationState(
        detailId: string,
        publicationState: "draft" | "scheduled" | "published" | "stopped",
      ) {
        commit((current) => {
          const item = getPostItemByDetailId(current, detailId);
          if (
            item &&
            item.authorId !== getCurrentUserId() &&
            item.authorId !== "me"
          )
            return current;
          const existing = current.postEdits[detailId];
          const publishedAt =
            publicationState === "published"
              ? new Date().toISOString()
              : existing?.publishedAt ?? item?.publishedAt ?? null;
          return {
            ...current,
            postEdits: {
              ...current.postEdits,
              [detailId]: {
                ...(existing ?? {
                  title: item?.title ?? "无标题",
                  excerpt: item?.excerpt ?? "",
                }),
                publicationState,
                scheduledAt:
                  publicationState === "scheduled"
                    ? existing?.scheduledAt ?? item?.scheduledAt ?? null
                    : null,
                publishedAt,
              },
            },
            myPosts: current.myPosts.map((post) =>
              post.detailId === detailId
                ? {
                    ...post,
                    publicationState,
                    scheduledAt:
                      publicationState === "scheduled" ? post.scheduledAt : null,
                    publishedAt,
                  }
                : post,
            ),
          };
        });
      },
      deleteNotification(notificationId: string) {
        commit((current) => ({
          ...current,
          notifications: current.notifications.filter((item) => item.id !== notificationId),
        }));
      },
      markNotificationRead(notificationId: string) {
        commit((current) => ({
          ...current,
          notifications: current.notifications.map((item) =>
            item.id === notificationId ? { ...item, read: true } : item,
          ),
        }));
      },
      markAllNotificationsRead(category?: MockNotificationCategory) {
        commit((current) => ({
          ...current,
          notifications: current.notifications.map((item) =>
            isCurrentUserNotification(item, current) && (!category || item.category === category) ? { ...item, read: true } : item,
          ),
        }));
      },
      markAllMessagesRead() {
        commit((current) => ({
          ...current,
          notifications: current.notifications.map((item) => isCurrentUserNotification(item, current) ? { ...item, read: true } : item),
          conversations: current.conversations.map((conversation) => ({
            ...conversation,
            unread: 0,
          })),
        }));
      },
      clearReadNotifications(category?: MockNotificationCategory) {
        commit((current) => ({
          ...current,
          notifications: current.notifications.filter((item) => {
            if (!isCurrentUserNotification(item, current)) return true;
            if (!item.read) return true;
            return category ? item.category !== category : false;
          }),
        }));
      },
      muteNotificationCategory(category: MockNotificationCategory) {
        commit((current) => ({
          ...current,
          mutedNotificationCategories: addUnique(current.mutedNotificationCategories, category) as MockNotificationCategory[],
          notifications: current.notifications.map((item) =>
            isCurrentUserNotification(item, current) && item.category === category ? { ...item, read: true } : item,
          ),
        }));
      },
      replyToNotification(notificationId: string, text: string) {
        const replyText = text.trim();
        if (!replyText) {
          return;
        }

        commit((current) => ({
          ...current,
          notifications: current.notifications.map((item) =>
            item.id === notificationId
              ? {
                  ...item,
                  read: true,
                  replyText,
                  replyTime: nowText(),
                }
              : item,
          ),
        }));
      },
      toggleSavePost(detailId: string) {
        commit((current) => {
          const saved = current.savedPostIds.includes(detailId);
          let notifications = current.notifications;

          if (!saved) {
            const post = getFunctionPostById(current, detailId) ??
              homeFeed.find((p) => p.detailId === detailId) ??
              current.myPosts.find((p) => p.detailId === detailId);

            if (post && post.authorId !== getCurrentUserId()) {
              const eventKey = `save:${getCurrentUserId()}:${post.authorId}:${detailId}`;
              notifications = prependNotification(notifications, {
                id: `notif-save-${getCurrentUserId()}-${detailId}`,
                recipientId: post.authorId,
                eventKey,
                category: "likes" as const,
                subtype: "save" as const,
                actorId: getCurrentUserId(),
                actorName: getProfileName(getCurrentUserId()),
                actorInitials: getProfileName(getCurrentUserId()).slice(0, 1),
                action: "收藏了你的帖子",
                postId: detailId,
                postTitle: post.title,
                time: "刚刚",
                read: false,
              });
            }
          }

          return {
            ...current,
            savedPostIds: saved
              ? current.savedPostIds.filter((item) => item !== detailId)
              : [detailId, ...current.savedPostIds],
            notifications,
          };
        });
      },
      toggleLikePost(detailId: string) {
        commit((current) => {
          const liked = current.likedPostIds.includes(detailId);
          let notifications = current.notifications;

          if (!liked) {
            const post = getFunctionPostById(current, detailId) ??
              homeFeed.find((p) => p.detailId === detailId) ??
              current.myPosts.find((p) => p.detailId === detailId);

            if (post && post.authorId !== getCurrentUserId()) {
              const eventKey = `like:${getCurrentUserId()}:${post.authorId}:${detailId}`;
              notifications = prependNotification(notifications, {
                id: `notif-like-${getCurrentUserId()}-${detailId}`,
                recipientId: post.authorId,
                eventKey,
                category: "likes" as const,
                subtype: "like" as const,
                actorId: getCurrentUserId(),
                actorName: getProfileName(getCurrentUserId()),
                actorInitials: getProfileName(getCurrentUserId()).slice(0, 1),
                action: "赞了你的帖子",
                postId: detailId,
                postTitle: post.title,
                time: "刚刚",
                read: false,
              });
            }
          }

          return {
            ...current,
            likedPostIds: liked
              ? current.likedPostIds.filter((item) => item !== detailId)
              : [detailId, ...current.likedPostIds],
            notifications,
          };
        });
      },
      addComment(comment: Omit<MockUserComment, "id" | "createdAt" | "localOnly">) {
        const nextComment: MockUserComment = {
          ...comment,
          id: `local-comment-${Date.now()}`,
          createdAt: nowText(),
          createdAtIso: new Date().toISOString(),
          localOnly: true,
        };
        commit((current) => {
          let notifications = current.notifications;
          const post = getFunctionPostById(current, comment.postId) ??
            homeFeed.find((p) => p.detailId === comment.postId) ??
            current.myPosts.find((p) => p.detailId === comment.postId);

          if (comment.replyToUserId && comment.replyToUserId !== getCurrentUserId()) {
            notifications = prependNotification(notifications, {
              id: `notif-reply-${nextComment.id}`,
              recipientId: comment.replyToUserId,
              eventKey: `reply:${nextComment.id}`,
              category: "comments" as const,
              subtype: "reply" as const,
              actorId: getCurrentUserId(),
              actorName: getProfileName(getCurrentUserId()),
              actorInitials: getProfileName(getCurrentUserId()).slice(0, 1),
              action: `回复了${comment.replyToName ? ` @${comment.replyToName}` : "你的评论"}`,
              postId: comment.postId,
              postTitle: comment.postTitle,
              commentId: nextComment.id,
              commentText: comment.text,
              time: "刚刚",
              read: false,
            });
          } else if (post && post.authorId !== getCurrentUserId()) {
            notifications = prependNotification(notifications, {
              id: `notif-comment-${nextComment.id}`,
              recipientId: post.authorId,
              eventKey: `comment:${nextComment.id}`,
              category: "comments" as const,
              subtype: "comment" as const,
              actorId: getCurrentUserId(),
              actorName: getProfileName(getCurrentUserId()),
              actorInitials: getProfileName(getCurrentUserId()).slice(0, 1),
              action: "评论了你的帖子",
              postId: comment.postId,
              postTitle: comment.postTitle,
              commentId: nextComment.id,
              commentText: comment.text,
              time: "刚刚",
              read: false,
            });
          }

          const next = {
            ...current,
            myComments: [nextComment, ...current.myComments],
            notifications,
          };
          return post?.sourceType === "circle" && post.sourceSlug
            ? {
                ...next,
                circleContributionEvents: appendCircleContribution(next, {
                  eventKey: `circle-comment:${nextComment.id}`,
                  circleSlug: post.sourceSlug,
                  userId: getCurrentUserId(),
                  type: "valid_comment",
                  entityId: nextComment.id,
                }),
              }
            : next;
        });
        return nextComment;
      },
      deleteComment(commentId: string) {
        commit((current) => {
          const comment = current.myComments.find((item) => item.id === commentId);
          if (comment && comment.authorId !== getCurrentUserId() && comment.authorId !== "me") return current;
          const mediaIds = comment?.mediaAssetIds ?? [];
          mediaIds.forEach((id) => void deleteMediaBlob(id).catch(() => undefined));
          const mediaAssets = { ...current.mediaAssets };
          mediaIds.forEach((id) => delete mediaAssets[id]);
          return {
            ...current,
            mediaAssets,
            deletedCommentIds: Array.from(new Set([...current.deletedCommentIds, commentId])),
          };
        });
      },
      toggleJoinCircle(slug: string) {
        commit((current) => {
          const circle = findCircleInState(current, slug);
          if (isOfficialCircle(circle)) {
            return current;
          }

          const joined = current.joinedCircleSlugs.includes(slug);
          const settings = current.circleSettings[slug] ?? {};
          const memberIds = settings.memberIds ?? [];

          const next = {
            ...current,
            joinedCircleSlugs: joined
              ? current.joinedCircleSlugs.filter((item) => item !== slug)
              : [...current.joinedCircleSlugs, slug],
            circleSettings: {
              ...current.circleSettings,
              [slug]: {
                ...settings,
                memberIds: joined
                  ? memberIds.filter((item) => item !== getCurrentUserId())
                  : Array.from(new Set([...memberIds, getCurrentUserId()])),
              },
            },
          };

          return joined
            ? {
                ...next,
                conversations: next.conversations.filter(
                  (conversation) => !(conversation.tab === "group" && conversation.targetId === slug),
                ),
              }
            : upsertCircleGroupConversation(next, slug);
        });
      },
      joinCircle(slug: string) {
        commit((current) => {
          const circle = findCircleInState(current, slug);
          if (isOfficialCircle(circle) || circle?.lifecycleStatus === "archived") {
            return current;
          }

          const settings = current.circleSettings[slug] ?? {};
          const memberIds = settings.memberIds ?? [];

          const next = {
            ...current,
            joinedCircleSlugs: Array.from(new Set([slug, ...current.joinedCircleSlugs])),
            circleSettings: {
              ...current.circleSettings,
              [slug]: {
                ...settings,
                memberIds: Array.from(new Set([...memberIds, getCurrentUserId()])),
              },
            },
          };

          return upsertCircleGroupConversation(next, slug);
        });
      },
      leaveCircle(slug: string) {
        commit((current) => {
          const circle = findCircleInState(current, slug);
          if (isOfficialCircle(circle) || circle?.ownerId === getCurrentUserId()) {
            return current;
          }

          const settings = current.circleSettings[slug] ?? {};
          const memberIds = settings.memberIds ?? [];

          return {
            ...current,
            joinedCircleSlugs: current.joinedCircleSlugs.filter((item) => item !== slug),
            conversations: current.conversations.filter(
              (conversation) => !(conversation.tab === "group" && conversation.targetId === slug),
            ),
            circleSettings: {
              ...current.circleSettings,
              [slug]: {
                ...settings,
                memberIds: memberIds.filter((item) => item !== getCurrentUserId()),
              },
            },
          };
        });
      },
      requestJoinCircle(slug: string) {
        commit((current) => {
          const circle = findCircleInState(current, slug);
          if (isOfficialCircle(circle)) return current;
          const settings = current.circleSettings[slug] ?? {};
          const memberIds = settings.memberIds ?? circle?.memberIds ?? [];
          const next = {
            ...current,
            joinedCircleSlugs: Array.from(new Set([slug, ...current.joinedCircleSlugs])),
            circleSettings: {
              ...current.circleSettings,
              [slug]: {
                ...settings,
                access: "public" as const,
                visibility: "public" as const,
                joinRequests: [],
                memberIds: Array.from(new Set([...memberIds, getCurrentUserId()])),
              },
            },
          };
          return upsertCircleGroupConversation(next, slug);
        });
      },
      approveJoinRequest(slug: string, profileId: string) {
        commit((current) =>
          withCircleSettings(current, slug, (settings) => ({
            ...settings,
            joinRequests: (settings.joinRequests ?? []).filter((item) => item !== profileId),
            memberIds: Array.from(new Set([...(settings.memberIds ?? []), profileId])),
          })),
        );
      },
      muteOfficialCircle(slug: string, muted: boolean) {
        commit((current) => {
          const circle = findCircleInState(current, slug);
          if (!isOfficialCircle(circle)) {
            return current;
          }

          return withCircleSettings(current, slug, { muted });
        });
      },
      hideOfficialCircle(slug: string, hidden: boolean) {
        commit((current) => {
          const circle = findCircleInState(current, slug);
          if (!isOfficialCircle(circle)) {
            return current;
          }

          return withCircleSettings(current, slug, { hidden });
        });
      },
      restoreHiddenCircle(slug: string) {
        commit((current) => {
          const circle = findCircleInState(current, slug);
          if (!isOfficialCircle(circle)) {
            return current;
          }

          return withCircleSettings(current, slug, { hidden: false });
        });
      },
      checkInCircle(slug: string) {
        const today = todayKey();
        commit((current) => {
          if (current.circleCheckIns[slug] === today) {
            return current;
          }

          const next = withCircleSettings(current, slug, (settings) => ({
            ...settings,
            heatBoost: (settings.heatBoost ?? 0) + 1,
          }));

          const nextState = {
            ...next,
            circleCheckIns: {
              ...next.circleCheckIns,
              [slug]: today,
            },
          };
          return {
            ...nextState,
            circleContributionEvents: appendCircleContribution(nextState, {
              eventKey: `circle-check-in:${getCurrentUserId()}:${slug}:${today}`,
              circleSlug: slug,
              userId: getCurrentUserId(),
              type: "check_in",
            }),
          };
        });
      },
      updateCircleSettings(slug: string, updates: MockCircleSettings) {
        commit((current) => withCircleSettings(current, slug, updates));
      },
      updateCircleProfile(slug: string, updates: MockCircleSettings) {
        commit((current) => withCircleSettings(current, slug, updates));
      },
      updateCircleAnnouncement(slug: string, announcement: string) {
        commit((current) => withCircleSettings(current, slug, { announcement, customNotice: announcement }));
      },
      removeCirclePost(slug: string, postId: string) {
        commit((current) => ({
          ...current,
          removedCirclePostIds: {
            ...current.removedCirclePostIds,
            [slug]: Array.from(new Set([...(current.removedCirclePostIds[slug] ?? []), postId])),
          },
        }));
      },
      pinCirclePost(slug: string, postId: string, pinned: boolean) {
        commit((current) =>
          withCircleSettings(current, slug, (settings) => {
            const currentPinned = settings.pinnedPostIds ?? [];

            return {
              ...settings,
              pinnedPostIds: pinned
                ? Array.from(new Set([postId, ...currentPinned]))
                : currentPinned.filter((item) => item !== postId),
            };
          }),
        );
      },
      kickCircleMember(slug: string, profileId: string) {
        commit((current) => {
          const circle = getCircleFromStore(current, slug);
          if (!circle) return current;
          const actorId = getCurrentUserId();
          const actorIsOwner = circle.ownerId === actorId;
          const actorIsAdmin = circle.adminIds?.includes(actorId) ?? false;
          const targetIsOwner = circle.ownerId === profileId;
          const targetIsAdmin = circle.adminIds?.includes(profileId) ?? false;
          if ((!actorIsOwner && !actorIsAdmin) || targetIsOwner || (actorIsAdmin && targetIsAdmin)) return current;
          const next = withCircleSettings(current, slug, (settings) => ({
            ...settings,
            memberIds: (settings.memberIds ?? circle.memberIds ?? []).filter((item) => item !== profileId),
            adminIds: (settings.adminIds ?? circle.adminIds ?? []).filter((item) => item !== profileId),
          }));
          const targetViewer = next.viewerStateByUser[profileId];
          if (!targetViewer) return next;
          return {
            ...next,
            viewerStateByUser: {
              ...next.viewerStateByUser,
              [profileId]: {
                ...targetViewer,
                joinedCircleSlugs: targetViewer.joinedCircleSlugs.filter((item) => item !== slug),
                conversations: targetViewer.conversations.filter((item) => !(item.tab === "group" && item.targetId === slug)),
              },
            },
          };
        });
      },
      muteCircleMember(slug: string, profileId: string) {
        commit((current) =>
          withCircleSettings(current, slug, (settings) => ({
            ...settings,
            mutedMemberIds: Array.from(new Set([...(settings.mutedMemberIds ?? []), profileId])),
          })),
        );
      },
      setCircleAdmin(slug: string, profileId: string, enabled: boolean) {
        commit((current) => {
          const circle = getCircleFromStore(current, slug);
          if (circle?.ownerId !== getCurrentUserId() || profileId === circle.ownerId) return current;
          const target = getAllUsers().find((user) => user.id === profileId);
          if (enabled && target?.campusAccessStatus !== "approved") return current;
          return withCircleSettings(current, slug, (settings) => {
            const currentAdmins = settings.adminIds ?? [];
            const nextAdmins = enabled
              ? Array.from(new Set([...currentAdmins, profileId]))
              : currentAdmins.filter((item) => item !== profileId);

            return {
              ...settings,
              adminIds: nextAdmins,
            };
          });
        });
      },
      inviteCircleOwnerCandidates(slug: string, candidateIds: string[]) {
        const transferId = `circle-transfer-${slug}-${Date.now()}`;
        commit((current) => {
          const circle = getCircleFromStore(current, slug);
          const ownerId = getCurrentUserId();
          if (!circle || circle.ownerId !== ownerId) return current;
          const memberIds = new Set(getCircleMemberIds(circle));
          const eligibleIds = Array.from(new Set(candidateIds))
            .filter((candidateId) => candidateId !== ownerId && memberIds.has(candidateId))
            .filter((candidateId) => getCircleCreationEligibility(current, candidateId).canCreate);
          if (!eligibleIds.length) return current;
          const createdAt = new Date().toISOString();
          const invitations: CircleOwnershipInvitation[] = eligibleIds.map((candidateUserId) => ({
            id: `${transferId}-${candidateUserId}`,
            transferId,
            circleSlug: slug,
            fromOwnerId: ownerId,
            candidateUserId,
            status: "pending",
            createdAt,
          }));
          const cancelledPrevious = current.circleOwnershipInvitations.map((invitation) =>
            invitation.circleSlug === slug && invitation.status === "pending"
              ? { ...invitation, status: "cancelled" as const, respondedAt: createdAt }
              : invitation,
          );
          const notifications = invitations.reduce(
            (items, invitation) => prependNotification(items, {
              id: `notice-${invitation.id}`,
              recipientId: invitation.candidateUserId,
              eventKey: `circle-owner-invite:${invitation.id}`,
              category: "system",
              subtype: "system",
              actorId: ownerId,
              actorName: current.profile.nickname,
              actorInitials: current.profile.initials,
              action: `邀请你接任「${circle.name}」圈主，请前往圈子详情处理。`,
              targetHref: `/circles/${circle.slug}?from=/messages`,
              time: "刚刚",
              read: false,
            }),
            current.notifications,
          );
          return {
            ...current,
            circleOwnershipInvitations: [...invitations, ...cancelledPrevious],
            notifications,
          };
        });
        return transferId;
      },
      respondCircleOwnershipInvitation(invitationId: string, accept: boolean) {
        let accepted = false;
        commit((current) => {
          const invitation = current.circleOwnershipInvitations.find((item) => item.id === invitationId);
          const candidateId = getCurrentUserId();
          if (!invitation || invitation.status !== "pending" || invitation.candidateUserId !== candidateId) return current;
          const respondedAt = new Date().toISOString();
          if (!accept) {
            return {
              ...current,
              circleOwnershipInvitations: current.circleOwnershipInvitations.map((item) =>
                item.id === invitationId ? { ...item, status: "declined", respondedAt } : item,
              ),
            };
          }
          const circle = getCircleFromStore(current, invitation.circleSlug);
          const eligibility = getCircleCreationEligibility(current, candidateId);
          if (!circle || circle.ownerId !== invitation.fromOwnerId || eligibility.remainingSlots <= 0) return current;
          accepted = true;
          const candidate = profiles.find((profile) => profile.id === candidateId);
          const settings = current.circleSettings[circle.slug] ?? {};
          const memberIds = Array.from(new Set([...(settings.memberIds ?? circle.memberIds ?? []), candidateId]))
            .filter((id) => id !== invitation.fromOwnerId);
          const updatedInvitations = current.circleOwnershipInvitations.map((item) => {
            if (item.transferId !== invitation.transferId || item.status !== "pending") return item;
            return item.id === invitationId
              ? { ...item, status: "accepted" as const, respondedAt }
              : { ...item, status: "cancelled" as const, respondedAt };
          });
          const oldOwnerViewer = current.viewerStateByUser[invitation.fromOwnerId];
          const viewerStateByUser = oldOwnerViewer
            ? {
                ...current.viewerStateByUser,
                [invitation.fromOwnerId]: {
                  ...oldOwnerViewer,
                  joinedCircleSlugs: oldOwnerViewer.joinedCircleSlugs.filter((item) => item !== circle.slug),
                  conversations: oldOwnerViewer.conversations.filter((item) => !(item.tab === "group" && item.targetId === circle.slug)),
                },
              }
            : current.viewerStateByUser;
          const next = {
            ...current,
            viewerStateByUser,
            createdCircles: current.createdCircles.map((item) => item.slug === circle.slug
              ? { ...item, ownerId: candidateId, ownerName: candidate?.nickname ?? current.profile.nickname }
              : item),
            circleSettings: {
              ...current.circleSettings,
              [circle.slug]: {
                ...settings,
                ownerId: candidateId,
                ownerName: candidate?.nickname ?? current.profile.nickname,
                memberIds,
                adminIds: (settings.adminIds ?? circle.adminIds ?? []).filter((id) => id !== candidateId && id !== invitation.fromOwnerId),
              },
            },
            circleOwnershipInvitations: updatedInvitations,
            notifications: prependNotification(current.notifications, {
              id: `notice-circle-transfer-complete-${invitation.id}`,
              recipientId: invitation.fromOwnerId,
              eventKey: `circle-owner-complete:${invitation.id}`,
              category: "system",
              subtype: "system",
              actorId: candidateId,
              actorName: candidate?.nickname ?? current.profile.nickname,
              actorInitials: candidate?.initials ?? current.profile.initials,
              action: `已接受「${circle.name}」圈主交接，你已退出该圈子。`,
              targetHref: `/circles/${circle.slug}?from=/messages`,
              time: "刚刚",
              read: false,
            }),
          };
          return upsertCircleGroupConversation(next, circle.slug);
        });
        return accepted;
      },
      toggleFollow(profileId: string) {
        commit((current) => {
          const actorId = getCurrentUserId();
          if (!profileId || profileId === actorId) return current;
          const following = current.followingIds.includes(profileId);
          const targetViewer = current.viewerStateByUser[profileId];
          const viewerStateByUser = targetViewer ? {
            ...current.viewerStateByUser,
            [profileId]: {
              ...targetViewer,
              followers: following
                ? targetViewer.followers.filter((item) => item !== actorId)
                : Array.from(new Set([...targetViewer.followers, actorId])),
            },
          } : current.viewerStateByUser;
          const notification = !following ? {
            id: `notif-follow-${actorId}-${profileId}`,
            recipientId: profileId,
            eventKey: `follow:${actorId}:${profileId}`,
            category: "follows" as const,
            subtype: "follow" as const,
            actorId,
            actorName: current.profile.nickname,
            actorInitials: current.profile.initials,
            action: "关注了你",
            time: "刚刚",
            read: false,
          } : null;
          return {
            ...current,
            viewerStateByUser,
            followingIds: following
              ? current.followingIds.filter((item) => item !== profileId)
              : [...current.followingIds, profileId],
            notifications: notification ? prependNotification(current.notifications, notification) : current.notifications,
          };
        });
      },
      requestMarketPurchase(productId: string) {
        commit((current) => {
          const post = getFunctionPostById(current, productId);
          if (!post || post.featureType !== "market" || post.authorId === getCurrentUserId()) return current;
          const existing = current.pendingTransactions.find(
            (transaction) => transaction.productId === productId && transaction.buyerId === getCurrentUserId() && transaction.status !== "cancelled",
          );
          if (existing) return current;

          const createdAt = new Date().toISOString();
          const transaction = {
            id: `market-${productId}-${getCurrentUserId()}`,
            productId,
            sellerId: post.authorId,
            buyerId: getCurrentUserId(),
            price: String(post.functionData.price || "价格面议"),
            createdAt,
            updatedAt: createdAt,
            status: "requested" as const,
          };
          const notification = createWorkflowNotification({
            eventKey: `market-request:${productId}:${getCurrentUserId()}`,
            recipientId: post.authorId,
            action: "向你的闲置发起了购买意向",
            postId: productId,
            postTitle: post.title,
          });

          return appendDirectTaskCard({
            ...current,
            pendingTransactions: [transaction, ...current.pendingTransactions],
            notifications: prependNotification(current.notifications, notification),
          }, post.authorId, {
            taskId: productId,
            taskType: "market",
            title: post.title,
            status: "购买意向待处理",
            href: post.detailHref,
          });
        });
      },
      acceptMarketPurchase(productId: string, buyerId: string) {
        commit((current) => {
          const post = getFunctionPostById(current, productId);
          const transaction = current.pendingTransactions.find(
            (item) => item.productId === productId && item.buyerId === buyerId && item.status === "requested",
          );
          if (!post || post.authorId !== getCurrentUserId() || !transaction) return current;
          const now = new Date().toISOString();
          const notification = createWorkflowNotification({
            eventKey: `market-reserved:${productId}:${buyerId}`,
            recipientId: buyerId,
            action: "接受了你的购买意向，商品已为你预定",
            postId: productId,
            postTitle: post.title,
          });

          return {
            ...current,
            pendingTransactions: current.pendingTransactions.map((item) =>
              item === transaction
                ? { ...item, status: "reserved" as const, updatedAt: now }
                : item.productId === productId && item.status === "requested"
                  ? { ...item, status: "cancelled" as const, updatedAt: now }
                  : item,
            ),
            functionInteractions: {
              ...current.functionInteractions,
              marketStatusById: { ...current.functionInteractions.marketStatusById, [productId]: "已预定" },
            },
            notifications: prependNotification(current.notifications, notification),
          };
        });
      },
      confirmMarketHandoff(productId: string) {
        commit((current) => {
          const post = getFunctionPostById(current, productId);
          const transaction = getMarketTransaction(current, productId);
          if (!post || !transaction || transaction.sellerId !== getCurrentUserId() || transaction.status !== "reserved") return current;
          const notification = createWorkflowNotification({
            eventKey: `market-handoff:${productId}:${transaction.buyerId}`,
            recipientId: transaction.buyerId,
            action: "已确认交付，请你确认收货",
            postId: productId,
            postTitle: post.title,
          });
          return {
            ...current,
            pendingTransactions: current.pendingTransactions.map((item) =>
              item === transaction ? { ...item, status: "seller_confirmed" as const, updatedAt: new Date().toISOString() } : item,
            ),
            notifications: prependNotification(current.notifications, notification),
          };
        });
      },
      confirmMarketReceipt(productId: string) {
        commit((current) => {
          const post = getFunctionPostById(current, productId);
          const transaction = getMarketTransaction(current, productId);
          if (!post || !transaction || transaction.buyerId !== getCurrentUserId() || (transaction.status !== "seller_confirmed" && transaction.status !== "pending")) return current;
          const notification = createWorkflowNotification({
            eventKey: `market-completed:${productId}:${transaction.buyerId}`,
            recipientId: transaction.sellerId,
            action: "已确认收货，二手交易已完成",
            postId: productId,
            postTitle: post.title,
          });
          return {
            ...current,
            pendingTransactions: current.pendingTransactions.map((item) =>
              item === transaction ? { ...item, status: "completed" as const, updatedAt: new Date().toISOString() } : item,
            ),
            functionPosts: current.functionPosts.map((item) =>
              item.detailId === productId
                ? { ...item, status: "已售出", functionData: { ...item.functionData, status: "已售出" } }
                : item,
            ),
            functionInteractions: {
              ...current.functionInteractions,
              marketStatusById: { ...current.functionInteractions.marketStatusById, [productId]: "已售出" },
            },
            notifications: prependNotification(current.notifications, notification),
          };
        });
      },
      cancelMarketPurchase(productId: string) {
        commit((current) => {
          const post = getFunctionPostById(current, productId);
          const transaction = getMarketTransaction(current, productId);
          if (!post || !transaction || transaction.status === "completed") return current;
          if (transaction.buyerId !== getCurrentUserId() && transaction.sellerId !== getCurrentUserId()) return current;
          const recipientId = transaction.buyerId === getCurrentUserId() ? transaction.sellerId : transaction.buyerId;
          const notification = createWorkflowNotification({
            eventKey: `market-cancelled:${productId}:${transaction.id ?? transaction.buyerId}`,
            recipientId,
            action: "取消了这次二手交易意向",
            postId: productId,
            postTitle: post.title,
          });
          return {
            ...current,
            pendingTransactions: current.pendingTransactions.map((item) =>
              item === transaction ? { ...item, status: "cancelled" as const, updatedAt: new Date().toISOString() } : item,
            ),
            functionInteractions: {
              ...current.functionInteractions,
              marketStatusById: { ...current.functionInteractions.marketStatusById, [productId]: "active" },
            },
            notifications: prependNotification(current.notifications, notification),
          };
        });
      },
      acceptErrandTask(taskId: string) {
        commit((current) => {
          const post = getFunctionPostById(current, taskId);
          const participantId = getCurrentUserId();
          if (
            !post ||
            post.featureType !== "errand" ||
            post.authorId === participantId ||
            current.blockedUserIds.includes(post.authorId) ||
            current.viewerStateByUser[post.authorId]?.blockedUserIds.includes(participantId) ||
            current.workflows.some(
              (workflow) =>
                workflow.entityType === "errand" &&
                workflow.entityId === taskId &&
                workflow.participantId === participantId &&
                ["pending", "active", "awaiting_confirmation"].includes(workflow.status),
            )
          ) return current;
          const now = new Date().toISOString();
          const workflow: MockWorkflowRecord = {
            id: `workflow-errand-${taskId}-${participantId}-${Date.now()}`,
            entityType: "errand",
            entityId: taskId,
            ownerId: post.authorId,
            participantId,
            status: "pending",
            stage: "request_pending",
            version: 1,
            payload: {},
            createdAt: now,
            updatedAt: now,
          };
          const notification = createWorkflowNotification({
            eventKey: `errand-response:${workflow.id}`,
            recipientId: post.authorId,
            action: "响应了你的校园互助需求",
            postId: taskId,
            postTitle: post.title,
          });
          return appendMockWorkflowEvent(
            {
              ...current,
              workflows: [workflow, ...current.workflows],
              notifications: prependNotification(current.notifications, notification),
            },
            { workflowId: workflow.id, action: "create", toStage: "request_pending" },
          );
        });
        const workflow = stateRef.current.workflows.find(
          (item) =>
            item.entityType === "errand" &&
            item.entityId === taskId &&
            item.participantId === getCurrentUserId() &&
            ["pending", "active", "awaiting_confirmation"].includes(item.status),
        );
        return workflow ? { conversationId: workflow.conversationId ?? null, workflowId: workflow.id } : null;
      },
      updateErrandStatus(taskId: string, status: Extract<ExpirableStatus, "待接单" | "进行中" | "已完成" | "已取消" | "已过期">) {
        commit((current) => ({
          ...current,
          functionInteractions: {
            ...current.functionInteractions,
            errandStatusById: {
              ...current.functionInteractions.errandStatusById,
              [taskId]: status,
            },
          },
          functionPosts: current.functionPosts.map((item) =>
            item.detailId === taskId
              ? {
                  ...item,
                  functionData: {
                    ...item.functionData,
                    status,
                  },
                  status,
                  summaryMeta:
                    item.featureType === "errand"
                      ? `${item.functionData.reward || "赏金面议"} · ${status} · ${item.functionData.start || "起点"} → ${item.functionData.end || "终点"}`
                      : item.summaryMeta,
                }
              : item,
          ),
        }));
      },
      markErrandDelivered(taskId: string) {
        commit((current) => {
          const post = getFunctionPostById(current, taskId);
          const assignment = getErrandAssignment(current, taskId);
          if (!post || !assignment || assignment.runnerId !== getCurrentUserId() || assignment.status !== "in_progress") return current;
          const notification = createWorkflowNotification({
            eventKey: `errand-delivered:${taskId}:${assignment.runnerId}`,
            recipientId: assignment.publisherId,
            action: "已标记跑腿完成，等待你确认",
            postId: taskId,
            postTitle: post.title,
          });
          return {
            ...current,
            errandAssignments: current.errandAssignments.map((item) =>
              item === assignment ? { ...item, status: "awaiting_confirmation" as const, updatedAt: new Date().toISOString() } : item,
            ),
            functionInteractions: {
              ...current.functionInteractions,
              errandStatusById: { ...current.functionInteractions.errandStatusById, [taskId]: "待确认" },
            },
            notifications: prependNotification(current.notifications, notification),
          };
        });
      },
      confirmErrandCompletion(taskId: string) {
        commit((current) => {
          const post = getFunctionPostById(current, taskId);
          const assignment = getErrandAssignment(current, taskId);
          if (!post || !assignment || assignment.publisherId !== getCurrentUserId() || assignment.status !== "awaiting_confirmation") return current;
          const notification = createWorkflowNotification({
            eventKey: `errand-completed:${taskId}:${assignment.runnerId}`,
            recipientId: assignment.runnerId,
            action: "确认了跑腿任务完成，现在可以互相评价",
            postId: taskId,
            postTitle: post.title,
          });
          return {
            ...current,
            errandAssignments: current.errandAssignments.map((item) =>
              item === assignment ? { ...item, status: "completed" as const, updatedAt: new Date().toISOString() } : item,
            ),
            functionPosts: current.functionPosts.map((item) =>
              item.detailId === taskId ? { ...item, status: "已完成", functionData: { ...item.functionData, status: "已完成" } } : item,
            ),
            functionInteractions: {
              ...current.functionInteractions,
              errandStatusById: { ...current.functionInteractions.errandStatusById, [taskId]: "已完成" },
            },
            notifications: prependNotification(current.notifications, notification),
          };
        });
      },
      cancelErrandWorkflow(taskId: string) {
        commit((current) => {
          const post = getFunctionPostById(current, taskId);
          const assignment = getErrandAssignment(current, taskId);
          if (!post || !assignment || assignment.status !== "in_progress" || assignment.runnerId !== getCurrentUserId()) return current;
          const notification = createWorkflowNotification({
            eventKey: `errand-cancelled:${taskId}:${assignment.runnerId}`,
            recipientId: assignment.publisherId,
            action: "退出了这条跑腿任务，任务已重新开放",
            postId: taskId,
            postTitle: post.title,
          });
          return {
            ...current,
            errandAssignments: current.errandAssignments.map((item) =>
              item === assignment ? { ...item, status: "cancelled" as const, updatedAt: new Date().toISOString() } : item,
            ),
            functionInteractions: {
              ...current.functionInteractions,
              acceptedErrandIds: removeValue(current.functionInteractions.acceptedErrandIds, taskId),
              errandStatusById: { ...current.functionInteractions.errandStatusById, [taskId]: "待接单" },
            },
            notifications: prependNotification(current.notifications, notification),
          };
        });
      },
      reserveSkillService(serviceId: string) {
        commit((current) => createMockSkillBooking(current, serviceId, "时间待沟通", ""));
      },
      submitSkillBooking(serviceId: string, preferredTime: string, note = "") {
        commit((current) => createMockSkillBooking(current, serviceId, preferredTime, note));
        const workflow = stateRef.current.workflows.find(
          (item) =>
            item.entityType === "skills" &&
            item.entityId === serviceId &&
            item.participantId === getCurrentUserId() &&
            ["pending", "active", "awaiting_confirmation"].includes(item.status),
        );
        return workflow?.conversationId
          ? { conversationId: workflow.conversationId, workflowId: workflow.id }
          : null;
      },
      cancelSkillReservation(skillId: string) {
        commit((current) => {
          const workflow = current.workflows.find(
            (item) =>
              item.entityType === "skills" &&
              item.entityId === skillId &&
              item.participantId === getCurrentUserId() &&
              ["pending", "active"].includes(item.status),
          );
          return workflow
            ? actOnMockWorkflowState(current, workflow.id, "cancel", "预约者取消预约")
            : current;
        });
      },
      joinBuddyMatch(matchId: string) {
        commit((current) => joinMockBuddy(current, matchId));
        const workflow = stateRef.current.workflows.find(
          (item) =>
            item.entityType === "buddy" &&
            item.entityId === matchId &&
            item.participantId === getCurrentUserId() &&
            ["pending", "active", "awaiting_confirmation"].includes(item.status),
        );
        return workflow
          ? { conversationId: workflow.conversationId ?? null, workflowId: workflow.id }
          : null;
      },
      leaveBuddyMatch(matchId: string) {
        commit((current) => {
          const workflow = current.workflows.find(
            (item) =>
              item.entityType === "buddy" &&
              item.entityId === matchId &&
              item.participantId === getCurrentUserId() &&
              item.stage === "joined",
          );
          if (workflow) {
            return actOnMockWorkflowState(current, workflow.id, "leave", "成员主动退出搭子");
          }
          return {
            ...current,
            functionInteractions: {
              ...current.functionInteractions,
              joinedBuddyIds: removeValue(current.functionInteractions.joinedBuddyIds, matchId),
            },
            conversations: current.conversations.filter((conversation) => conversation.targetId !== `buddy-${matchId}`),
          };
        });
      },
      actOnMockWorkflow(workflowId: string, action: WorkflowActionName, reason = "") {
        commit((current) => actOnMockWorkflowState(current, workflowId, action, reason));
      },
      submitLostFoundClue(entryId: string) {
        commit((current) => ({
          ...current,
          functionInteractions: {
            ...current.functionInteractions,
            clueLostIds: addUnique(current.functionInteractions.clueLostIds, entryId),
          },
        }));
      },
      submitLostFoundCase(entryId: string, message: string) {
        const detail = message.trim();
        if (!detail) return null;
        commit((current) => {
          const post = getFunctionPostById(current, entryId);
          if (!post || post.featureType !== "lost" || post.authorId === getCurrentUserId()) return current;
          const existing = getLostFoundCases(current, entryId).find(
            (record) => record.participantId === getCurrentUserId() && record.status !== "cancelled" && record.status !== "rejected",
          );
          if (existing) return current;
          const now = new Date().toISOString();
          const kind: "clue" | "claim" = post.functionData.kind === "found" ? "claim" : "clue";
          const record = {
            id: `lost-${entryId}-${getCurrentUserId()}-${Date.now()}`,
            postId: entryId,
            kind,
            publisherId: post.authorId,
            participantId: getCurrentUserId(),
            message: detail,
            status: "submitted" as const,
            auditStatus: "pending" as const,
            createdAt: now,
            updatedAt: now,
          };
          const notification = createWorkflowNotification({
            eventKey: `lost-submitted:${record.id}`,
            recipientId: post.authorId,
            action: kind === "claim" ? "提交了私密认领申请" : "提交了一条失物线索",
            postId: entryId,
            postTitle: post.title,
          });
          return appendDirectTaskCard({
            ...current,
            lostFoundCases: [record, ...current.lostFoundCases],
            functionInteractions: {
              ...current.functionInteractions,
              clueLostIds: addUnique(current.functionInteractions.clueLostIds, entryId),
            },
            notifications: prependNotification(current.notifications, notification),
          }, post.authorId, {
            taskId: entryId,
            taskType: "lost",
            title: post.title,
            status: kind === "claim" ? "认领待核对" : "线索待核对",
            href: post.detailHref,
          });
          });
        const post = getFunctionPostById(stateRef.current, entryId);
        const conversation = post
          ? stateRef.current.conversations.find(
              (item) => item.tab === "dm" && item.targetId === post.authorId,
            )
          : undefined;
        return conversation
          ? { conversationId: conversation.id, workflowId: null }
          : null;
      },
      acceptLostFoundCase(caseId: string) {
        commit((current) => {
          const record = current.lostFoundCases.find((item) => item.id === caseId);
          const post = record ? getFunctionPostById(current, record.postId) : undefined;
          if (!record || !post || record.publisherId !== getCurrentUserId() || record.status !== "submitted") return current;
          const notification = createWorkflowNotification({
            eventKey: `lost-accepted:${caseId}`,
            recipientId: record.participantId,
            action: record.kind === "claim" ? "接受了你的认领申请，请通过私信核对" : "采纳了你的线索并准备联系你",
            postId: record.postId,
            postTitle: post.title,
          });
          return {
            ...current,
            lostFoundCases: current.lostFoundCases.map((item) =>
              item.id === caseId
                ? { ...item, status: "accepted" as const, auditStatus: "approved" as const, updatedAt: new Date().toISOString() }
                : item.postId === record.postId && item.status === "submitted"
                  ? { ...item, status: "rejected" as const, updatedAt: new Date().toISOString() }
                  : item,
            ),
            functionInteractions: {
              ...current.functionInteractions,
              lostFoundStatusById: { ...current.functionInteractions.lostFoundStatusById, [record.postId]: "认领中" },
            },
            notifications: prependNotification(current.notifications, notification),
          };
        });
      },
      markLostFoundHandoff(caseId: string) {
        commit((current) => {
          const record = current.lostFoundCases.find((item) => item.id === caseId);
          const post = record ? getFunctionPostById(current, record.postId) : undefined;
          if (!record || !post || record.publisherId !== getCurrentUserId() || record.kind !== "claim" || record.status !== "accepted") return current;
          const notification = createWorkflowNotification({
            eventKey: `lost-handoff:${caseId}`,
            recipientId: record.participantId,
            action: "已标记物品交还，请你确认领取",
            postId: record.postId,
            postTitle: post.title,
          });
          return {
            ...current,
            lostFoundCases: current.lostFoundCases.map((item) =>
              item.id === caseId ? { ...item, status: "handoff_pending" as const, updatedAt: new Date().toISOString() } : item,
            ),
            notifications: prependNotification(current.notifications, notification),
          };
        });
      },
      completeLostFoundCase(caseId: string, thankMessage?: string) {
        commit((current) => {
          const record = current.lostFoundCases.find((item) => item.id === caseId);
          const post = record ? getFunctionPostById(current, record.postId) : undefined;
          if (!record || !post) return current;
          const canComplete =
            (record.kind === "clue" && record.publisherId === getCurrentUserId() && record.status === "accepted") ||
            (record.kind === "claim" && record.participantId === getCurrentUserId() && record.status === "handoff_pending");
          if (!canComplete) return current;
          const finalStatus: ExpirableStatus = record.kind === "claim" ? "已归还" : "已找回";
          const recipientId = record.kind === "claim" ? record.publisherId : record.participantId;
          const notification = createWorkflowNotification({
            eventKey: `lost-completed:${caseId}`,
            recipientId,
            action: record.kind === "claim" ? "确认已领取，物品归还流程完成" : "确认已经找回物品，并向你表示感谢",
            postId: record.postId,
            postTitle: post.title,
          });
          return {
            ...current,
            lostFoundCases: current.lostFoundCases.map((item) =>
              item.id === caseId ? { ...item, status: "completed" as const, thankMessage: thankMessage?.trim() || item.thankMessage, updatedAt: new Date().toISOString() } : item,
            ),
            functionPosts: current.functionPosts.map((item) =>
              item.detailId === record.postId ? { ...item, status: finalStatus, functionData: { ...item.functionData, status: finalStatus, thankMessage: thankMessage?.trim() || "" } } : item,
            ),
            functionInteractions: {
              ...current.functionInteractions,
              resolvedLostIds: addUnique(current.functionInteractions.resolvedLostIds, record.postId),
              lostFoundStatusById: { ...current.functionInteractions.lostFoundStatusById, [record.postId]: finalStatus },
            },
            notifications: prependNotification(current.notifications, notification),
          };
        });
      },
      submitWorkflowReview(input: Omit<WorkflowReview, "id" | "reviewerId" | "createdAt" | "auditStatus">) {
        commit((current) => {
          const exists = current.workflowReviews.some(
            (review) => review.featureType === input.featureType && review.postId === input.postId && review.reviewerId === getCurrentUserId(),
          );
          if (exists || input.revieweeId === getCurrentUserId()) return current;
          const canReview = input.featureType === "market"
            ? false
            : (() => {
                const workflow = current.workflows.find(
                  (item) =>
                    item.entityId === input.postId &&
                    item.entityType === input.featureType &&
                    item.status === "completed",
                );
                if (workflow) {
                  return [workflow.ownerId, workflow.participantId].includes(
                    getCurrentUserId(),
                  );
                }
                const assignment = getErrandAssignment(current, input.postId);
                return Boolean(
                  input.featureType === "errand" &&
                  assignment?.status === "completed" &&
                  [assignment.publisherId, assignment.runnerId].includes(
                    getCurrentUserId(),
                  ),
                );
              })();
          if (!canReview) return current;
          const review: WorkflowReview = {
            ...input,
            id: `review-${input.featureType}-${input.postId}-${getCurrentUserId()}`,
            reviewerId: getCurrentUserId(),
            rating: Math.max(1, Math.min(5, input.rating)),
            comment: input.comment?.trim() || undefined,
            auditStatus: "pending",
            createdAt: new Date().toISOString(),
          };
          const post = getFunctionPostById(current, input.postId);
          const notification = post
            ? createWorkflowNotification({
                eventKey: `workflow-review:${review.id}`,
                recipientId: input.revieweeId,
                action: `完成了对你的 ${review.rating} 星评价`,
                postId: input.postId,
                postTitle: post.title,
              })
            : null;
          return {
            ...current,
            workflowReviews: [review, ...current.workflowReviews],
            notifications: notification ? prependNotification(current.notifications, notification) : current.notifications,
          };
        });
      },
      markLostFoundResolved(entryId: string) {
        commit((current) => ({
          ...current,
          functionInteractions: {
            ...current.functionInteractions,
            resolvedLostIds: addUnique(current.functionInteractions.resolvedLostIds, entryId),
            lostFoundStatusById: {
              ...current.functionInteractions.lostFoundStatusById,
              [entryId]: "已找回",
            },
          },
        }));
      },
      updateLostFoundStatus(
        entryId: string,
        status: Extract<ExpirableStatus, "寻找中" | "待认领" | "认领中" | "已找回" | "已认领" | "已归还" | "已关闭" | "已过期">,
        thankMessage?: string,
      ) {
        commit((current) => ({
          ...current,
          functionInteractions: {
            ...current.functionInteractions,
            resolvedLostIds:
              status === "已找回" || status === "已认领" || status === "已归还"
                ? addUnique(current.functionInteractions.resolvedLostIds, entryId)
                : current.functionInteractions.resolvedLostIds,
            lostFoundStatusById: {
              ...current.functionInteractions.lostFoundStatusById,
              [entryId]: status,
            },
          },
          functionPosts: current.functionPosts.map((item) =>
            item.detailId === entryId
              ? {
                  ...item,
                  functionData: {
                    ...item.functionData,
                    status,
                    ...(status === "已归还" ? { returnedAt: new Date().toISOString(), thankMessage: thankMessage || "" } : {}),
                  },
                  status,
                  summaryMeta:
                    item.featureType === "lost"
                      ? `${item.functionData.kind === "found" ? "我捡到" : "我丢了"} · ${status} · ${item.functionData.location || "地点待补充"}`
                      : item.summaryMeta,
                }
              : item,
          ),
        }));
      },
      updateFunctionPostStatus(detailId: string, status: ExpirableStatus) {
        commit((current) => {
          const item = current.functionPosts.find((p) => p.detailId === detailId);
          const isBuddy = item?.featureType === "buddy";
          const isMarket = item?.featureType === "market";
          return {
            ...current,
            functionPosts: current.functionPosts.map((p) =>
              p.detailId === detailId
                ? {
                    ...p,
                    status,
                    functionData: {
                      ...p.functionData,
                      status,
                    },
                    summaryMeta:
                      p.featureType === "market"
                        ? `${p.functionData.price || "价格面议"} · ${translateStatus(status)} · ${p.functionData.location || "校内面交"}`
                        : p.summaryMeta,
                  }
                : p,
            ),
            ...(isBuddy
              ? {
                  functionInteractions: {
                    ...current.functionInteractions,
                    buddyStatusById: {
                      ...current.functionInteractions.buddyStatusById,
                      [detailId]: status,
                    },
                  },
                }
              : {}),
            ...(isMarket
              ? {
                  functionInteractions: {
                    ...current.functionInteractions,
                    marketStatusById: {
                      ...current.functionInteractions.marketStatusById,
                      [detailId]: status,
                    },
                  },
                }
              : {}),
          };
        });
      },
      hugTreehole(entryId: string) {
        commit((current) => ({
          ...current,
          functionInteractions: {
            ...current.functionInteractions,
            huggedTreeholeIds: addUnique(current.functionInteractions.huggedTreeholeIds, entryId),
          },
        }));
      },
      blockUser(profileId: string) {
        if (!profileId || profileId === getCurrentUserId()) return;

        commit((current) => ({
          ...current,
          blockedUserIds: addUnique(current.blockedUserIds, profileId),
          followingIds: removeValue(current.followingIds, profileId),
          conversations: current.conversations.map((conversation) =>
            conversation.tab === "dm" && conversation.targetId === profileId
              ? { ...conversation, blocked: true, unread: 0 }
              : conversation,
          ),
        }));
      },
      unblockUser(profileId: string) {
        commit((current) => ({
          ...current,
          blockedUserIds: removeValue(current.blockedUserIds, profileId),
          conversations: current.conversations.map((conversation) =>
            conversation.tab === "dm" && conversation.targetId === profileId
              ? { ...conversation, blocked: false }
              : conversation,
          ),
        }));
      },
      createOrOpenConversation(profileId: string) {
        let conversationId = `dm-${profileId}`;
        commit((current) => {
          if (!profileId || current.blockedUserIds.includes(profileId)) {
            return current;
          }

          const existing = current.conversations.find(
            (conversation) => conversation.tab === "dm" && conversation.targetId === profileId,
          );

          if (existing) {
            conversationId = existing.id;
            return {
              ...current,
              conversations: current.conversations.map((conversation) =>
                conversation.id === existing.id ? { ...conversation, blocked: false } : conversation,
              ),
            };
          }

          const next = buildDirectConversation(profileId);
          conversationId = next.id;
          return {
            ...current,
            conversations: [next, ...current.conversations],
          };
        });

        return conversationId;
      },
      createOrOpenGroupConversation(slug: string) {
        let conversationId = `group-${slug}`;
        commit((current) => {
          const existing = current.conversations.find(
            (conversation) => conversation.tab === "group" && conversation.targetId === slug,
          );

          if (existing) {
            conversationId = existing.id;
            return {
              ...current,
              conversations: [
                { ...existing, blocked: false },
                ...current.conversations.filter((conversation) => conversation.id !== existing.id),
              ],
            };
          }

          if (slug.startsWith("buddy-")) {
            const matchId = slug.replace(/^buddy-/, "");
            const next = buildBuddyGroupConversation(matchId, "搭子小队");
            conversationId = next.id;
            return {
              ...current,
              conversations: [next, ...current.conversations],
            };
          }

          const next = upsertCircleGroupConversation(current, slug);
          const created = next.conversations.find(
            (conversation) => conversation.tab === "group" && conversation.targetId === slug,
          );
          conversationId = created?.id ?? conversationId;
          return next;
        });

        return conversationId;
      },
      createOrOpenBuddyConversation(matchId: string, title: string) {
        let conversationId = `buddy-group-${matchId}`;
        commit((current) => {
          const targetId = `buddy-${matchId}`;
          const existing = current.conversations.find(
            (conversation) => conversation.tab === "group" && conversation.targetId === targetId,
          );

          if (existing) {
            conversationId = existing.id;
            return {
              ...current,
              conversations: [
                { ...existing, blocked: false },
                ...current.conversations.filter((conversation) => conversation.id !== existing.id),
              ],
            };
          }

          const next = buildBuddyGroupConversation(matchId, title);
          conversationId = next.id;
          return {
            ...current,
            conversations: [next, ...current.conversations],
          };
        });

        return conversationId;
      },
      setConversationUnread(conversationId: string, unread: number) {
        commit((current) => ({
          ...current,
          conversations: current.conversations.map((conversation) =>
            conversation.id === conversationId
              ? {
                  ...conversation,
                  unread: Math.max(0, unread),
                }
              : conversation,
          ),
        }));
      },
      toggleConversationPinned(conversationId: string) {
        commit((current) => ({
          ...current,
          conversations: current.conversations.map((conversation) =>
            conversation.id === conversationId
              ? {
                  ...conversation,
                  pinned: !conversation.pinned,
                }
              : conversation,
          ),
        }));
      },
      toggleConversationMuted(conversationId: string) {
        commit((current) => ({
          ...current,
          conversations: current.conversations.map((conversation) =>
            conversation.id === conversationId
              ? {
                  ...conversation,
                  muted: !conversation.muted,
                }
              : conversation,
          ),
        }));
      },
      sendMessage(conversationId: string, text: string, mediaAssetIds: string[] = [], replyToMessageId?: string) {
        commit((current) => {
          const actorId = getCurrentUserId();
          const source = current.conversations.find((conversation) => conversation.id === conversationId);
          if (!source || source.closedAt) return current;
          const messageId = `${conversationId}-${Date.now()}`;
          const message = {
            id: messageId,
            from: "me" as const,
            senderId: actorId,
            text,
            time: "刚刚",
            createdAtIso: new Date().toISOString(),
            mediaAssetIds,
            replyToMessageId,
            status: "sent" as const,
          };
          const conversations = current.conversations
            .map((conversation) => conversation.id === conversationId ? {
              ...conversation,
              lastMessage: text || `[图片 ${mediaAssetIds.length} 张]`,
              lastTime: "刚刚",
              unread: 0,
              participantIds: conversation.participantIds ?? [actorId, conversation.targetId],
              messages: [...conversation.messages, message],
            } : conversation)
            .sort((a, b) => Number(b.id === conversationId) - Number(a.id === conversationId));

          let viewerStateByUser = current.viewerStateByUser;
          if (source.tab === "dm" && source.targetId !== actorId) {
            const targetId = source.targetId;
            const targetProfile = profiles.find((profile) => profile.id === targetId);
            const targetViewer = viewerStateByUser[targetId] ?? (targetProfile ? createMockViewerState(targetProfile) : undefined);
            if (targetViewer) {
              const targetConversation = targetViewer.conversations.find((conversation) => conversation.tab === "dm" && conversation.targetId === actorId);
              const mirroredMessage = { ...message, from: "them" as const };
              const mirroredConversation: MockConversation = targetConversation ? {
                ...targetConversation,
                lastMessage: text || `[图片 ${mediaAssetIds.length} 张]`,
                lastTime: "刚刚",
                unread: targetConversation.unread + 1,
                messages: [...targetConversation.messages, mirroredMessage],
              } : {
                id: `dm-${actorId}`,
                tab: "dm",
                targetId: actorId,
                name: current.profile.nickname,
                initials: current.profile.initials,
                lastMessage: text || `[图片 ${mediaAssetIds.length} 张]`,
                lastTime: "刚刚",
                unread: 1,
                meta: "站内私信",
                status: "刚刚",
                participantIds: [targetId, actorId],
                messages: [mirroredMessage],
              };
              viewerStateByUser = {
                ...viewerStateByUser,
                [targetId]: {
                  ...targetViewer,
                  conversations: [mirroredConversation, ...targetViewer.conversations.filter((conversation) => conversation.id !== mirroredConversation.id)],
                },
              };
            }
          }

          return { ...current, conversations, viewerStateByUser };
        });
      },
      shareContentToConversation(conversationId: string, card: MessageContentCardViewModel) {
        commit((current) => {
          const actorId = getCurrentUserId();
          const source = current.conversations.find((conversation) => conversation.id === conversationId);
          if (!source) return current;
          const messageId = `${conversationId}-${Date.now()}`;
          const message: MockMessage = {
            id: messageId,
            from: "me",
            senderId: actorId,
            kind: "content",
            text: `分享了一个内容：${card.title}`,
            time: "刚刚",
            createdAtIso: new Date().toISOString(),
            contentCard: card,
            status: "sent",
          };
          const conversations = current.conversations
            .map((conversation) => conversation.id === conversationId ? {
              ...conversation,
              lastMessage: `[分享] ${card.title}`,
              lastTime: "刚刚",
              unread: 0,
              participantIds: conversation.participantIds ?? [actorId, conversation.targetId],
              messages: [...conversation.messages, message],
            } : conversation)
            .sort((a, b) => Number(b.id === conversationId) - Number(a.id === conversationId));
          return { ...current, conversations };
        });
      },
      sendMockMessage(conversationId: string, text: string) {
        commit((current) => ({
          ...current,
          conversations: current.conversations
            .map((conversation) =>
              conversation.id === conversationId
                ? {
                    ...conversation,
                    lastMessage: text,
                    lastTime: "刚刚",
                    unread: 0,
                    messages: [
                      ...conversation.messages,
                      {
                        id: `${conversationId}-${Date.now()}`,
                        from: "me" as const,
                        text,
                        time: "刚刚",
                      },
                    ],
                  }
                : conversation,
            )
            .sort((a, b) => Number(b.id === conversationId) - Number(a.id === conversationId)),
        }));
      },
      deleteConversation(conversationId: string) {
        commit((current) => ({
          ...current,
          conversations: current.conversations.filter((item) => item.id !== conversationId),
        }));
      },
      clearConversation(conversationId: string) {
        commit((current) => ({
          ...current,
          conversations: current.conversations.map((conversation) =>
            conversation.id === conversationId
              ? {
                  ...conversation,
                  lastMessage: "会话已在本地 mock 清空",
                  lastTime: "刚刚",
                  unread: 0,
                  messages: [],
                }
              : conversation,
          ),
        }));
      },
      clearChatMessages(conversationId: string) {
        commit((current) => ({
          ...current,
          conversations: current.conversations.map((conversation) =>
            conversation.id === conversationId
              ? {
                  ...conversation,
                  lastMessage: "会话已清空",
                  lastTime: "刚刚",
                  unread: 0,
                  messages: [],
                }
              : conversation,
          ),
        }));
      },
      blockConversation(conversationId: string) {
        commit((current) => {
          const target = current.conversations.find((conversation) => conversation.id === conversationId);
          const blockedUserIds =
            target?.tab === "dm"
              ? addUnique(current.blockedUserIds, target.targetId)
              : current.blockedUserIds;

          return {
            ...current,
            blockedUserIds,
            conversations: current.conversations.map((conversation) =>
              conversation.id === conversationId
                ? { ...conversation, blocked: true, unread: 0 }
                : conversation,
            ),
          };
        });
      },
      muteFeedSource(sourceSlug: string) {
        commit((current) => ({
          ...current,
          feedPreferences: {
            ...current.feedPreferences,
            mutedSourceSlugs: addUnique(current.feedPreferences.mutedSourceSlugs, sourceSlug),
          },
        }));
      },
      unmuteFeedSource(sourceSlug: string) {
        commit((current) => ({
          ...current,
          feedPreferences: {
            ...current.feedPreferences,
            mutedSourceSlugs: removeValue(current.feedPreferences.mutedSourceSlugs, sourceSlug),
          },
        }));
      },
      muteContentType(contentType: string) {
        commit((current) => ({
          ...current,
          feedPreferences: {
            ...current.feedPreferences,
            mutedContentTypes: addUnique(current.feedPreferences.mutedContentTypes, contentType),
          },
        }));
      },
      unmuteContentType(contentType: string) {
        commit((current) => ({
          ...current,
          feedPreferences: {
            ...current.feedPreferences,
            mutedContentTypes: removeValue(current.feedPreferences.mutedContentTypes, contentType),
          },
        }));
      },
      setLayoutPreference(layout: FeedLayout) {
        commit((current) => ({ ...current, layout }));
      },
      setThemePreference(theme: ThemeKey) {
        commit((current) => ({ ...current, theme }));
      },
      markMarketSold(productId: string) {
        commit((current) => {
          const item = current.functionPosts.find((p) => p.detailId === productId);
          const sellerId = item?.authorId ?? getCurrentUserId();
          const buyerId = getCurrentUserId() === sellerId ? "u-chen" : getCurrentUserId();
          const priceStr = item ? String(item.functionData.price || "价格面议") : "价格面议";
          const locationStr = item ? String(item.functionData.location || "校内面交") : "校内面交";

          return {
            ...current,
            functionPosts: current.functionPosts.map((p) =>
              p.detailId === productId
                ? {
                    ...p,
                    status: "已售出" as ExpirableStatus,
                    functionData: { ...p.functionData, status: "已售出" },
                    summaryMeta: `${priceStr} · 已售出 · ${locationStr}`,
                  }
                : p,
            ),
            functionInteractions: {
              ...current.functionInteractions,
              marketStatusById: {
                ...current.functionInteractions.marketStatusById,
                [productId]: "已售出",
              },
            },
            pendingTransactions: [
              ...current.pendingTransactions,
              {
                productId,
                sellerId,
                buyerId,
                price: priceStr,
                createdAt: new Date().toISOString(),
                status: "pending" as const,
              },
            ],
            userMarketStats: {
              ...current.userMarketStats,
              marketPublished: (current.userMarketStats.marketPublished || 0) + 1,
            },
          };
        });
      },
      confirmMarketPurchase(productId: string) {
        commit((current) => {
          const transaction = current.pendingTransactions.find((t) => t.productId === productId && t.status === "pending");
          if (!transaction) return current;

          const isSeller = transaction.sellerId === getCurrentUserId();

          return {
            ...current,
            pendingTransactions: current.pendingTransactions.map((t) =>
              t.productId === productId ? { ...t, status: "completed" as const } : t,
            ),
            userMarketStats: {
              ...current.userMarketStats,
              marketSold: isSeller ? current.userMarketStats.marketSold + 1 : current.userMarketStats.marketSold,
              marketBought: !isSeller ? current.userMarketStats.marketBought + 1 : current.userMarketStats.marketBought,
            },
          };
        });
      },
      cancelMarketTransaction(productId: string) {
        commit((current) => {
          const pendingTransactions = current.pendingTransactions.filter((t) => t.productId !== productId);
          const marketStatusById = { ...current.functionInteractions.marketStatusById };
          delete marketStatusById[productId];

          return {
            ...current,
            pendingTransactions,
            functionInteractions: {
              ...current.functionInteractions,
              marketStatusById,
            },
            functionPosts: current.functionPosts.map((p) =>
              p.detailId === productId
                ? {
                    ...p,
                    status: "active" as ExpirableStatus,
                    functionData: { ...p.functionData, status: "active" },
                    summaryMeta: `${p.functionData.price || "价格面议"} · 在售 · ${p.functionData.location || "校内面交"}`,
                  }
                : p,
            ),
          };
        });
      },
      submitMarketReview(productId: string, rating: number, comment?: string) {
        commit((current) => {
          const transaction = current.pendingTransactions.find((t) => t.productId === productId && t.status === "completed");
          if (!transaction) return current;

          const existingReview = current.marketReviews.find(
            (r) => r.productId === productId && r.reviewerId === getCurrentUserId(),
          );
          if (existingReview) return current;

          const newReview: MarketReview = {
            productId,
            reviewerId: getCurrentUserId(),
            rating: Math.max(1, Math.min(5, rating)),
            comment,
            createdAt: new Date().toISOString(),
          };

          const productReviews = [...current.marketReviews.filter((r) => r.productId === productId), newReview];
          const avgRating = productReviews.reduce((sum, r) => sum + r.rating, 0) / productReviews.length;

          return {
            ...current,
            marketReviews: [...current.marketReviews, newReview],
            userMarketStats: {
              ...current.userMarketStats,
              marketRating: avgRating,
              marketReviewCount: current.userMarketStats.marketReviewCount + 1,
            },
          };
        });
      },
      delistMarketItem(productId: string) {
        commit((current) => ({
          ...current,
          functionPosts: current.functionPosts.map((p) =>
            p.detailId === productId
              ? {
                  ...p,
                  status: "已下架" as ExpirableStatus,
                  functionData: { ...p.functionData, status: "已下架" },
                  summaryMeta: `${p.functionData.price || "价格面议"} · 已下架 · ${p.functionData.location || "校内面交"}`,
                }
              : p,
          ),
          functionInteractions: {
            ...current.functionInteractions,
            marketStatusById: {
              ...current.functionInteractions.marketStatusById,
              [productId]: "已下架",
            },
          },
        }));
      },
      relistMarketItem(productId: string) {
        commit((current) => ({
          ...current,
          functionPosts: current.functionPosts.map((p) =>
            p.detailId === productId
              ? {
                  ...p,
                  status: "active" as ExpirableStatus,
                  functionData: { ...p.functionData, status: "active" },
                  summaryMeta: `${p.functionData.price || "价格面议"} · 在售 · ${p.functionData.location || "校内面交"}`,
                }
              : p,
          ),
          functionInteractions: {
            ...current.functionInteractions,
            marketStatusById: {
              ...current.functionInteractions.marketStatusById,
              [productId]: "active",
            },
          },
        }));
      },
      switchUser(userId: string) {
        const newProfile = profiles.find((p) => p.id === userId);
        if (!newProfile) return;

        try {
          persistMockStore(stateRef.current);
        } catch {
          // Switching the demo viewer still works if storage is unavailable.
        }
        setCurrentUserId(userId);
        window.location.reload();
      },
    }),
    [commit],
  );

  return {
    ready,
    state,
    ...actions,
  };
}

export { MOCK_STORE_STORAGE_KEY };
