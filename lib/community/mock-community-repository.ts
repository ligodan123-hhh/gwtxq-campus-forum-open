import { fromMockFeedItem } from "@/lib/community/normalizers";
import { scoreFeedRankingSignals, stableExplorationValue } from "@/lib/community/feed-ranking";
import { getFeedItemTimestamp } from "@/lib/community/feed-time";
import type { CommunityRepository } from "@/lib/community/repository";
import type {
  CommunityCommandResult,
  ContentReportInput,
  ContentFeedPage,
  ContentViewModel,
  FeedQuery,
  HomeContentFilter,
  PostInteractionPatch,
  SearchQuery,
  SearchResultPage,
  SearchResultViewModel,
} from "@/lib/community/types";
import type { HomeFeedItem } from "@/lib/mock-data";
import { campusPlaceMatches, campusPlaceSeedViewModels } from "@/lib/campus-places";
import { getAllFeedItems, getSearchResults, type MockStoreState } from "@/lib/mock-store";
import { findSearchActions } from "@/lib/search-actions";
import { rankSearchCandidate } from "@/lib/search-ranking";

type MockRepositoryBridge = {
  state: MockStoreState;
  toggleLikePost: (id: string) => void;
  toggleSavePost: (id: string) => void;
  toggleFollow: (id: string) => void;
  blockUser: (id: string) => void;
  muteFeedSource: (slug: string) => void;
  muteContentType: (type: string) => void;
  unmuteContentType: (type: string) => void;
  addReportRecord: (input: {
    targetType: "post" | "treehole";
    targetId: string;
    targetTitle: string;
    reason: string;
    detail?: string;
  }) => { id: string };
  deletePost: (id: string) => void;
};

function matchesFilter(item: HomeFeedItem, filter: HomeContentFilter) {
  if (filter === "全部") return true;
  if (filter === "日常") return item.sourceType === "hall" && !item.featureType;
  if (filter === "圈子") return item.sourceType === "circle" || item.kind === "circle";
  if (filter === "搭子") return item.featureType === "buddy" || item.kind === "buddy" || item.sourceSlug === "buddy";
  if (filter === "闲置") return item.featureType === "market" || item.kind === "market" || item.sourceSlug === "market";
  if (filter === "跑腿" || filter === "互助") return item.featureType === "errand" || item.sourceSlug === "errand";
  if (filter === "失物") return item.featureType === "lost" || item.sourceSlug === "lost-found";
  if (filter === "技能") return item.featureType === "skills" || item.sourceSlug === "skills";
  return item.featureType === "treehole" || item.kind === "treehole" || item.sourceSlug === "treehole";
}

const utilityTypes = new Set(["market", "errand", "skills", "buddy", "lost"]);

function recommendationScore(
  state: MockStoreState,
  item: HomeFeedItem,
  preferredKinds: Set<string>,
) {
  const timestamp = getFeedItemTimestamp(item);
  const ageHours = Math.max(0, (Date.now() - timestamp) / 3_600_000);
  const freshness = Math.pow(0.5, ageHours / (item.featureType ? 24 : 42));
  const following = state.followingIds.includes(item.authorId);
  const joinedSource = Boolean(item.sourceSlug && state.joinedCircleSlugs.includes(item.sourceSlug));
  const relatedSaved = preferredKinds.has(item.featureType ?? item.kind);
  const relationshipAndInterest = Math.min(1, (following ? 0.65 : 0) + (joinedSource ? 0.35 : 0) + (relatedSaved ? 0.25 : 0));
  const engagement = item.stats.likes + item.stats.comments * 2 + item.stats.saves;
  const quality = Math.min(1, Math.log1p(engagement) / Math.log(80));
  const exploration = Math.min(1, 0.45 + stableExplorationValue(item.detailId) * 0.55);

  return scoreFeedRankingSignals({
    freshness,
    relationshipAndInterest,
    campusUtility: utilityTypes.has(item.featureType ?? "") ? 1 : item.sourceType === "circle" ? 0.7 : 0.5,
    quality,
    exploration,
    negativeFeedback: item.limitedAuthor ? 0.5 : 0,
  });
}

