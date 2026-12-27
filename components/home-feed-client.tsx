"use client";

import Link from "next/link";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Ban,
  EyeOff,
  FilePenLine,
  Flag,
  LoaderCircle,
  Megaphone,
  Pin,
  Settings2,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";

import { CommunityContentCard } from "@/components/community-content-card";
import { MockDialog } from "@/components/mock-dialog";
import { MockSheet } from "@/components/mock-sheet";
import {
  ReportFlow,
  type ReportFlowTarget,
} from "@/components/report-flow";
import { ShareToChatSheet } from "@/components/share-to-chat-sheet";
import { usePlatformRuntime } from "@/components/platform-runtime-provider";
import { useDatabaseBackend } from "@/components/server-state-provider";
import { Button } from "@/components/ui/button";
import { useAutoDismissNotice } from "@/hooks/use-auto-dismiss-notice";
import { useActiveAnnouncements } from "@/hooks/use-announcements";
import { announcementTargetsPlacement } from "@/lib/announcements";
import { useCommunityFeed } from "@/hooks/use-community-feed";
import { useFeedScrollRestoration } from "@/hooks/use-feed-scroll-restoration";
import type {
  ContentFeedPage,
  ContentViewModel,
  HomeContentFilter,
  HomeFeedMode,
} from "@/lib/community/types";
import type { MessageContentCardViewModel } from "@/lib/message-center";
import type { FeedLayout } from "@/components/feed-card";
import { apiRequest } from "@/lib/api-client";
import type { SponsoredPlacementViewModel } from "@/lib/advertising";

export type { HomeContentFilter, HomeFeedMode } from "@/lib/community/types";

/** 把内容卡片转换为可分享到聊天的卡片视图模型 */
function toShareableCard(content: ContentViewModel): MessageContentCardViewModel {
  const contentType: MessageContentCardViewModel["contentType"] =
    content.featureType === "market" ? "market"
    : content.featureType === "errand" ? "errand"
    : content.featureType === "buddy" ? "buddy"
    : content.featureType === "skills" ? "skills"
    : content.featureType === "lost" ? "lost"
    : content.kind === "treehole" ? "treehole"
    : content.kind === "topic" ? "topic"
    : "post";
  return {
    contentId: content.contentId,
    contentType,
    title: content.title || content.summary.slice(0, 24) || "校园内容",
    summary: content.summary || content.summaryMeta || "点击查看详情",
    authorName: content.author.name,
    coverTone: content.visualTone,
    href: content.detailHref,
  };
}

function recommendationTypeLabel(content: ContentViewModel) {
  const key = content.featureType ?? content.kind;
  return ({
    daily: "校园日常",
    circle: "圈子内容",
    market: "闲置内容",
    errand: "即时互助",
    skills: "技能服务",
    buddy: "搭子内容",
    lost: "失物招领",
    treehole: "树洞内容",
    post: "校园动态",
    topic: "话题内容",
  } as Record<string, string>)[key] ?? "此类内容";
}

function emptyHref(filter: HomeContentFilter) {
  if (filter === "搭子") return "/post/new?type=buddy&from=%2F";
  if (filter === "闲置") return "/post/new?type=market&from=%2F";
  if (filter === "树洞") return "/post/new?type=treehole&from=%2F";
  return "/post/new?from=%2F";
}

const emptyCopy: Partial<Record<HomeContentFilter, { title: string; description: string; action: string }>> & {
  全部: { title: string; description: string; action: string };
} = {
  全部: {
    title: "暂时没有可推荐内容",
    description: "可以先发一条动态，或者去圈子看看同学们正在聊什么。",
    action: "去发动态",
  },
  搭子: {
    title: "还没有更多搭子",
    description: "饭搭子、自习搭子、运动搭子都可以先发起。",
    action: "去发布一个",
  },
  闲置: {
    title: "还没有更多闲置",
    description: "教材、数码和生活用品都可以放到这里流转。",
    action: "去出一个",
  },
  树洞: {
    title: "今天的树洞还很安静",
    description: "可以匿名说一句，不用把自己暴露出来。",
    action: "匿名说一句",
  },
};

