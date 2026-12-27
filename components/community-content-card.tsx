"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Bookmark,
  Copy,
  Heart,
  MapPin,
  MessageCircle,
  MoreHorizontal,
  Share2,
  Sparkles,
} from "lucide-react";

import { IdentityMark } from "@/components/identity-mark";
import { WECHAT_COPY_FALLBACK_HINT, copyCurrentUrl, isWeChatBrowser } from "@/lib/wechat-client";
import { DesignationInlineMark } from "@/components/designation-mark";
import { MediaGallery } from "@/components/media-gallery";
import { MediaImage } from "@/components/media-image";
import { ProfileAvatarLink } from "@/components/profile-avatar-link";
import { ProfileNavigationPending } from "@/components/profile-navigation-pending";
import { RemoteMediaGallery } from "@/components/remote-media-gallery";
import { Badge } from "@/components/ui/badge";
import { BadgeNameplate } from "@/components/badge-nameplate";
import { MembershipMark } from "@/components/membership-mark";
import { CommunityRoleMark } from "@/components/community-role-mark";
import { CircleAvatar } from "@/components/circle-avatar";
import { MarketPricing } from "@/components/market-pricing";
import { Card, CardContent } from "@/components/ui/card";
import type { FeedLayout } from "@/components/feed-card";
import type {
  ContentOriginViewModel,
  ContentViewModel,
} from "@/lib/community/types";
import { rememberFeedReturnPosition } from "@/lib/post-routes";
import { pendingDetailPreviewKey } from "@/lib/community/detail-preview";
import { mediaImageSrc } from "@/lib/media-variants";
import { cn } from "@/lib/utils";
import { useIntentPrefetch } from "@/hooks/use-intent-prefetch";

/** 统一中性灰渐变占位，告别花哨配色 */
const neutralCover = "linear-gradient(145deg, hsl(var(--secondary)) 0%, hsl(var(--secondary)/0.4) 100%)";

function resolveContentOrigin(
  content: ContentViewModel,
): ContentOriginViewModel {
  if (content.origin) return content.origin;
  if (content.author.subjectType === "organization") {
    return {
      kind: "organization",
      label: "认证实体账号发布",
      name: content.author.name,
      href: content.author.profileHref,
      tone: "organization",
    };
  }
  if (content.source.type === "feature") {
    return {
      kind: content.author.anonymous ? "anonymous" : "feature",
      label: content.author.anonymous ? "匿名发布" : "功能信息",
      name: content.source.name,
      href: content.source.slug ? `/circles/${content.source.slug}` : undefined,
      tone: "feature",
    };
  }
  if (content.source.type === "circle") {
    return {
      kind: "circle",
      label: "圈子动态",
      name: content.source.name,
      href: content.source.slug ? `/circles/${content.source.slug}` : undefined,
      tone: "circle",
      closed: content.source.closed,
    };
  }
  return {
    kind: "daily",
    label: "校园日常",
    name: content.author.name,
    href: content.author.profileHref,
    tone: "neutral",
  };
}

/** 树洞用深色信笺呈现 */
function isLetter(content: ContentViewModel) {
  return content.kind === "treehole" || content.featureType === "treehole";
}

/**
 * 功能信息的摘要行按类型换成对应物件：搭子票根、互助便签、失物招领单。
 * 文字内容与原来一致，只换外观。
 */
const WEEKDAY_SHORT = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

function ticketTime(startsAt?: string) {
  if (!startsAt) return null;
  const date = new Date(startsAt);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Shanghai",
    month: "numeric",
    day: "numeric",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  const weekday = WEEKDAY_SHORT[["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"))] ?? "";
  return { clock: `${get("hour")}:${get("minute")}`, day: `${weekday} ${get("month")}.${get("day")}` };
}

