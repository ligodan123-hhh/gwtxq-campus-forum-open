"use client";

import { useMemo } from "react";

import { ContentManagementView } from "@/components/content-management-view";
import { useMockStore } from "@/hooks/use-mock-store";
import {
  createContentEditPolicy,
  getManagedContentStatusActions,
  inferManagedContentType,
  MANAGED_CONTENT_TYPE_LABELS,
  normalizeManagedContentStatus,
  type ManagedContentAction,
  type ManagedContentViewModel,
} from "@/lib/content-management";
import {
  getFunctionPostStatus,
  getCircleFromStore,
  getMyFeedItems,
  getTaskCenterItems,
  type ExpirableStatus,
  type MockFunctionPost,
} from "@/lib/mock-store";

export function CreatorCenterClient() {
  const {
    state,
    deletePost,
    updatePostStatus,
    updatePublicationState,
    updateFunctionPostStatus,
    updateErrandStatus,
    updateLostFoundStatus,
    delistMarketItem,
    relistMarketItem,
  } = useMockStore();

  const items = useMemo(() => {
    const taskCounts = new Map<string, number>();
    Object.values(getTaskCenterItems(state, state.profile.id))
      .flat()
      .forEach((item) => taskCounts.set(item.id, (taskCounts.get(item.id) ?? 0) + 1));

    return getMyFeedItems(state, state.profile.id).map((item): ManagedContentViewModel => {
      const type = inferManagedContentType(item);
      const rawStatus = item.featureType
        ? getFunctionPostStatus(state, item as MockFunctionPost)
        : item.status ?? "active";
      const scheduleIsDue =
        item.publicationState === "scheduled" &&
        item.auditStatus === "approved" &&
        Boolean(item.scheduledAt) &&
        new Date(item.scheduledAt!).getTime() <= Date.now();
      const publicationState = scheduleIsDue
        ? "published"
        : item.publicationState;
      const status = normalizeManagedContentStatus(
        rawStatus,
        publicationState,
        item.auditStatus,
      );
      const relatedTaskCount = taskCounts.get(item.detailId) ?? 0;
      const buddyParticipants =
        type === "buddy" && typeof (item as MockFunctionPost).functionData?.currentPeople === "number"
          ? Number((item as MockFunctionPost).functionData.currentPeople) - 1
          : 0;
      const policy = createContentEditPolicy({
        type,
        status: rawStatus,
        hasWorkflow: relatedTaskCount > 0 || buddyParticipants > 0,
      });
      const sourceCircle = item.sourceSlug
        ? getCircleFromStore(state, item.sourceSlug)
        : undefined;

      return {
        id: item.detailId,
        type,
        typeLabel: MANAGED_CONTENT_TYPE_LABELS[type],
        title: item.title,
        summary: item.excerpt || item.summaryMeta || "暂未补充内容摘要",
        sourceName: item.source,
        sourceHref: item.sourceSlug ? `/circles/${item.sourceSlug}` : "/",
        sourceAvatarUrl: sourceCircle?.avatarUrl ?? null,
        detailHref: item.detailHref,
        editHref: `/creator-center/content/${encodeURIComponent(item.detailId)}/edit?from=${encodeURIComponent("/creator-center")}`,
        createdAt: item.createdAtIso ?? item.createdAt,
        updatedAt: item.createdAtIso ?? item.createdAt,
        scheduledAt: publicationState === "scheduled" ? item.scheduledAt : null,
        auditStatus: item.auditStatus,
        status,
        stats: item.stats,
        relatedTaskCount,
        canEdit: policy.canEdit,
        editBlockedReason: policy.reason,
        statusActions: relatedTaskCount > 0 ? [] : getManagedContentStatusActions(type, status),
      };
    });
  }, [state]);

  async function changeStatus(
    item: ManagedContentViewModel,
    action: ManagedContentAction,
  ) {
    if (action.targetPublicationState)
      updatePublicationState(item.id, action.targetPublicationState);
    if (item.type === "market") {
      if (action.id === "restore") relistMarketItem(item.id);
      else delistMarketItem(item.id);
      return;
    }
    if (item.type === "errand") {
      updateErrandStatus(item.id, action.id === "restore" ? "待接单" : "已取消");
      return;
    }
    if (item.type === "lost") {
      updateLostFoundStatus(item.id, action.id === "restore" ? "寻找中" : "已关闭");
      return;
    }
    if (item.type === "skills") {
      updateFunctionPostStatus(item.id, action.id === "restore" ? "active" : "暂停接单");
      return;
    }
    if (item.type === "buddy" || item.type === "treehole") {
      updateFunctionPostStatus(item.id, (action.id === "restore" ? "active" : "已关闭") as ExpirableStatus);
      return;
    }
    if (action.targetStatus) updatePostStatus(item.id, action.targetStatus);
  }

  return (
    <ContentManagementView
      items={items}
      draftCount={state.drafts.length}
      modeLabel="草稿会自动保存，发布状态可随时管理"
      onDelete={(item) => deletePost(item.id)}
      onStatusChange={changeStatus}
    />
  );
}