function sponsoredEventKey(
  eventType: "impression" | "click" | "hide" | "report",
  item: SponsoredPlacementViewModel,
) {
  return `${eventType}:${item.placementId}:${crypto.randomUUID()}`;
}

async function recordSponsoredEvent(
  item: SponsoredPlacementViewModel,
  eventType: "impression" | "click" | "hide" | "report",
  visibility?: { visibleRatio: number; visibleMs: number },
) {
  return apiRequest<{ recorded: boolean; counted: boolean; reason: string }>(
    "/api/ads/events",
    {
      method: "POST",
      body: JSON.stringify({
        placementId: item.placementId,
        creativeId: item.creativeId,
        eventType,
        eventKey: sponsoredEventKey(eventType, item),
        ...visibility,
      }),
    },
  );
}

function SponsoredFeedCard({
  item,
  compact,
  onHide,
  onReport,
}: {
  item: SponsoredPlacementViewModel;
  compact: boolean;
  onHide: () => void;
  onReport: () => void;
}) {
  const cardRef = useRef<HTMLElement | null>(null);
  const impressionStarted = useRef(false);

  useEffect(() => {
    const node = cardRef.current;
    if (!node || impressionStarted.current) return;
    let timer: number | null = null;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
          if (timer !== null || impressionStarted.current) return;
          timer = window.setTimeout(() => {
            impressionStarted.current = true;
            void recordSponsoredEvent(item, "impression", {
              visibleRatio: Math.max(0.5, entry.intersectionRatio),
              visibleMs: 1_000,
            });
          }, 1_000);
          return;
        }
        if (timer !== null) {
          window.clearTimeout(timer);
          timer = null;
        }
      },
      { threshold: [0, 0.5, 1] },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [item]);

  return (
    <article
      ref={cardRef}
      data-testid="sponsored-feed-card"
      className="theme-card min-w-0 overflow-hidden rounded-[20px] border border-primary/20 p-4"
    >
      <div className="flex items-center justify-between gap-3">
        <span className="inline-flex min-h-7 items-center rounded-full bg-primary/12 px-2.5 text-[11px] font-extrabold text-primary">
          {item.label}
        </span>
        <span className="text-[11px] text-muted-foreground">付费校园推广</span>
      </div>
      <Link
        href={item.postId ? `/posts/${encodeURIComponent(item.postId)}` : "/"}
        className="tap-feedback mt-3 block rounded-[12px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        onClick={() => void recordSponsoredEvent(item, "click")}
      >
        <strong className={compact ? "line-clamp-2 text-sm leading-5" : "line-clamp-2 text-base leading-6"}>
          {item.title}
        </strong>
        <p className={compact ? "mt-1.5 line-clamp-3 text-xs leading-5 text-muted-foreground" : "mt-2 line-clamp-4 text-sm leading-6 text-muted-foreground"}>
          {item.body}
        </p>
      </Link>
      <p className="mt-3 text-[11px] leading-4 text-muted-foreground">{item.reason}</p>
      <div className="mt-2 flex justify-end gap-1">
        <button
          type="button"
          className="tap-feedback inline-flex min-h-11 items-center gap-1.5 rounded-[12px] px-3 text-xs font-semibold text-muted-foreground hover:bg-secondary"
          onClick={() => {
            void recordSponsoredEvent(item, "hide");
            onHide();
          }}
        >
          <EyeOff className="size-4" />不感兴趣
        </button>
        <button
          type="button"
          className="tap-feedback inline-flex min-h-11 items-center gap-1.5 rounded-[12px] px-3 text-xs font-semibold text-destructive hover:bg-destructive/8"
          onClick={onReport}
        >
          <Flag className="size-4" />举报
        </button>
      </div>
    </article>
  );
}