/** 搭子票根：左边深绿时间块，撕口虚线，右边地点和名额圆点 */
export function BuddyTicket({ content }: { content: ContentViewModel }) {
  const ticket = content.ticket;
  const time = ticketTime(ticket?.startsAt);
  const target = ticket?.targetPeople && ticket.targetPeople <= 12 ? ticket.targetPeople : undefined;
  const current = Math.min(ticket?.currentPeople ?? 1, target ?? Number.POSITIVE_INFINITY);
  return (
    <div className="obj-ticket mt-2.5 min-h-[76px]" data-summary-object="ticket">
      <span className="obj-ticket-stub w-[88px] flex-col gap-0.5 px-0 tracking-normal">
        {time ? (
          <>
            <span className="num text-[26px] font-bold leading-none">{time.clock}</span>
            <span className="text-[11px] font-medium text-[#BFD9D0]">{time.day}</span>
          </>
        ) : (
          <span className="text-[13px]">时间待定</span>
        )}
      </span>
      <div className="obj-ticket-body flex flex-col justify-center gap-1.5">
        <b className="truncate text-[15px]">{ticket?.place || content.summaryMeta || "地点待定"}</b>
        {target ? (
          <span className="flex items-center gap-[3px]" aria-label={`已有 ${current} 人，共 ${target} 人`}>
            {Array.from({ length: target }, (_, index) => (
              <span
                key={index}
                className={cn(
                  "size-2 rounded-full",
                  index < current ? "bg-primary" : "border-[1.5px] border-muted-foreground/60",
                )}
              />
            ))}
            <span className="num ml-1 text-[14px] text-secondary-foreground">{current}/{target}</span>
          </span>
        ) : ticket?.targetPeople ? (
          <span className="num text-[13px] text-secondary-foreground">{current}/{ticket.targetPeople} 人</span>
        ) : null}
      </div>
    </div>
  );
}

/**
 * 功能信息的摘要行按类型换成对应物件：搭子票根、互助便签、失物招领单。
 * 文字内容与原来一致，只换外观。
 */
function SummaryMetaObject({
  content,
  summaryMeta,
}: {
  content: ContentViewModel;
  summaryMeta?: string;
}) {
  if (content.featureType === "buddy") return <BuddyTicket content={content} />;
  if (!summaryMeta || content.featureType === "market") return null;
  if (content.featureType === "errand") {
    return (
      <p className="obj-sticky mt-2.5 line-clamp-2 px-3 py-2.5 pr-5 text-[13px] font-semibold leading-5" data-summary-object="sticky">
        {summaryMeta}
      </p>
    );
  }
  if (content.featureType === "lost") {
    return (
      <p className="obj-form mt-2.5 line-clamp-2 px-3 py-2.5 text-[13px] font-medium leading-5 text-foreground/80" data-summary-object="form">
        {summaryMeta}
      </p>
    );
  }
  return (
    <p className="mt-2 line-clamp-1 rounded-[10px] bg-secondary px-2.5 py-1.5 text-[12px] font-medium text-secondary-foreground">
      {summaryMeta}
    </p>
  );
}

/** 卡片底部左侧的类型标 */
const KIND_STAMP: Record<string, { label: string; dot: string }> = {
  buddy: { label: "搭子", dot: "#2F7FC1" },
  market: { label: "闲置", dot: "#B07A1E" },
  errand: { label: "互助", dot: "#D9402A" },
  lost: { label: "失物", dot: "#3D8C4F" },
  skills: { label: "技能", dot: "#6B5BD2" },
  treehole: { label: "树洞", dot: "#9EA3B5" },
  circle: { label: "圈子", dot: "#4B5652" },
  post: { label: "日常", dot: "#0F7A66" },
};

function kindStamp(content: ContentViewModel) {
  const key = content.featureType ?? (content.source.type === "circle" ? "circle" : content.kind === "treehole" ? "treehole" : "post");
  return KIND_STAMP[key] ?? KIND_STAMP.post;
}

