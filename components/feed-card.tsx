"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import {
  Ban,
  Bookmark,
  EyeOff,
  FilePenLine,
  Flag,
  Heart,
  ImagePlus,
  MessageCircle,
  MoreHorizontal,
  PlayCircle,
  Settings2,
  Trash2,
} from "lucide-react";

import { MockDialog } from "@/components/mock-dialog";
import { IdentityMark } from "@/components/identity-mark";
import { MediaGallery } from "@/components/media-gallery";
import { MediaImage } from "@/components/media-image";
import { MockSheet } from "@/components/mock-sheet";
import { getProfileHref, ProfileAvatarLink } from "@/components/profile-avatar-link";
import { ReportFlow } from "@/components/report-flow";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { useMockStore } from "@/hooks/use-mock-store";
import { useIntentPrefetch } from "@/hooks/use-intent-prefetch";
import { getAllUsers, getCurrentUserId, type Circle, type HomeFeedItem } from "@/lib/mock-data";
import { getFeedSourceLabel, getMutedContentType, getViewerCapabilities } from "@/lib/mock-store";
import {
  getPostCommentHref,
  getPostDetailHref,
  rememberFeedReturnPosition,
} from "@/lib/post-routes";
import { cn } from "@/lib/utils";
import { getCampusCapabilities } from "@/lib/campus-capabilities";
import { identityMarkFromVerificationRecords } from "@/lib/identity-recognition";

export type FeedLayout = "comfortable" | "compact";

const toneClass: Record<Circle["accent"], string> = {
  teal: "from-primary/8 via-background/40 to-secondary/30",
  blue: "from-primary/8 via-background/40 to-secondary/30",
  gold: "from-primary/8 via-background/40 to-secondary/30",
  coral: "from-primary/8 via-background/40 to-secondary/30",
  mint: "from-primary/8 via-background/40 to-secondary/30",
};

const coverBackground: Record<Circle["accent"], string> = {
  teal: "radial-gradient(circle at 72% 20%, hsl(var(--primary) / 0.06), transparent 32%), linear-gradient(135deg, hsl(var(--secondary)) 0%, hsl(var(--background)) 60%)",
  blue: "radial-gradient(circle at 72% 20%, hsl(var(--primary) / 0.06), transparent 32%), linear-gradient(135deg, hsl(var(--secondary)) 0%, hsl(var(--background)) 60%)",
  gold: "radial-gradient(circle at 72% 20%, hsl(var(--primary) / 0.06), transparent 32%), linear-gradient(135deg, hsl(var(--secondary)) 0%, hsl(var(--background)) 60%)",
  coral: "radial-gradient(circle at 72% 20%, hsl(var(--primary) / 0.06), transparent 32%), linear-gradient(135deg, hsl(var(--secondary)) 0%, hsl(var(--background)) 60%)",
  mint: "radial-gradient(circle at 72% 20%, hsl(var(--primary) / 0.06), transparent 32%), linear-gradient(135deg, hsl(var(--secondary)) 0%, hsl(var(--background)) 60%)",
};

const kindMeta: Record<HomeFeedItem["kind"], { label: string; mark: string }> = {
  post: { label: "校园", mark: "bg-secondary text-muted-foreground" },
  circle: { label: "圈子", mark: "bg-secondary text-muted-foreground" },
  buddy: { label: "搭子", mark: "bg-primary/10 text-primary" },
  market: { label: "闲置", mark: "bg-primary/10 text-primary" },
  game: { label: "游戏", mark: "bg-secondary text-muted-foreground" },
  treehole: { label: "树洞", mark: "bg-[var(--tint-ink)] text-muted-foreground" },
  topic: { label: "话题", mark: "bg-secondary text-muted-foreground" },
};

type FeedCardProps = {
  item: HomeFeedItem;
  layout?: FeedLayout;
  enablePreferenceActions?: boolean;
};

function getCompactAspect(item: HomeFeedItem) {
  if (item.kind === "market") {
    return "aspect-square";
  }

  if (item.kind === "treehole" || item.kind === "topic") {
    return "aspect-[4/3]";
  }

  return "aspect-[4/5]";
}

