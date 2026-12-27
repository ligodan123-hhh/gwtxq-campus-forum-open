"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FilePenLine, LoaderCircle, Trash2 } from "lucide-react";

import { ContentManagementView } from "@/components/content-management-view";
import { MockDialog } from "@/components/mock-dialog";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api-client";
import {
  createContentEditPolicy,
  getManagedContentStatusActions,
  inferManagedContentType,
  MANAGED_CONTENT_TYPE_LABELS,
  normalizeManagedContentStatus,
  type ManagedContentAction,
  type ManagedContentViewModel,
} from "@/lib/content-management";
import type { ServerFeedItem } from "@/lib/community/types";

type ManagedServerFeedItem = ServerFeedItem & {
  workflowCount: number;
  updatedAt?: string;
  moderation?: ManagedContentViewModel["moderation"];
};
type ManagedPostPage = {
  items: ManagedServerFeedItem[];
  nextCursor: string | null;
  total: number;
};
type ServerDraft = {
  id: string;
  type: string;
  title: string;
  body: string;
  updatedAt: string;
};

export function ServerContentManagementClient() {
  const queryClient = useQueryClient();
  const [draftToDelete, setDraftToDelete] = useState<ServerDraft | null>(null);
  const posts = useQuery({
    queryKey: ["me", "posts", "management"],
    queryFn: () => apiRequest<ManagedPostPage>("/api/me/posts?manage=1&limit=100"),
  });
  const drafts = useQuery({
    queryKey: ["me", "drafts"],
    queryFn: () => apiRequest<ServerDraft[]>("/api/me/drafts"),
  });

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["me", "posts"] }),
      queryClient.invalidateQueries({ queryKey: ["feed"] }),
      queryClient.invalidateQueries({ queryKey: ["profile"] }),
      queryClient.invalidateQueries({ queryKey: ["post"] }),
      queryClient.invalidateQueries({ queryKey: ["search"] }),
    ]);
  };
  const update = useMutation({
    mutationFn: ({ id, values }: { id: string; values: Record<string, unknown> }) =>
      apiRequest(`/api/posts/${id}`, {
        method: "PATCH",
        body: JSON.stringify(values),
      }),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: (id: string) => apiRequest(`/api/posts/${id}`, { method: "DELETE" }),
    onSuccess: refresh,
  });
  const removeDraft = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/api/me/drafts/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      setDraftToDelete(null);
      await queryClient.invalidateQueries({ queryKey: ["me", "drafts"] });
    },
  });

  const items = useMemo(() => {
    return (posts.data?.items ?? []).map((item): ManagedContentViewModel => {
      const type = inferManagedContentType({ type: item.type });
      const status = item.moderation?.hidden
        ? { key: "platform_hidden", label: "展示受限", group: "stopped" as const }
        : normalizeManagedContentStatus(
            item.status,
            item.publicationState,
            item.auditStatus,
          );
      const relatedTaskCount = item.workflowCount;
      const policy = createContentEditPolicy({
        type,
        status: item.status,
        hasWorkflow: relatedTaskCount > 0,
      });
      return {
        id: item.id,
        type,
        typeLabel: MANAGED_CONTENT_TYPE_LABELS[type],
        title: item.title,
        summary: item.summary || item.body || "暂未补充内容摘要",
        sourceName: item.circle?.name ?? MANAGED_CONTENT_TYPE_LABELS[type],
        sourceHref: item.circle ? `/circles/${item.circle.slug}` : type === "daily" ? "/" : `/circles/${type === "lost" ? "lost-found" : type}`,
        sourceAvatarUrl: item.circle?.avatarUrl ?? null,
        detailHref: `/posts/${item.id}`,
        editHref: `/creator-center/content/${encodeURIComponent(item.id)}/edit?from=${encodeURIComponent("/creator-center")}`,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt ?? item.createdAt,
        scheduledAt: item.scheduledAt,
        auditStatus: item.auditStatus,
        status,
        stats: item.stats,
        relatedTaskCount,
        canEdit: item.moderation?.hidden ? false : policy.canEdit,
        editBlockedReason: item.moderation?.hidden
          ? "该内容当前展示受限。你可以查看具体原因，并在期限内申诉。"
          : policy.reason,
        statusActions:
          relatedTaskCount > 0 || item.moderation?.hidden
            ? []
            : getManagedContentStatusActions(type, status),
        moderation: item.moderation,
      };
    });
  }, [posts.data]);

  return (
    <>
      <ContentManagementView
      items={items}
      draftCount={drafts.data?.length ?? 0}
      loading={posts.isLoading}
      error={posts.error instanceof Error ? posts.error.message : undefined}
      modeLabel="草稿、排期、审核和已发布内容统一在这里管理"
      draftContent={
        drafts.isLoading ? (
          <div className="grid min-h-40 place-items-center">
            <LoaderCircle className="size-5 animate-spin text-primary" />
          </div>
        ) : drafts.data?.length ? (
          <div className="grid gap-3">
            {drafts.data.map((draft) => (
              <article key={draft.id} className="flex items-center gap-3 rounded-[18px] border border-border bg-card p-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-[13px] bg-secondary text-primary"><FilePenLine className="size-4" /></span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{draft.title || draft.body.slice(0, 32) || "未命名草稿"}</p>
                  <p className="mt-1 text-xs text-muted-foreground">更新于 {new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(draft.updatedAt))}</p>
                </div>
                <Button asChild size="sm" variant="outline" className="rounded-xl"><Link href={`/post/new?type=${encodeURIComponent(draft.type)}&draft=${encodeURIComponent(draft.id)}`}>继续</Link></Button>
                <Button type="button" size="sm" variant="outline" className="rounded-xl border-destructive/20 bg-destructive/5 text-destructive" disabled={removeDraft.isPending} onClick={() => setDraftToDelete(draft)}><Trash2 className="size-4" />删除</Button>
              </article>
            ))}
          </div>
        ) : (
          <div className="rounded-[18px] border border-dashed border-border p-8 text-center text-sm text-muted-foreground">还没有草稿。</div>
        )
      }
      onRetry={() => void posts.refetch()}
      onDelete={async (item) => {
        await remove.mutateAsync(item.id);
      }}
      onStatusChange={async (
        item: ManagedContentViewModel,
        action: ManagedContentAction,
      ) => {
        await update.mutateAsync({
          id: item.id,
          values: {
            ...(action.targetStatus ? { status: action.targetStatus } : {}),
            ...(action.targetPublicationState
              ? { publicationState: action.targetPublicationState }
              : {}),
          },
        });
      }}
      />
      <MockDialog
        open={Boolean(draftToDelete)}
        title="删除草稿"
        description="删除后无法恢复，但不会影响已经发布的内容。"
        variant="confirm"
        onClose={() => setDraftToDelete(null)}
        actions={
          <>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setDraftToDelete(null)}
            >
              取消
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={removeDraft.isPending}
              onClick={() => {
                if (draftToDelete) removeDraft.mutate(draftToDelete.id);
              }}
            >
              确认删除
            </Button>
          </>
        }
      />
    </>
  );
}