function compactAspect(content: ContentViewModel) {
  if (content.featureType === "market") return "aspect-square";
  if (content.kind === "treehole" || content.kind === "topic") return "aspect-[4/3]";
  return "aspect-[4/5]";
}

function PublishingMeta({ content }: { content: ContentViewModel }) {
  const publishing = content.publishing;
  if (!publishing) return null;
  const hasAiParticipation =
    publishing.contentDisclosure === "ai_assisted" ||
    publishing.contentDisclosure === "ai_generated";
  const disclosureLabel =
    publishing.contentDisclosure === "repost"
      ? "转载"
      : hasAiParticipation
        ? "AI 参与"
        : null;
  // 搭子的地点已经印在票根上，不再重复
  const locationLabel = content.featureType === "buddy" ? undefined : publishing.locationLabel;
  if (!disclosureLabel && !locationLabel) return null;
  return (
    <CardContent className="pointer-events-none px-3.5 pb-1 pt-2 sm:px-4">
      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
        {disclosureLabel ? (
          <span className="inline-flex min-h-7 items-center gap-1 rounded-full bg-secondary px-2.5 font-semibold">
            <Sparkles className="size-3" />{disclosureLabel}
            {publishing.contentDisclosure === "repost" && publishing.sourceNote
              ? ` · ${publishing.sourceNote}`
              : ""}
          </span>
        ) : null}
        {locationLabel ? (
          <span className="inline-flex min-h-7 items-center gap-1 rounded-full bg-secondary px-2.5 font-semibold">
            <MapPin className="size-3" />{locationLabel}
          </span>
        ) : null}
      </div>
    </CardContent>
  );
}

function AuthorAvatar({ content, compact }: { content: ContentViewModel; compact: boolean }) {
  const className = compact ? "size-6 text-[10px]" : "size-[38px] text-[15px]";
  const avatarShape = "rounded-full";
  if (content.author.anonymous || isLetter(content)) {
    return <span className={cn("relative z-20 flex shrink-0 items-center justify-center rounded-full bg-secondary font-semibold text-secondary-foreground", className)}>匿</span>;
  }
  if (content.author.avatarUrl) {
    return (
      <Link href={content.author.profileHref} prefetch={false} className="pointer-events-auto relative z-20 shrink-0 rounded-full" onClick={(event) => event.stopPropagation()}>
        <Image src={mediaImageSrc(content.author.avatarUrl, "avatar_192") ?? content.author.avatarUrl} width={192} height={192} loading="lazy" decoding="async" alt={`${content.author.name}的头像`} className={cn("object-cover", avatarShape, className)} />
        <ProfileNavigationPending variant="avatar" />
      </Link>
    );
  }
  return (
    <ProfileAvatarLink
      profileId={content.author.id}
      profileHref={content.author.profileHref}
      initials={content.author.initials}
      name={content.author.name}
      className={cn("pointer-events-auto", avatarShape, className)}
      data-card-author={content.contentId}
      prefetch={false}
      onClick={(event) => event.stopPropagation()}
    />
  );
}