function MediaPreview({ item, compact = false }: { item: HomeFeedItem; compact?: boolean }) {
  const Icon = item.mediaType === "video" ? PlayCircle : ImagePlus;
  const mediaIds = item.mediaAssetIds ?? [];

  if (item.mediaType === "text" && mediaIds.length === 0) return null;

  if (mediaIds.length > 0 && !compact) {
    return <MediaGallery assetIds={mediaIds} className="relative z-20" />;
  }

  return (
    <div
      data-feed-media
      className={cn(
        "pointer-events-none relative flex w-full items-center justify-center overflow-hidden text-center",
        compact
          ? `${getCompactAspect(item)} rounded-t-[20px]`
          : "aspect-[16/9] rounded-[18px]",
      )}
      style={{ background: compact ? coverBackground[item.visualTone] : undefined }}
    >
      {mediaIds[0] ? <MediaImage assetId={mediaIds[0]} alt={item.title} className="absolute inset-0 size-full" /> : null}
      {!compact ? (
        <div className={cn("absolute inset-0 bg-gradient-to-br", toneClass[item.visualTone])} />
      ) : null}

      <div className="absolute inset-0 bg-[radial-gradient(circle_at_72%_22%,rgba(255,255,255,.34),transparent_26%),linear-gradient(180deg,rgba(255,255,255,0)_38%,rgba(15,23,42,.13)_100%)]" />
      {mediaIds.length === 0 ? <div className="relative z-10 flex min-w-0 flex-col items-center gap-1.5 px-3 text-xs text-muted-foreground">
        <span
          className={cn(
            "flex items-center justify-center rounded-full bg-white/92 text-primary shadow-[0_8px_20px_rgba(15,23,42,.08)]",
            compact ? "size-9" : "size-9",
          )}
        >
          <Icon className={compact ? "size-4" : "size-4"} />
        </span>
        <span
          className={cn(
            "max-w-full truncate rounded-full bg-white/92 px-2 py-0.5 font-medium text-foreground/76 shadow-sm",
            compact ? "text-[10px]" : "text-xs",
          )}
        >
          {item.mediaPlaceholder}
        </span>
      </div> : null}
      {compact ? (
        <div className="absolute inset-x-2 bottom-2 z-20 flex items-end justify-between gap-2">
          <span className="max-w-[78%] truncate rounded-full bg-white/92 px-2 py-0.5 text-[10px] font-semibold text-primary shadow-sm">
            #{item.tags[0] ?? kindMeta[item.kind].label}
          </span>
          {item.meta ? (
            <span className="shrink-0 rounded-full bg-white/94 px-2 py-0.5 text-[10px] font-semibold text-foreground shadow-sm">
              {item.meta}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function FeedActions({
  item,
  compact = false,
  liked = false,
  saved = false,
  onLike,
  onSave,
  canInteract = true,
}: {
  item: HomeFeedItem;
  compact?: boolean;
  liked?: boolean;
  saved?: boolean;
  onLike: () => void;
  onSave: () => void;
  canInteract?: boolean;
}) {
  const baseButtonClass = cn(
    "tap-feedback relative z-20 inline-flex min-h-11 min-w-11 flex-1 items-center justify-center gap-1 rounded-[12px] text-muted-foreground transition duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/45 active:scale-95",
    compact ? "px-1 text-[10px]" : "px-3 text-xs font-medium",
  );

  return (
    <div
      className={cn(
        "relative z-20 grid min-w-0 grid-cols-3 gap-1 mt-1.5 pt-2 border-t border-border/40",
        compact && "mt-0.5 pt-1",
      )}
    >
      <button
        type="button"
        data-feed-action="like"
        data-post-id={item.detailId}
        aria-label={`${liked ? "取消点赞" : "点赞"}：${item.title}`}
        aria-pressed={liked}
        disabled={!canInteract}
        className={cn(baseButtonClass, liked && "bg-rose-500/10 text-rose-500")}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onLike();
        }}
      >
        <span key={liked ? "on" : "off"} className={cn("inline-flex", liked && "icon-spring")}><Heart className={cn("size-4", liked && "fill-current")} /></span>
        <span className="tabular-nums">{item.stats.likes}</span>
      </button>
      <Link
        href={canInteract ? getPostCommentHref(item) : "/me/badges"}
        data-feed-action="comment"
        data-post-id={item.detailId}
        aria-label={canInteract ? `评论：${item.title}` : "完成邮箱验证后参与互动"}
        className={baseButtonClass}
        onClick={(event) => {
          event.stopPropagation();
          rememberFeedReturnPosition(item.detailId);
        }}
      >
        <MessageCircle className="size-4" />
        <span className="tabular-nums">{item.stats.comments}</span>
      </Link>
      <button
        type="button"
        data-feed-action="save"
        data-post-id={item.detailId}
        aria-label={`${saved ? "取消收藏" : "加入收藏"}：${item.title}`}
        aria-pressed={saved}
        disabled={!canInteract}
        className={cn(baseButtonClass, saved && "bg-primary/10 text-primary")}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onSave();
        }}
      >
        <span key={saved ? "on" : "off"} className={cn("inline-flex", saved && "icon-spring")}><Bookmark className={cn("size-4", saved && "fill-current")} /></span>
        <span className="tabular-nums">{item.stats.saves}</span>
      </button>
    </div>
  );
}

function SourceChip({ item, compact = false }: { item: HomeFeedItem; compact?: boolean }) {
  const label = item.source ? `来自 ${item.source}` : "来自 校园同学圈";

  const chipClass = cn(
    "relative z-20 inline-flex w-fit max-w-full items-center truncate rounded-[10px] bg-primary/10 font-semibold text-primary",
    compact ? "self-start px-2 py-0.5 text-[10px]" : "px-2 py-0.5 text-xs",
  );

  const href = item.sourceSlug ? `/circles/${item.sourceSlug}` : "";

  if (href) {
    return (
      <Link href={href} data-card-source={item.detailId} className={chipClass} onClick={(event) => event.stopPropagation()}>
        {label}
      </Link>
    );
  }

  return <span className={chipClass}>{label}</span>;
}

function AuthorAvatar({ item, className }: { item: HomeFeedItem; className?: string }) {
  if (item.anonymous) {
    return (
      <span
        className={cn(
          "relative z-20 inline-flex shrink-0 items-center justify-center rounded-full bg-secondary text-secondary-foreground",
          className,
        )}
        aria-label="匿名作者"
      >
        匿
      </span>
    );
  }

  return (
    <ProfileAvatarLink
      profileId={item.authorId}
      initials={item.authorInitials}
      name={item.authorName}
      className={className}
      data-card-author={item.detailId}
      onClick={(event) => event.stopPropagation()}
    />
  );
}

function AuthorNameLink({ item, className }: { item: HomeFeedItem; className?: string }) {
  if (item.anonymous) {
    return <span className={className}>匿名同学</span>;
  }

  return (
    <Link
      href={getProfileHref(item.authorId)}
      data-card-author={item.detailId}
      className={cn("relative z-20 tap-feedback", className)}
      onClick={(event) => event.stopPropagation()}
    >
      {item.authorName}
    </Link>
  );
}

function CardDetailLink({
  item,
  children,
  className,
}: {
  item: HomeFeedItem;
  children: ReactNode;
  className?: string;
}) {
  const detailHref = getPostDetailHref(item);
  const prefetchOnIntent = useIntentPrefetch(detailHref);

  return (
    <Link
      href={detailHref}
      prefetch={false}
      data-card-detail={item.detailId}
      className={cn(
        "tap-feedback block rounded-[12px] focus:outline-none focus:ring-2 focus:ring-primary/45",
        className,
      )}
      aria-label={`查看详情：${item.title}`}
      onClick={() => rememberFeedReturnPosition(item.detailId)}
      onPointerEnter={prefetchOnIntent}
      onFocus={prefetchOnIntent}
      onTouchStart={prefetchOnIntent}
    >
      {children}
    </Link>
  );
}

function PreferenceActions({
  item,
  own,
  compact = false,
  onHide,
}: {
  item: HomeFeedItem;
  own: boolean;
  compact?: boolean;
  onHide: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const { addReportRecord, muteFeedSource, muteContentType, blockUser, deletePost } = useMockStore();
  const sourceKey = getFeedSourceLabel(item);
  const contentType = getMutedContentType(item);

  const close = () => setOpen(false);

  return (
    <>
      <div className={cn("absolute z-30", compact ? "right-2.5 top-2.5" : "right-3 top-3")}>
        <button
          type="button"
          aria-label="更多操作"
          className={cn(
            "tap-feedback flex items-center justify-center rounded-full border border-white/70 bg-white/72 text-muted-foreground shadow-[0_8px_18px_rgba(15,23,42,.08)] backdrop-blur-md transition hover:bg-white active:scale-95",
            compact ? "size-7" : "size-8",
          )}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            setOpen(true);
          }}
        >
          <MoreHorizontal className="size-4" />
        </button>
      </div>
      <MockSheet
        open={open}
        title={own ? "管理我的发布" : "调整我的信息流"}
        description={own ? "编辑、查看状态或删除你发布的内容。" : "这些设置只影响你的大厅推荐，之后可以在设置里恢复。"}
        onClose={close}
      >
        {own ? (
          <div className="grid gap-2">
            <Link
              href={`/creator-center/content/${encodeURIComponent(item.detailId)}/edit?from=${encodeURIComponent("/")}`}
              className="tap-feedback flex min-h-12 items-center gap-3 rounded-[16px] bg-card px-4 text-sm font-semibold shadow-sm"
              onClick={(event) => event.stopPropagation()}
            >
              <FilePenLine className="size-4 text-primary" />编辑内容
            </Link>
            <Link
              href={item.featureType ? `/creator-center?type=${item.featureType}` : "/creator-center"}
              className="tap-feedback flex min-h-12 items-center gap-3 rounded-[16px] bg-card px-4 text-sm font-semibold shadow-sm"
              onClick={(event) => event.stopPropagation()}
            >
              <Settings2 className="size-4 text-primary" />查看管理状态
            </Link>
            <button
              type="button"
              className="tap-feedback flex min-h-12 items-center gap-3 rounded-[16px] bg-destructive/10 px-4 text-left text-sm font-semibold text-destructive"
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                close();
                setConfirmDelete(true);
              }}
            >
              <Trash2 className="size-4" />删除内容
            </button>
          </div>
        ) : (
        <div className="grid gap-2">
          <button
            type="button"
            className="tap-feedback flex w-full items-center gap-3 rounded-[18px] bg-card/80 px-4 py-3 text-left text-sm font-semibold text-foreground shadow-sm transition active:scale-[0.99]"
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onHide();
              close();
            }}
          >
            <EyeOff className="size-4 text-primary" />
            <span className="min-w-0 flex-1">
              隐藏这一条
              <span className="mt-0.5 block text-xs font-normal text-muted-foreground">只从你的信息流移除这一条，不影响其他内容。</span>
            </span>
          </button>
          <button
            type="button"
            className="tap-feedback flex w-full items-center gap-3 rounded-[18px] bg-card/80 px-4 py-3 text-left text-sm font-semibold text-foreground shadow-sm transition active:scale-[0.99]"
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              muteContentType(contentType);
              close();
            }}
          >
            <EyeOff className="size-4 text-primary" />
            <span className="min-w-0 flex-1">
              减少此类内容
              <span className="mt-0.5 block text-xs font-normal text-muted-foreground">以后少推荐这类内容，可在设置中恢复。</span>
            </span>
          </button>
          <button
            type="button"
            className="tap-feedback flex w-full items-center gap-3 rounded-[18px] bg-card/80 px-4 py-3 text-left text-sm font-semibold text-foreground shadow-sm transition active:scale-[0.99]"
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              muteFeedSource(sourceKey);
              close();
            }}
          >
            <EyeOff className="size-4 text-primary" />
            <span className="min-w-0 flex-1">
              减少这个圈子的推荐
              <span className="mt-0.5 block text-xs font-normal text-muted-foreground">只是不在大厅推荐，手动进入仍能查看。</span>
            </span>
          </button>
          {!item.anonymous ? (
            <button
              type="button"
              className="tap-feedback flex w-full items-center gap-3 rounded-[18px] bg-destructive/10 px-4 py-3 text-left text-sm font-semibold text-destructive transition active:scale-[0.99]"
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                close();
                setConfirmBlock(true);
              }}
            >
              <Ban className="size-4" />
              <span className="min-w-0 flex-1">
                屏蔽作者
                <span className="mt-0.5 block text-xs font-normal text-destructive/70">隐藏对方内容并停止私信，可在设置解除。</span>
              </span>
            </button>
          ) : null}
          <button
            type="button"
            className="tap-feedback flex w-full items-center gap-3 rounded-[18px] px-4 py-3 text-left text-sm font-semibold text-destructive transition hover:bg-destructive/10 active:scale-[0.99]"
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                close();
                setReportOpen(true);
              }}
          >
            <Flag className="size-4" />
            <span className="min-w-0 flex-1">
              举报
              <span className="mt-0.5 block text-xs font-normal text-destructive/70">选择原因并补充必要信息。</span>
            </span>
          </button>
        </div>
        )}
      </MockSheet>
      <MockDialog
        open={confirmBlock}
        title="屏蔽作者？"
        description="屏蔽后将不再展示对方内容，也不能继续私信；可在设置中解除。"
        onClose={() => setConfirmBlock(false)}
        actions={(
          <>
            <button type="button" className="tap-feedback min-h-10 rounded-[12px] px-4 text-sm font-semibold" onClick={() => setConfirmBlock(false)}>取消</button>
            <button type="button" className="tap-feedback min-h-10 rounded-[12px] bg-destructive px-4 text-sm font-semibold text-destructive-foreground" onClick={() => { blockUser(item.authorId); setConfirmBlock(false); }}>确认屏蔽</button>
          </>
        )}
      />
      <MockDialog
        open={confirmDelete}
        title="删除这条内容？"
        description="删除后会从大厅、个人主页和相关功能圈同步移除。"
        onClose={() => setConfirmDelete(false)}
        actions={(
          <>
            <button type="button" className="tap-feedback min-h-10 rounded-[12px] px-4 text-sm font-semibold" onClick={() => setConfirmDelete(false)}>取消</button>
            <button type="button" className="tap-feedback min-h-10 rounded-[12px] bg-destructive px-4 text-sm font-semibold text-destructive-foreground" onClick={() => { deletePost(item.detailId); setConfirmDelete(false); }}>确认删除</button>
          </>
        )}
      />
      <ReportFlow
        open={reportOpen}
        target={reportOpen ? {
          type: "post",
          id: item.detailId,
          title: item.title,
          summary: item.excerpt,
        } : null}
        onClose={() => setReportOpen(false)}
        onSubmit={(input) => {
          const record = addReportRecord({
            targetType: item.kind === "treehole" ? "treehole" : "post",
            targetId: item.detailId,
            targetTitle: item.title,
            reason: input.reason,
            detail: input.detail,
          });
          return { id: record.id };
        }}
      />
    </>
  );
}