function ok<T = unknown>(data?: T, message?: string): CommunityCommandResult<T> {
  return { ok: true, data: data as T, message };
}

export class MockCommunityRepository implements CommunityRepository {
  readonly mode = "mock" as const;

  constructor(private readonly bridge: MockRepositoryBridge) {}

  getFeedSnapshot(query: FeedQuery) {
    const source = getAllFeedItems(this.bridge.state);
    const interactionIds = new Set([...this.bridge.state.likedPostIds, ...this.bridge.state.savedPostIds]);
    const preferredKinds = new Set(
      source
        .filter((item) => interactionIds.has(item.detailId))
        .map((item) => item.featureType ?? item.kind),
    );
    const filtered = source
      .filter((item) => query.mode !== "关注" || this.bridge.state.followingIds.includes(item.authorId))
      .filter((item) => matchesFilter(item, query.filter));
    return filtered
      .sort((a, b) => {
        const timeDelta = getFeedItemTimestamp(b) - getFeedItemTimestamp(a);
        if (query.mode !== "推荐") return timeDelta;
        return recommendationScore(this.bridge.state, b, preferredKinds)
          - recommendationScore(this.bridge.state, a, preferredKinds)
          || timeDelta;
      })
      .map((item) => fromMockFeedItem(this.bridge.state, item));
  }

  async fetchFeedPage(query: FeedQuery): Promise<ContentFeedPage> {
    return { items: this.getFeedSnapshot(query) ?? [], nextCursor: null, sessionId: null };
  }

  async toggleInteraction(contentId: string, action: "like" | "save", active?: boolean) {
    const content = getAllFeedItems(this.bridge.state).find(
      (item) => item.detailId === contentId,
    );
    const normalized = content
      ? fromMockFeedItem(this.bridge.state, content)
      : null;
    const current = normalized?.interactions;
    const currentActive = action === "like"
      ? (current?.liked ?? false)
      : (current?.saved ?? false);
    const nextActive = active ?? !currentActive;
    if (nextActive !== currentActive) {
      if (action === "like") this.bridge.toggleLikePost(contentId);
      else this.bridge.toggleSavePost(contentId);
    }
    const patch: PostInteractionPatch = {
      contentId,
      ...(action === "like"
        ? {
            liked: nextActive,
            likeCount: Math.max(
              0,
              (current?.likeCount ?? 0)
                + (nextActive === currentActive ? 0 : nextActive ? 1 : -1),
            ),
          }
        : {
            saved: nextActive,
            saveCount: Math.max(
              0,
              (current?.saveCount ?? 0)
                + (nextActive === currentActive ? 0 : nextActive ? 1 : -1),
            ),
          }),
    };
    return ok(
      patch,
      action === "like" ? "点赞状态已更新。" : "收藏状态已更新。",
    );
  }