/** 作者行 + 来源 + 时间，合并为一行，借鉴推特风格 */
function AuthorRow({
  content,
  compact,
}: {
  content: ContentViewModel;
  compact: boolean;
}) {
  const origin = resolveContentOrigin(content);
  const organization = origin.kind === "organization";
  const anonymous = content.author.anonymous || isLetter(content);
  const authorName = anonymous ? (content.kind === "treehole" || content.featureType === "treehole" ? "匿名同学" : content.author.name) : content.author.name;
  const sourceLabel =
    organization
      ? "账号动态"
      : origin.kind === "circle"
        ? `来自${origin.name}`
        : origin.kind === "feature"
          ? `来自${origin.name}`
          : origin.kind === "anonymous"
            ? "匿名内容"
            : "校园日常";
  return (
    <div
      className={cn(
        "relative z-20 flex min-w-0 pr-11",
        compact ? "items-center gap-2" : "items-start gap-2.5",
      )}
      data-author-context={organization ? "organization" : "user"}
    >
      <AuthorAvatar content={content} compact={compact} />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-1.5">
          {anonymous ? (
            <span className={cn("font-bold", compact ? "line-clamp-2 break-words text-[11px] leading-4" : "truncate text-[15px]")}>{authorName}</span>
          ) : (
            <Link href={content.author.profileHref} prefetch={false} data-card-author={content.contentId} className={cn("pointer-events-auto tap-feedback relative min-w-0 font-bold", compact ? "line-clamp-2 break-words text-[11px] leading-4" : "truncate text-[15px]")} onClick={(event) => event.stopPropagation()}>
              {content.author.name}
              <ProfileNavigationPending />
            </Link>
          )}
          {!anonymous ? (
            <IdentityMark
              status={content.author.identityStatus}
              identity={content.author.identityMark}
              variant="icon"
            />
          ) : null}
          {!compact && !anonymous ? (
            <DesignationInlineMark types={content.author.designations} />
          ) : null}
          {!compact && !anonymous && content.author.primaryBadge ? (
            <BadgeNameplate badge={content.author.primaryBadge} compact />
          ) : null}
          {!compact && !anonymous ? (
            <MembershipMark tier={content.author.membershipTier} compact />
          ) : null}
          {!compact && !anonymous ? (
            <CommunityRoleMark role={content.author.communityRole} />
          ) : null}
        </div>
        {!compact ? <div className="mt-0.5 flex min-w-0 items-center gap-1 text-[13px] text-muted-foreground">
          {origin.closed && origin.href ? (
            <Link
              href={origin.href}
              prefetch={false}
              data-card-source={content.contentId}
              className="pointer-events-auto flex min-w-0 items-center gap-1 font-medium text-amber-700 transition hover:text-amber-800 dark:text-amber-300 dark:hover:text-amber-200"
              onClick={(event) => event.stopPropagation()}
              aria-label={`查看已关闭圈子：${origin.name}`}
            >
              <CircleAvatar
                name={origin.name}
                avatarUrl={origin.avatarUrl}
                className="size-4 rounded-[5px] border-border/35 text-[6px]"
              />
              <span className="truncate">原所属圈子已关闭</span>
            </Link>
          ) : origin.href ? (
            <Link
              href={origin.href}
              prefetch={false}
              data-card-source={content.contentId}
              className="pointer-events-auto flex min-w-0 items-center gap-1 transition hover:text-primary"
              onClick={(event) => event.stopPropagation()}
            >
              {origin.kind === "circle" ? (
                <CircleAvatar
                  name={origin.name}
                  avatarUrl={origin.avatarUrl}
                  className="size-4 rounded-[5px] border-border/35 text-[6px]"
                />
              ) : null}
              <span className="truncate">{sourceLabel}</span>
            </Link>
          ) : (
            <span className="truncate">{sourceLabel}</span>
          )}
          <span className="shrink-0">·</span>
          <span className="shrink-0">{content.createdAt}</span>
        </div> : null}
        {!compact && content.coauthors?.length ? (
          <p className="mt-1 truncate text-[11px] text-muted-foreground">
            与{" "}
            {content.coauthors.map((coauthor, index) => (
              <span key={coauthor.accountId}>
                {index > 0 ? "、" : null}
                <Link
                  href={coauthor.profileHref}
                  prefetch={false}
                  className="pointer-events-auto font-medium text-foreground/75 hover:text-primary"
                  onClick={(event) => event.stopPropagation()}
                >
                  {coauthor.name}
                </Link>
              </span>
            ))}{" "}
            共同创作
          </p>
        ) : null}
      </div>
    </div>
  );
}