function FeedGrid({
  items,
  layout,
  sponsored,
  onLike,
  onSave,
  onMore,
  onOpen,
  onShare,
  onHideSponsored,
  onReportSponsored,
}: {
  items: ContentViewModel[];
  layout: FeedLayout;
  sponsored: SponsoredPlacementViewModel | null;
  onLike: (id: string) => void;
  onSave: (id: string) => void;
  onMore: (content: ContentViewModel) => void;
  onOpen: (id: string) => void;
  onShare: (content: ContentViewModel) => void;
  onHideSponsored: () => void;
  onReportSponsored: (item: SponsoredPlacementViewModel) => void;
}) {
  if (layout === "compact") {
    return (
      <section className="w-full min-w-0 columns-2 gap-2.5 pb-2 sm:gap-3" data-testid="feed-masonry">
        {items.map((content, index) => (
          <Fragment key={content.contentId}>
            <div
              className="mb-3 min-w-0 break-inside-avoid"
              data-feed-item-id={content.contentId}
            >
              <CommunityContentCard
                content={content}
                layout="compact"
                priorityMedia={index === 0}
                onLike={() => onLike(content.contentId)}
                onSave={() => onSave(content.contentId)}
                onMore={() => onMore(content)}
                onOpen={() => onOpen(content.contentId)}
                onShare={() => onShare(content)}
              />
            </div>
            {index === 11 && sponsored ? (
              <div className="mb-3 min-w-0 break-inside-avoid">
                <SponsoredFeedCard item={sponsored} compact onHide={onHideSponsored} onReport={() => onReportSponsored(sponsored)} />
              </div>
            ) : null}
          </Fragment>
        ))}
      </section>
    );
  }

  return (
    <section className="grid w-full min-w-0 grid-cols-1 gap-3.5 pb-2 sm:gap-4">
      {items.map((content, index) => (
        <Fragment key={content.contentId}>
          <div data-feed-item-id={content.contentId}>
            <CommunityContentCard
              content={content}
              layout="comfortable"
              priorityMedia={index === 0}
              onLike={() => onLike(content.contentId)}
              onSave={() => onSave(content.contentId)}
              onMore={() => onMore(content)}
              onOpen={() => onOpen(content.contentId)}
              onShare={() => onShare(content)}
            />
          </div>
          {index === 11 && sponsored ? (
            <SponsoredFeedCard item={sponsored} compact={false} onHide={onHideSponsored} onReport={() => onReportSponsored(sponsored)} />
          ) : null}
        </Fragment>
      ))}
    </section>
  );
}

function FeedLoadingSkeleton({ layout }: { layout: FeedLayout }) {
  const cards = layout === "compact" ? [150, 108, 124, 164] : [112, 136, 104];
  return (
    <section
      aria-label="正在加载内容"
      className={layout === "compact" ? "columns-2 gap-2.5" : "grid gap-3.5"}
    >
      {cards.map((height, index) => (
        <div
          key={`${height}-${index}`}
          className="mb-3 break-inside-avoid overflow-hidden rounded-[18px] border border-border/45 bg-card"
        >
          <div
            className="animate-pulse bg-secondary/70"
            style={{ height: layout === "compact" ? height : 96 }}
          />
          <div className="grid gap-2.5 p-3">
            <div className="h-3 w-3/4 animate-pulse rounded-full bg-secondary" />
            <div className="h-3 w-full animate-pulse rounded-full bg-secondary/75" />
            {layout !== "compact" ? (
              <div className="h-3 w-2/3 animate-pulse rounded-full bg-secondary/60" />
            ) : null}
            <div className="flex items-center justify-between pt-1">
              <div className="h-6 w-20 animate-pulse rounded-full bg-secondary/70" />
              <div className="h-4 w-14 animate-pulse rounded-full bg-secondary/60" />
            </div>
          </div>
        </div>
      ))}
    </section>
  );
}

