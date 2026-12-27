import { apiRequest } from "@/lib/api-client";
import { fromServerFeedItem } from "@/lib/community/server-feed-normalizer";
import type { CommunityRepository } from "@/lib/community/repository";
import type {
  CommunityCommandResult,
  ContentReportInput,
  ContentReportReceipt,
  ContentFeedPage,
  ContentViewModel,
  FeedQuery,
  PostInteractionPatch,
  SearchQuery,
  SearchResultPage,
  ServerFeedItem,
} from "@/lib/community/types";
import { broadcastCommunitySync } from "@/lib/community/sync-events";
import { feedRequestSelection } from "@/lib/community/home-feed-query";

type ServerFeedPage = {
  items: ServerFeedItem[];
  nextCursor: string | null;
  sessionId: string | null;
};

function success<T = unknown>(data?: T, message?: string): CommunityCommandResult<T> {
  return { ok: true, data: data as T, message };
}

async function command<T>(work: () => Promise<T>, message?: string): Promise<CommunityCommandResult<T>> {
  try {
    return success(await work(), message);
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "操作失败，请稍后重试。" };
  }
}

export class ApiCommunityRepository implements CommunityRepository {
  readonly mode = "api" as const;

  getFeedSnapshot() {
    return null;
  }

  async fetchFeedPage(query: FeedQuery, cursor?: string | null): Promise<ContentFeedPage> {
    const params = new URLSearchParams({ limit: String(query.limit ?? 40) });
    const selection = feedRequestSelection(query);
    params.set("mode", selection.mode);
    if (selection.type) params.set("type", selection.type);
    if (cursor) params.set("cursor", cursor);
    const page = await apiRequest<ServerFeedPage>(`/api/feed?${params.toString()}`);
    return { ...page, items: page.items.map(fromServerFeedItem) };
  }

  toggleInteraction(contentId: string, action: "like" | "save", active?: boolean) {
    return command<PostInteractionPatch>(
      async () => {
        const result = await apiRequest<{
          liked?: boolean;
          saved?: boolean;
          total: number;
        }>(`/api/posts/${contentId}/${action}`, {
          method: "POST",
          ...(active === undefined
            ? {}
            : {
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ active }),
              }),
        });
        return {
          contentId,
          ...(action === "like"
            ? { liked: Boolean(result.liked), likeCount: result.total }
            : { saved: Boolean(result.saved), saveCount: result.total }),
        };
      },
      action === "like" ? "点赞状态已更新。" : "收藏状态已更新。",
    );
  }

  async search(query: SearchQuery): Promise<SearchResultPage> {
    const params = new URLSearchParams({
      q: query.query,
      type: query.type ?? "all",
      limit: String(query.limit ?? 30),
    });
    if (query.cursor) params.set("cursor", query.cursor);
    return apiRequest<SearchResultPage>(`/api/search?${params.toString()}`);
  }

  followUser(userId: string) {
    return command(
      async () => {
        const result = await apiRequest<{ following: boolean }>(
          `/api/profiles/${userId}/follow`,
          { method: "POST" },
        );
        broadcastCommunitySync({ type: "content.changed" });
        return result;
      },
    );
  }

  blockUser(userId: string) {
    return command(
      async () => {
        const result = await apiRequest(`/api/profiles/${userId}/block`, {
          method: "POST",
        });
        broadcastCommunitySync({ type: "content.changed" });
        return result;
      },
      "已屏蔽作者；对方内容和私信将不再出现，可在设置中解除。",
    );
  }

  hideContent(contentId: string, sessionId?: string | null) {
    return command(
      () => apiRequest("/api/feed/events", {
        method: "POST",
        body: JSON.stringify({ events: [{ postId: contentId, sessionId, type: "hide" }] }),
      }),
      "已从你的信息流隐藏这一条，可立即撤销。",
    );
  }

  undoHideContent(contentId: string) {
    return command(
      () => apiRequest("/api/feed/events", {
        method: "DELETE",
        body: JSON.stringify({ postId: contentId, type: "hide" }),
      }),
      "已恢复这一条内容。",
    );
  }

  reduceSimilar(content: ContentViewModel) {
    return command(
      () => apiRequest("/api/feed/events", {
        method: "POST",
        body: JSON.stringify({ events: [{ postId: content.contentId, type: "not_interested" }] }),
      }),
      "以后会减少推荐这类内容，可立即撤销。",
    );
  }

  undoReduceSimilar(content: ContentViewModel) {
    return command(
      () => apiRequest("/api/feed/events", {
        method: "DELETE",
        body: JSON.stringify({
          postId: content.contentId,
          type: "not_interested",
        }),
      }),
      "已恢复这类内容的推荐。",
    );
  }

  muteSource(content: ContentViewModel) {
    const source = content.source.slug ?? content.source.name;
    return command(
      async () => {
        const current = await apiRequest<{
          mutedSources: string[];
          mutedTypes: string[];
        }>("/api/me/preferences");
        if (current.mutedSources.includes(source)) return current;
        const updated = await apiRequest("/api/me/preferences", {
          method: "PATCH",
          body: JSON.stringify({
            mutedSources: [...current.mutedSources, source],
          }),
        });
        broadcastCommunitySync({ type: "preferences.changed" });
        return updated;
      },
      "以后会减少这个圈子的推荐；仍可直接进入圈子，可在设置中恢复。",
    );
  }

  reportContent(content: ContentViewModel, input: ContentReportInput) {
    return command(
      async () => {
        const report = await apiRequest<ContentReportReceipt>("/api/reports", {
          method: "POST",
          body: JSON.stringify({
            targetType: "post",
            targetId: content.contentId,
            reason: input.reason,
            detail: input.detail,
            idempotencyKey: input.idempotencyKey,
          }),
        });
        broadcastCommunitySync({ type: "reports.changed" });
        return report;
      },
      "举报已提交，处理进度可在设置中查看。",
    );
  }

  deleteContent(contentId: string) {
    return command(
      () => apiRequest(`/api/posts/${contentId}`, { method: "DELETE" }),
      "内容已删除。",
    );
  }

  async recordOpen(contentId: string, sessionId?: string | null) {
    await apiRequest("/api/feed/events", {
      method: "POST",
      body: JSON.stringify({ events: [{ postId: contentId, sessionId, type: "open" }] }),
    }).catch(() => undefined);
  }
}