function Media({ content, compact, priority = false }: { content: ContentViewModel; compact: boolean; priority?: boolean }) {
  const localId = content.media.localAssetIds[0];
  const remoteUrl = content.media.remote.find((item) => item.publicUrl)?.publicUrl;
  if (!localId && !remoteUrl) return null;

  if (!compact && content.media.localAssetIds.length) {
    return <MediaGallery assetIds={content.media.localAssetIds} className="pointer-events-auto relative z-20" />;
  }
  if (!compact && content.media.remote.length) {
    return <RemoteMediaGallery media={content.media.remote} priority={priority} className="pointer-events-auto relative z-20" />;
  }

  return (
    <div
      data-feed-media
      className={cn("pointer-events-none relative flex w-full items-center justify-center overflow-hidden", compact ? compactAspect(content) : "aspect-[16/9] rounded-[14px]")}
      style={{ background: neutralCover }}
    >
      {localId ? <MediaImage assetId={localId} alt={content.title} className="absolute inset-0 size-full" /> : null}
      {remoteUrl ? <Image src={mediaImageSrc(remoteUrl, "thumb") ?? remoteUrl} fill sizes="(max-width: 520px) 480px, 520px" priority={priority} decoding="async" data-media-variant="thumb" alt={content.title} className="object-cover" /> : null}
    </div>
  );
}

function CommunityInteractionBar({
  content,
  compact,
  onLike,
  onSave,
  onShare,
}: {
  content: ContentViewModel;
  compact: boolean;
  onLike: () => void;
  onSave: () => void;
  onShare?: () => void;
}) {
  const { interactions, viewer } = content;
  const canInteract = viewer.canInteract;
  const [wechat, setWechat] = useState(false);
  const [shareNotice, setShareNotice] = useState("");
  useEffect(() => {
    setWechat(isWeChatBrowser());
  }, []);
  // 只在本次点按时播放点赞动画；滚动进来的已赞卡片不重复弹跳
  const [likePulse, setLikePulse] = useState(0);
  const baseButtonClass = cn(
    "press relative z-20 inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-[12px] text-secondary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/45",
    compact ? "px-1 text-[10px]" : "px-2.5 text-[15px]",
  );
  const stamp = kindStamp(content);

  return (
    <div
      className={cn(
        "relative z-20 flex min-w-0 items-center justify-between gap-1",
        compact ? "mt-0.5 px-2.5 pt-1" : "px-3.5 pb-1 sm:px-4",
      )}
    >
      <span className="kind-stamp -ml-2" style={{ ["--kind-dot" as string]: stamp.dot }}>{stamp.label}</span>
      <div className="flex items-center">
      <Link
        href={canInteract ? content.commentHref : "/me/badges"}
        prefetch={false}
        data-feed-action="comment"
        data-post-id={content.contentId}
        aria-label={canInteract ? `评论：${content.title}` : "完成邮箱验证后参与互动"}
        className={baseButtonClass}
        onClick={(event) => {
          event.stopPropagation();
          rememberFeedReturnPosition(content.contentId);
        }}
      >
        <MessageCircle className="size-[19px]" strokeWidth={1.8} />
        <span className="num tabular-nums">{interactions.commentCount}</span>
      </Link>
      <button
        type="button"
        data-feed-action="like"
        data-post-id={content.contentId}
        aria-label={`${interactions.liked ? "取消点赞" : "点赞"}：${content.title}`}
        aria-pressed={interactions.liked}
        disabled={!canInteract}
        className={cn(baseButtonClass, interactions.liked && "text-kapok")}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (!interactions.liked) setLikePulse((value) => value + 1);
          onLike();
        }}
      >
        <Heart
          key={likePulse}
          className={cn("size-[19px]", interactions.liked && "fill-current", interactions.liked && likePulse > 0 && "like-pop")}
          strokeWidth={1.8}
        />
        <span className="num tabular-nums">{interactions.likeCount}</span>
      </button>
      <button
        type="button"
        data-feed-action="save"
        data-post-id={content.contentId}
        aria-label={`${interactions.saved ? "取消收藏" : "加入收藏"}：${content.title}`}
        aria-pressed={interactions.saved}
        disabled={!canInteract}
        className={cn(baseButtonClass, interactions.saved && "text-primary")}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onSave();
        }}
      >
        <Bookmark className={cn("size-[19px]", interactions.saved && "fill-current")} strokeWidth={1.8} />
        <span className="num tabular-nums">{interactions.saveCount}</span>
      </button>
      {onShare ? (
        <button
          type="button"
          data-feed-action="share"
          data-content-share={content.contentId}
          data-post-id={content.contentId}
          aria-label={wechat ? "复制链接" : `分享到聊天：${content.title}`}
          className={baseButtonClass}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            if (!wechat) {
              onShare();
              return;
            }
            void copyCurrentUrl().then((ok) => setShareNotice(ok ? "链接已复制。" : WECHAT_COPY_FALLBACK_HINT));
          }}
        >
          {wechat ? <Copy className="size-[18px]" strokeWidth={1.8} /> : <Share2 className="size-[18px]" strokeWidth={1.8} />}
        </button>
      ) : null}
      </div>
      {shareNotice ? <p role="status" className="mt-1 text-xs text-muted-foreground">{shareNotice}</p> : null}
    </div>
  );
}