export function HomeFeedClient({
  initialPage,
  featured,
  mode = "最新",
  filter = "全部",
}: {
  initialPage?: ContentFeedPage;
  featured?: ContentViewModel;
  mode?: HomeFeedMode;
  filter?: HomeContentFilter;
}) {
  const feed = useCommunityFeed({ mode, filter, limit: 16 }, initialPage);
  const databaseBackend = useDatabaseBackend();
  const platformRuntime = usePlatformRuntime();
  const activeAnnouncements = useActiveAnnouncements();
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(() => new Set());
  const [hiddenSponsoredIds, setHiddenSponsoredIds] = useState<Set<string>>(() => new Set());
  const [menuContent, setMenuContent] = useState<ContentViewModel | null>(null);
  const [shareContent, setShareContent] = useState<ContentViewModel | null>(null);
  const [danger, setDanger] = useState<"delete" | "block" | null>(null);
  const [reportTarget, setReportTarget] = useState<{
    content?: ContentViewModel;
    sponsored?: SponsoredPlacementViewModel;
    target: ReportFlowTarget;
  } | null>(null);
  const [undoAction, setUndoAction] = useState<{
    message: string;
    label: string;
    run: () => Promise<void>;
  } | null>(null);
  const [notice, setNotice] = useAutoDismissNotice();
  const [announcementDismissed, setAnnouncementDismissed] = useState(false);
  const formalAnnouncement = activeAnnouncements.items.find(
    (item) =>
      item.kind === "normal" &&
      announcementTargetsPlacement(item, "home_inline") &&
      (item.receipt?.version !== item.version || !item.receipt.dismissedAt),
  );
  const announcement =
    formalAnnouncement?.body ?? platformRuntime.state.announcement;
  const showAnnouncement = formalAnnouncement
    ? true
    : Boolean(announcement) && !announcementDismissed;

  useEffect(() => {
    setAnnouncementDismissed(false);
  }, [announcement]);

  const items = useMemo(
    () => feed.items.filter((item) => !hiddenIds.has(item.contentId)),
    [feed.items, hiddenIds],
  );
  const visibleFeatured = featured && !hiddenIds.has(featured.contentId) ? featured : undefined;
  // The pinned editorial post lives in its own slot and is not duplicated in
  // the natural "latest" list; relative order of every other post is untouched.
  const gridItems = useMemo(
    () =>
      visibleFeatured
        ? items.filter((item) => item.contentId !== visibleFeatured.contentId)
        : items,
    [items, visibleFeatured],
  );
  useFeedScrollRestoration(
    items.map((item) => item.contentId).join("|"),
  );
  const sponsoredQuery = useQuery({
    queryKey: ["ads", "placements", "feed", items.length],
    queryFn: () => apiRequest<{ items: SponsoredPlacementViewModel[] }>("/api/ads/placements?placement=feed"),
    enabled: databaseBackend && items.length >= 12,
    retry: false,
  });
  const sponsored = sponsoredQuery.data?.items.find(
    (item) => !hiddenSponsoredIds.has(item.placementId),
  ) ?? null;
  const empty = emptyCopy[filter] ?? emptyCopy.全部;

  useEffect(() => {
    if (!undoAction) return;
    const timer = window.setTimeout(() => setUndoAction(null), 5000);
    return () => window.clearTimeout(timer);
  }, [undoAction]);

  async function handleResult(pending: ReturnType<typeof feed.hideContent>) {
    const result = await pending;
    setNotice(result.ok ? result.message ?? "操作已完成。" : result.error);
    if (result.ok) setMenuContent(null);
  }

  async function hideWithUndo(content: ContentViewModel) {
    const contentId = content.contentId;
    setHiddenIds((current) => new Set(current).add(contentId));
    const result = await feed.hideContent(contentId);
    if (!result.ok) {
      setHiddenIds((current) => {
        const next = new Set(current);
        next.delete(contentId);
        return next;
      });
      setNotice(result.error);
      return;
    }
    setMenuContent(null);
    setNotice(result.message ?? "已从你的信息流隐藏这一条。");
    setUndoAction({
      message: "内容已隐藏",
      label: "撤销",
      run: async () => {
        const undo = await feed.undoHideContent(contentId);
        if (undo.ok) {
          setHiddenIds((current) => {
            const next = new Set(current);
            next.delete(contentId);
            return next;
          });
        }
        setNotice(undo.ok ? undo.message ?? "已恢复这条内容。" : undo.error);
      },
    });
  }

  async function reduceWithUndo(content: ContentViewModel) {
    const result = await feed.reduceSimilar(content);
    if (!result.ok) {
      setNotice(result.error);
      return;
    }
    setMenuContent(null);
    setNotice(result.message ?? "大厅会减少推荐类似内容。");
    setUndoAction({
      message: "已减少此类推荐",
      label: "撤销",
      run: async () => {
        const undo = await feed.undoReduceSimilar(content);
        setNotice(
          undo.ok ? undo.message ?? "已恢复此类内容的推荐。" : undo.error,
        );
      },
    });
  }

  if (feed.loading) {
    return <FeedLoadingSkeleton layout={feed.layout} />;
  }

  if (feed.error && !items.length) {
    return (
      <section className="theme-card rounded-[20px] p-5 text-center">
        <p className="font-semibold">{feed.error}</p>
        <Button type="button" variant="outline" className="mt-3 rounded-[12px]" onClick={() => void feed.retry()}>重新加载</Button>
      </section>
    );
  }

  return items.length || visibleFeatured ? (
    <>
      {showAnnouncement ? (
        <div className="flex items-start gap-2.5 rounded-[14px] border border-primary/20 bg-primary/8 px-3.5 py-3">
          <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-[9px] bg-primary/15 text-primary">
            <Megaphone className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="whitespace-pre-line text-[12.5px] leading-5 text-foreground/90">
              {formalAnnouncement ? (
                <><strong className="font-bold">{formalAnnouncement.title}</strong><span className="ml-1.5">{announcement}</span></>
              ) : announcement}
            </p>
            {formalAnnouncement?.cta ? (
              <Link href={formalAnnouncement.cta.path} className="mt-1 inline-flex min-h-9 items-center text-[12.5px] font-semibold text-primary hover:underline">
                {formalAnnouncement.cta.label}
              </Link>
            ) : null}
          </div>
          {!formalAnnouncement || formalAnnouncement.dismissible ? (
            <button
              type="button"
              aria-label="关闭公告"
              className="tap-feedback -mr-1 mt-0.5 grid size-7 shrink-0 place-items-center rounded-[9px] text-muted-foreground hover:bg-secondary/60"
              onClick={() => {
                if (formalAnnouncement) {
                  activeAnnouncements.receipt.mutate({
                    id: formalAnnouncement.id,
                    action: "dismiss",
                  });
                } else {
                  setAnnouncementDismissed(true);
                }
              }}
            >
              <X className="size-3.5" />
            </button>
          ) : null}
        </div>
      ) : null}
      <div className="grid gap-3">
        {feed.hasNewItems ? (
          <button
            type="button"
            className="tap-feedback sticky top-[4.25rem] z-10 mx-auto inline-flex min-h-11 items-center rounded-full border border-primary/25 bg-background/96 px-4 text-xs font-bold text-primary shadow-md backdrop-blur"
            onClick={feed.showNewItems}
          >
            有新内容，点击刷新
          </button>
        ) : null}
        {notice || feed.error || undoAction ? (
          <div className="flex min-h-8 items-center justify-end gap-2 text-xs">
            <p role="status" className="line-clamp-1 min-w-0 text-primary">
              {notice || feed.error || undoAction?.message}
            </p>
            {undoAction ? (
              <button
                type="button"
                className="tap-feedback shrink-0 rounded-[9px] px-2 py-1 font-semibold text-primary underline underline-offset-2"
                onClick={() => {
                  const action = undoAction;
                  setUndoAction(null);
                  void action.run();
                }}
              >
                {undoAction.label}
              </button>
            ) : null}
          </div>
        ) : null}
        {visibleFeatured ? (
          <section data-testid="home-featured-slot" aria-label="平台精选" className="detail-enter grid gap-2">
            <div className="flex items-center gap-2 px-1 text-xs font-semibold text-primary">
              <Sparkles className="size-4" aria-hidden="true" />
              <span>平台精选</span>
              <span className="font-normal text-muted-foreground">运营推荐的校园内容</span>
            </div>
            <div data-feed-item-id={visibleFeatured.contentId}>
              <CommunityContentCard
                content={visibleFeatured}
                layout="comfortable"
                priorityMedia
                onLike={() => feed.toggleInteraction(visibleFeatured.contentId, "like")}
                onSave={() => feed.toggleInteraction(visibleFeatured.contentId, "save")}
                onMore={() => setMenuContent(visibleFeatured)}
                onOpen={() => void feed.recordOpen(visibleFeatured.contentId)}
                onShare={() => setShareContent(visibleFeatured)}
              />
            </div>
          </section>
        ) : null}
        <FeedGrid
          items={gridItems}
          layout={feed.layout}
          sponsored={sponsored}
          onLike={(id) => feed.toggleInteraction(id, "like")}
          onSave={(id) => feed.toggleInteraction(id, "save")}
          onMore={setMenuContent}
          onOpen={(id) => void feed.recordOpen(id)}
          onShare={setShareContent}
          onHideSponsored={() => {
            if (!sponsored) return;
            setHiddenSponsoredIds((current) => new Set(current).add(sponsored.placementId));
            setNotice("已隐藏这条推广。");
          }}
          onReportSponsored={(item) => {
            if (!item.postId) return;
            setReportTarget({
              sponsored: item,
              target: {
                type: "post",
                id: item.postId,
                title: item.title,
                summary: item.body,
              },
            });
          }}
        />
        {feed.hasNextPage ? (
          <Button type="button" variant="outline" className="min-h-11 rounded-[13px]" disabled={feed.loadingMore} onClick={() => void feed.loadMore()}>
            {feed.loadingMore ? <LoaderCircle className="size-4 animate-spin" /> : null}
            加载更多内容
          </Button>
        ) : null}
      </div>

      <MockSheet
        open={Boolean(menuContent)}
        title={menuContent?.viewer.owner ? "管理我的发布" : "调整我的信息流"}
        description={menuContent?.viewer.owner ? "编辑、查看状态或删除你发布的内容。" : "这里只调整你的信息流，不会影响圈子里的原内容。"}
        onClose={() => setMenuContent(null)}
      >
        {menuContent ? menuContent.viewer.owner ? (
          <div className="grid gap-2">
            <Link href={`/creator-center/content/${encodeURIComponent(menuContent.contentId)}/edit?from=${encodeURIComponent("/")}`} className="tap-feedback flex min-h-12 items-center gap-3 rounded-[15px] bg-card px-4 text-sm font-semibold shadow-sm" onClick={() => setMenuContent(null)}><FilePenLine className="size-4 text-primary" />编辑内容</Link>
            <Link href={menuContent.featureType ? `/creator-center?type=${menuContent.featureType}` : "/creator-center"} className="tap-feedback flex min-h-12 items-center gap-3 rounded-[15px] bg-card px-4 text-sm font-semibold shadow-sm" onClick={() => setMenuContent(null)}><Settings2 className="size-4 text-primary" />查看管理状态</Link>
            <Button type="button" variant="destructive" className="min-h-12 justify-start rounded-[15px]" onClick={() => setDanger("delete")}><Trash2 className="size-4" />删除内容</Button>
          </div>
        ) : (
          <div className="grid gap-2">
            <Button type="button" variant="outline" className="min-h-14 justify-start gap-3 rounded-[15px] text-left" onClick={() => void hideWithUndo(menuContent)}>
              <EyeOff className="size-4 shrink-0 text-primary" />
              <span><strong className="block text-sm">隐藏这一条</strong><span className="mt-0.5 block text-xs font-normal text-muted-foreground">只从你的信息流移除这一条，可立即撤销。</span></span>
            </Button>
            <Button type="button" variant="outline" className="min-h-14 justify-start gap-3 rounded-[15px] text-left" onClick={() => void reduceWithUndo(menuContent)}>
              <EyeOff className="size-4 shrink-0 text-primary" />
              <span><strong className="block text-sm">减少此类内容</strong><span className="mt-0.5 block text-xs font-normal text-muted-foreground">以后少推荐“{recommendationTypeLabel(menuContent)}”，可立即撤销。</span></span>
            </Button>
            {menuContent.source.slug ? (
              <Button type="button" variant="outline" className="min-h-14 justify-start gap-3 rounded-[15px] text-left" onClick={() => void handleResult(feed.muteSource(menuContent))}>
                <EyeOff className="size-4 shrink-0 text-primary" />
                <span><strong className="block text-sm">减少这个圈子的推荐</strong><span className="mt-0.5 block text-xs font-normal text-muted-foreground">仍可进入“{menuContent.source.name}”查看，可在设置中恢复。</span></span>
              </Button>
            ) : null}
            {!menuContent.author.anonymous ? (
              <Button type="button" variant="outline" className="min-h-14 justify-start gap-3 rounded-[15px] text-left text-destructive" onClick={() => setDanger("block")}>
                <Ban className="size-4 shrink-0" />
                <span><strong className="block text-sm">屏蔽作者</strong><span className="mt-0.5 block text-xs font-normal text-destructive/70">隐藏对方内容并停止私信，可在设置中解除。</span></span>
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              className="min-h-12 justify-start rounded-[15px] text-destructive"
              onClick={() => {
                setReportTarget({
                  content: menuContent,
                  target: {
                    type: "post",
                    id: menuContent.contentId,
                    title: menuContent.title,
                    summary: menuContent.summary,
                  },
                });
                setMenuContent(null);
              }}
            >
              <Flag className="size-4" />
              举报
            </Button>
          </div>
        ) : null}
      </MockSheet>

      <MockDialog
        open={Boolean(danger)}
        title={danger === "delete" ? "删除这条内容？" : "屏蔽作者？"}
        description={danger === "delete" ? "删除后会从大厅、个人主页和相关圈子同步移除。" : "屏蔽后将不再看到对方的内容和私信，可在设置中解除。"}
        onClose={() => setDanger(null)}
        actions={(
          <>
            <Button type="button" size="sm" variant="ghost" onClick={() => setDanger(null)}>取消</Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={async () => {
                if (!menuContent) { setDanger(null); return; }
                const result = danger === "delete"
                  ? await feed.deleteContent(menuContent.contentId)
                  : await feed.blockUser(menuContent.author.id);
                setNotice(result.ok ? result.message ?? "操作已完成。" : result.error);
                setDanger(null);
                setMenuContent(null);
              }}
            >确认</Button>
          </>
        )}
      />
      <ReportFlow
        open={Boolean(reportTarget)}
        target={reportTarget?.target ?? null}
        onClose={() => setReportTarget(null)}
        onSubmit={async (input) => {
          if (!reportTarget) throw new Error("举报对象不存在。");
          if (reportTarget.content) {
            const result = await feed.reportContent(reportTarget.content, input);
            if (!result.ok) throw new Error(result.error);
            return result.data;
          }
          const receipt = await apiRequest<{ id: string; caseId?: string | null }>("/api/reports", {
            method: "POST",
            body: JSON.stringify({
              targetType: reportTarget.target.type,
              targetId: reportTarget.target.id,
              reason: input.reason,
              detail: input.detail,
              idempotencyKey: input.idempotencyKey,
            }),
          });
          if (reportTarget.sponsored) {
            void recordSponsoredEvent(reportTarget.sponsored, "report");
            setHiddenSponsoredIds((current) => new Set(current).add(reportTarget.sponsored!.placementId));
          }
          return receipt;
        }}
      />
      <ShareToChatSheet
        open={Boolean(shareContent)}
        card={shareContent ? toShareableCard(shareContent) : null}
        onClose={() => setShareContent(null)}
      />
    </>
  ) : (
    <section className="theme-card rounded-[20px] p-5 text-center">
      {notice || feed.error || undoAction ? (
        <div className="mb-4 flex min-h-8 items-center justify-center gap-2 text-xs">
          <p role="status" className="line-clamp-1 min-w-0 text-primary">
            {notice || feed.error || undoAction?.message}
          </p>
          {undoAction ? (
            <button
              type="button"
              className="tap-feedback shrink-0 rounded-[9px] px-2 py-1 font-semibold text-primary underline underline-offset-2"
              onClick={() => {
                const action = undoAction;
                setUndoAction(null);
                void action.run();
              }}
            >
              {undoAction.label}
            </button>
          ) : null}
        </div>
      ) : null}
      <p className="text-base font-semibold">{empty.title}</p>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">{empty.description}</p>
      <Button asChild className="mt-4 rounded-full"><Link href={emptyHref(filter)}>{empty.action}</Link></Button>
    </section>
  );
}