  async search(query: SearchQuery): Promise<SearchResultPage> {
    const offset = Math.max(Number(query.cursor) || 0, 0);
    const limit = Math.min(Math.max(query.limit ?? 30, 1), 50);
    const contentResults: SearchResultViewModel[] = getSearchResults(this.bridge.state, query.query)
      .filter((item) => !query.type || query.type === "all" || item.type === query.type)
      .map((item) => ({
        ...item,
        originKind:
          item.type === "user"
            ? ("user" as const)
            : item.type === "circle"
              ? ("circle" as const)
              : item.type === "post"
                ? ("daily" as const)
                : ("feature" as const),
        sourceName: item.badge,
      }));
    const placeResults: SearchResultViewModel[] = (!query.type || query.type === "all" || query.type === "place")
      ? campusPlaceSeedViewModels()
          .filter((place) => place.enabled && campusPlaceMatches(place, query.query))
          .map((place) => ({
            id: place.id,
            type: "place" as const,
            originKind: "place" as const,
            title: place.canonicalName,
            subtitle: [place.campus, place.address, place.aliases.length ? `别名：${place.aliases.join("、")}` : ""]
              .filter(Boolean)
              .join(" · "),
            href: `/search?q=${encodeURIComponent(place.canonicalName)}&type=post`,
            badge: "校园地点",
            sourceName: place.category,
            createdAt: place.verifiedAt ?? undefined,
          }))
      : [];
    const actionResults: SearchResultViewModel[] =
      !query.type || query.type === "all" || query.type === "action"
        ? findSearchActions(query.query).map(({ action, rank }) => {
            const available = !action.requiredCapability || this.bridge.state.profile.verified;
            return {
              id: action.key,
              type: "action" as const,
              originKind: "action" as const,
              title: action.title,
              subtitle: available
                ? action.description
                : "完成广外在校生认证后即可使用；其他社区功能不受影响。",
              href: available ? action.route : "/settings/verification",
              badge: "功能直达",
              sourceName: "功能直达",
              relevance: {
                score: rank.score,
                matchKind: rank.matchKind,
                algorithmVersion: rank.algorithmVersion,
              },
              action: {
                key: action.key,
                icon: action.icon,
                category: action.category,
                available,
                reason: available ? undefined : "需要广外在校生认证",
                ctaLabel: available ? "立即前往" : "去完成认证",
              },
            };
          })
        : [];
    const source: SearchResultViewModel[] = [...contentResults, ...placeResults, ...actionResults]
      .map((item) => {
        if (item.relevance) return item;
        const rank = rankSearchCandidate({
          query: query.query,
          canonical: [item.title],
          aliases: item.type === "place"
            ? campusPlaceSeedViewModels().find((place) => place.id === item.id)?.aliases
            : undefined,
          structured: [item.subtitle, item.badge],
          createdAt: item.createdAt,
        });
        return rank
          ? {
              ...item,
              relevance: {
                score: rank.score,
                matchKind: rank.matchKind,
                algorithmVersion: rank.algorithmVersion,
              },
            }
          : item;
      })
      .sort(
        (left, right) =>
          (right.relevance?.score ?? 0) - (left.relevance?.score ?? 0),
      );
    return {
      items: source.slice(offset, offset + limit),
      nextCursor:
        offset + limit < source.length ? String(offset + limit) : null,
    };
  }

  async followUser(userId: string) {
    const following = !this.bridge.state.followingIds.includes(userId);
    this.bridge.toggleFollow(userId);
    return ok({ following });
  }

  async blockUser(userId: string) {
    this.bridge.blockUser(userId);
    return ok(undefined, "已屏蔽作者；对方内容和私信将不再出现，可在设置中解除。");
  }

  async hideContent() {
    return ok(undefined, "已从你的信息流隐藏这一条，可立即撤销。");
  }

  async undoHideContent() {
    return ok(undefined, "已恢复这一条内容。");
  }

  async reduceSimilar(content: ContentViewModel) {
    this.bridge.muteContentType(content.featureType ?? content.kind);
    return ok(undefined, "以后会减少推荐这类内容，可立即撤销。");
  }

  async undoReduceSimilar(content: ContentViewModel) {
    this.bridge.unmuteContentType(content.featureType ?? content.kind);
    return ok(undefined, "已恢复这类内容的推荐。");
  }

  async muteSource(content: ContentViewModel) {
    this.bridge.muteFeedSource(content.source.slug ?? content.source.name);
    return ok(undefined, "以后会减少这个圈子的推荐；仍可直接进入圈子，可在设置中恢复。");
  }

  async reportContent(content: ContentViewModel, input: ContentReportInput) {
    const created = this.bridge.addReportRecord({
      targetType: content.kind === "treehole" ? "treehole" : "post",
      targetId: content.contentId,
      targetTitle: content.title,
      reason: input.reason,
      detail: input.detail,
    });
    return ok(
      {
        id: created.id,
        caseId: null,
      },
      "举报已记录到反馈中心。",
    );
  }

  async deleteContent(contentId: string) {
    this.bridge.deletePost(contentId);
    return ok(undefined, "内容已删除。");
  }

  async recordOpen() {}
}