function ContentDetailLink({
  content,
  children,
  className,
  onOpen,
}: {
  content: ContentViewModel;
  children: ReactNode;
  className?: string;
  onOpen?: () => void;
}) {
  const queryClient = useQueryClient();
  const prefetchOnIntent = useIntentPrefetch(content.detailHref);

  return (
    <Link
      href={content.detailHref}
      prefetch={false}
      data-card-detail={content.contentId}
      className={cn(
        "tap-feedback block rounded-[12px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/45",
        className,
      )}
      aria-label={`查看详情：${content.title}`}
      onClick={() => {
        queryClient.setQueryData(pendingDetailPreviewKey, content);
        rememberFeedReturnPosition(content.contentId);
        onOpen?.();
      }}
      onPointerEnter={prefetchOnIntent}
      onFocus={prefetchOnIntent}
      onTouchStart={prefetchOnIntent}
    >
      {children}
    </Link>
  );
}

export function CommunityContentCard({
  content,
  layout,
  onLike: _onLike,
  onSave: _onSave,
  onMore,
  onOpen,
  onShare,
  contextLabel,
  priorityMedia,
}: {
  content: ContentViewModel;
  layout: FeedLayout;
  onLike: () => void;
  onSave: () => void;
  onMore?: () => void;
  onOpen?: () => void;
  onShare?: () => void;
  contextLabel?: string;
  priorityMedia?: boolean;
}) {
  const compact = layout === "compact";
  const origin = resolveContentOrigin(content);
  const hasMedia = Boolean(
    content.media.localAssetIds[0]
      || content.media.remote.some((item) => item.publicUrl),
  );
  // 正文区只在真的有标题/摘要/价格/来源时渲染，避免纯图或无正文帖留一块空白。
  const hasBodyBlock = Boolean(
    (content.hasExplicitTitle && !isLetter(content))
      || content.summary
      || content.marketPricing
      || content.summaryMeta,
  );
  return (
    <Card
      data-community-feed-id={content.contentId}
      data-server-feed-id={content.contentId}
      data-content-origin={origin.kind}
      data-content-object={isLetter(content) ? "letter" : content.featureType ?? "post"}
      className={cn(
        "relative min-w-0 overflow-hidden rounded-[18px] border-0 shadow-none transition-transform duration-200 ease-standard active:scale-[.99]",
        isLetter(content) ? "obj-letter bg-letter text-letter-foreground" : "bg-card text-card-foreground",
      )}
    >
      <div className="absolute right-1.5 top-1.5 z-30 flex items-center">
        {!compact && onMore ? (
          <button
            type="button"
            aria-label="更多操作"
            data-content-more={content.contentId}
            className="tap-feedback flex size-11 items-center justify-center rounded-full text-muted-foreground transition hover:bg-secondary hover:text-foreground"
            onClick={(event) => { event.preventDefault(); event.stopPropagation(); onMore(); }}
          >
            <MoreHorizontal className="size-4" />
          </button>
        ) : null}
      </div>

      {compact ? (
        <>
          {hasMedia ? (
            <ContentDetailLink content={content} className="rounded-none" onOpen={onOpen}>
              <Media content={content} compact priority={priorityMedia} />
            </ContentDetailLink>
          ) : null}
          <CardContent className="grid min-w-0 gap-1.5 p-2.5 pb-2 pt-2.5">
            <ContentDetailLink
              content={content}
              onOpen={onOpen}
            >
              {content.hasExplicitTitle ? (
                <h2 className="line-clamp-2 break-words text-[13px] font-semibold leading-[19px]">
                  {content.title}
                </h2>
              ) : null}
              {content.summary ? (
                <p className="mt-1 line-clamp-2 break-words text-[11px] leading-[17px] text-foreground/78">
                  {content.summary}
                </p>
              ) : null}
              {content.marketPricing ? (
                <MarketPricing pricing={content.marketPricing} compact className="mt-1.5" />
              ) : null}
            </ContentDetailLink>
          </CardContent>
          <CardContent className="pointer-events-none min-w-0 px-2.5 pb-2.5 pt-0.5">
            <AuthorRow content={content} compact />
          </CardContent>
        </>
      ) : (
        <>
          <CardContent className="pointer-events-none grid min-w-0 gap-2.5 p-3.5 pb-0 sm:p-4 sm:pb-0">
            {contextLabel ? (
              <span className="w-fit rounded-full bg-primary/9 px-2 py-0.5 text-[9px] font-semibold text-primary">
                {contextLabel}
              </span>
            ) : null}
            <AuthorRow content={content} compact={false} />
          </CardContent>
          <CardContent className="grid min-w-0 gap-2.5 px-3.5 pb-2 pt-2.5 sm:px-4">
            {hasBodyBlock ? (
            <ContentDetailLink content={content} className="min-w-0" onOpen={onOpen}>
              {content.hasExplicitTitle && !isLetter(content) ? <h2 className="line-clamp-2 break-words text-[17px] font-bold leading-[1.45]">{content.title}</h2> : null}
              {content.summary ? <p className={cn("mt-1 break-words text-foreground/78", content.presentation === "text" ? "line-clamp-6 text-[15px] leading-7" : "line-clamp-3 text-[15px] leading-[1.6] text-secondary-foreground", isLetter(content) && "letter-serif text-[17px] leading-[1.85] text-letter-foreground")}>{content.summary}</p> : null}
              {content.marketPricing ? <MarketPricing pricing={content.marketPricing} tag meta={content.summaryMeta} className="mt-2.5" /> : null}
              <SummaryMetaObject content={content} summaryMeta={content.summaryMeta} />
            </ContentDetailLink>
            ) : null}
          </CardContent>
          <Media content={content} compact={false} priority={priorityMedia} />
        </>
      )}
      {!compact ? <PublishingMeta content={content} /> : null}
      {!compact && content.tags.length ? (
        <CardContent
          className="pointer-events-none min-w-0 p-3.5 pb-2 pt-3 sm:px-4"
        >
          <div className="relative z-20 flex flex-wrap gap-1.5">
            {content.tags.slice(0, 2).map((tag) => (
              <Badge key={tag} variant="secondary" className="text-[11px] font-medium">
                {content.featureType ? tag : `#${tag}`}
              </Badge>
            ))}
          </div>
        </CardContent>
      ) : null}
      {!compact ? (
        <CommunityInteractionBar
          content={content}
          compact={false}
          onLike={_onLike}
          onSave={_onSave}
          onShare={onShare}
        />
      ) : null}
    </Card>
  );
}