export function FeedCard({ item, layout = "comfortable", enablePreferenceActions = false }: FeedCardProps) {
  const { state, toggleLikePost, toggleSavePost } = useMockStore();
  const meta = kindMeta[item.kind];
  const [hidden, setHidden] = useState(false);
  const liked = state.likedPostIds.includes(item.detailId);
  const saved = state.savedPostIds.includes(item.detailId);
  const capabilities = getViewerCapabilities(state, item, getCurrentUserId());
  const authorUser = getAllUsers().find((user) => user.id === item.authorId);
  const authorIdentityMark = identityMarkFromVerificationRecords(
    item.authorId,
    authorUser?.identityVerifications,
    authorUser?.campusAccessStatus,
  );
  const viewerUser = getAllUsers().find((user) => user.id === getCurrentUserId());
  const canInteract = getCampusCapabilities({ emailVerified: viewerUser?.emailVerified ?? true, campusAccessStatus: viewerUser?.campusAccessStatus ?? "approved" }).canInteract;
  const textFirst = item.presentation === "text" || (item.mediaType === "text" && !item.featureType);

  if (hidden) {
    return null;
  }

  if (layout === "compact") {
    return (
      <Card className={cn("relative min-w-0 overflow-hidden rounded-xl3 bg-card text-card-foreground border border-border/50 shadow-cardA transition duration-200 hover:shadow-cardAHover hover:-translate-y-0.5 active:scale-[0.99]", textFirst && "col-span-2")}>
        {enablePreferenceActions ? <PreferenceActions item={item} own={capabilities.isOwner} compact onHide={() => setHidden(true)} /> : null}
        {!textFirst ? <CardDetailLink item={item} className="rounded-none"><MediaPreview item={item} compact /></CardDetailLink> : null}
        <CardContent className={cn("grid min-w-0 gap-1 p-2.5", textFirst && "gap-2 p-3.5")}>
          <CardDetailLink item={item}>
            {item.hasExplicitTitle !== false ? <h2 className={cn("line-clamp-2 break-words text-[13px] font-semibold leading-[18px]", textFirst && "text-[15px] leading-6")}>
              {item.title}
            </h2> : null}
            <p className={cn("line-clamp-1 text-[11px] leading-4 text-muted-foreground", textFirst && "line-clamp-5 text-[14px] leading-6 text-foreground/82")}>
              {item.excerpt}
            </p>
            {item.summaryMeta ? (
              <p className="line-clamp-1 w-fit max-w-full rounded-full bg-secondary/40 px-1.5 py-0.5 text-[10px] font-medium text-foreground/70">
                {item.summaryMeta}
              </p>
            ) : null}
          </CardDetailLink>
          <SourceChip item={item} compact />
          <div className="mt-0.5 flex min-w-0 items-center gap-1.5">
            <AuthorAvatar item={item} className="size-5 bg-secondary text-[9px] text-secondary-foreground shadow-none" />
            <AuthorNameLink item={item} className="min-w-0 flex-1 truncate text-[10px] text-muted-foreground" />
            {!item.anonymous ? <IdentityMark status={authorUser?.campusAccessStatus} identity={authorIdentityMark} compact /> : null}
            {capabilities.isOwner ? <span className="shrink-0 text-[9px] font-semibold text-primary">我的</span> : null}
          </div>
          <FeedActions
            item={item}
            compact
            liked={liked}
            saved={saved}
            onLike={() => toggleLikePost(item.detailId)}
            onSave={() => toggleSavePost(item.detailId)}
            canInteract={canInteract}
          />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="relative w-full min-w-0 overflow-hidden rounded-xl3 border border-border/45 bg-card shadow-cardA transition duration-200 hover:shadow-cardAHover hover:-translate-y-0.5 active:scale-[0.99]">
      {enablePreferenceActions ? <PreferenceActions item={item} own={capabilities.isOwner} onHide={() => setHidden(true)} /> : null}
      <CardContent className="grid min-w-0 gap-2.5 p-3.5 sm:p-4">
        <div className="flex min-w-0 items-start gap-2.5">
          <AuthorAvatar item={item} className="size-9 text-sm" />
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-1.5">
                <AuthorNameLink item={item} className="truncate text-[13px] font-semibold" />
                {capabilities.isOwner ? (
                  <span className="shrink-0 rounded-[8px] bg-primary/12 px-1.5 py-0.5 text-[9px] font-semibold text-primary">我的发布</span>
                ) : capabilities.isParticipant ? (
                  <span className="shrink-0 rounded-[8px] bg-primary/12 px-1.5 py-0.5 text-[9px] font-semibold text-primary">我已参与</span>
                ) : null}
                {!item.anonymous ? <IdentityMark status={authorUser?.campusAccessStatus} identity={authorIdentityMark} /> : null}
              </div>
              <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
                <SourceChip item={item} />
                <span>{item.createdAt}</span>
              </div>
            </div>
        </div>

        {item.mediaType !== "text" ? <MediaPreview item={item} /> : null}

        <CardDetailLink item={item}>
          <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
            <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", meta.mark)}>
              {meta.label}
            </span>
            {item.meta ? (
              <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium text-foreground/72">
                {item.meta}
              </span>
            ) : null}
          </div>
          {item.hasExplicitTitle !== false ? <h2 className="line-clamp-2 break-words text-[15px] font-semibold leading-[22px] tracking-[-0.005em]">
            {item.title}
          </h2> : null}
          <p className={cn("mt-1 text-[13px] leading-5 text-muted-foreground", textFirst ? "line-clamp-6 text-[15px] leading-7 text-foreground/82" : "line-clamp-3")}>
            {item.excerpt}
          </p>
          {item.summaryMeta ? (
            <p className="mt-1.5 rounded-[12px] bg-secondary/70 px-2.5 py-1.5 text-[11px] font-medium text-foreground/75">
              {item.summaryMeta}
            </p>
          ) : null}
        </CardDetailLink>

        <div className="flex flex-wrap gap-1.5">
          {item.tags.slice(0, 4).map((tag) => (
            <Badge key={tag} variant="outline" className="text-[11px] border-border/60 bg-secondary/40 text-foreground/72">
              {tag}
            </Badge>
          ))}
        </div>

        <FeedActions
          item={item}
          liked={liked}
          saved={saved}
          onLike={() => toggleLikePost(item.detailId)}
          onSave={() => toggleSavePost(item.detailId)}
          canInteract={canInteract}
        />
      </CardContent>
    </Card>
  );
}
