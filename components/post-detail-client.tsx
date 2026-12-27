"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { useAutoDismissNotice } from "@/hooks/use-auto-dismiss-notice";
import {
  ArrowLeft,
  Flag,
  Heart,
  ImagePlus,
  MoreHorizontal,
  PenLine,
  PlayCircle,
  Sparkles,
  Trash2,
} from "lucide-react";

import { MockDialog } from "@/components/mock-dialog";
import { IdentityMark } from "@/components/identity-mark";
import { DesignationInlineMark } from "@/components/designation-mark";
import type { AccountDesignationType } from "@/lib/community-ops";
import { BadgeNameplate } from "@/components/badge-nameplate";
import { MediaGallery } from "@/components/media-gallery";
import { MockSheet } from "@/components/mock-sheet";
import { PostCommentThread } from "@/components/post-comment-thread";
import { PostDetailActions } from "@/components/post-detail-actions";
import { ReportFlow } from "@/components/report-flow";
import { ShareToChatSheet } from "@/components/share-to-chat-sheet";
import type { MessageContentCardViewModel } from "@/lib/message-center";
import { getProfileHref, ProfileAvatarLink } from "@/components/profile-avatar-link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useMockStore } from "@/hooks/use-mock-store";
import { getAllUsers, getCurrentUserId, type PostDetail } from "@/lib/mock-data";
import { isPostDeleted, isUserBlocked } from "@/lib/mock-store";
import { safeNavigateBack } from "@/lib/navigation";
import { cn } from "@/lib/utils";
import { getPrimaryBadgeView } from "@/lib/badges";
import { identityMarkFromVerificationRecords } from "@/lib/identity-recognition";

const mediaToneClass = {
  teal: "from-[var(--tint-teal)] via-background/70 to-[var(--tint-mint)]",
  blue: "from-[var(--tint-blue)] via-background/70 to-[var(--tint-teal)]",
  gold: "from-[var(--tint-gold)] via-background/70 to-[var(--tint-coral)]",
  coral: "from-[var(--tint-coral)] via-background/70 to-[var(--tint-gold)]",
  mint: "from-[var(--tint-mint)] via-background/70 to-[var(--tint-blue)]",
};

function MediaPlaceholder({ post }: { post: PostDetail }) {
  const Icon = post.mediaType === "video" ? PlayCircle : ImagePlus;

  return (
    <div
      className={cn(
        "theme-panel flex aspect-[16/10] w-full items-center justify-center overflow-hidden rounded-[22px] bg-gradient-to-br p-5 text-center",
        mediaToneClass[post.visualTone],
      )}
    >
      <div className="flex max-w-[260px] flex-col items-center gap-2 text-sm text-muted-foreground">
        <span className="flex size-12 items-center justify-center rounded-full bg-background/70 text-primary shadow-sm">
          <Icon className="size-6" />
        </span>
        <span className="font-semibold text-foreground">
          {post.mediaType === "video" ? "视频占位" : post.mediaType === "image" ? "图片占位" : "内容占位"}
        </span>
        <span>{post.mediaPlaceholder}</span>
      </div>
    </div>
  );
}

export function PostDetailClient({ post }: { post: PostDetail }) {
  const router = useRouter();
  const { state, deletePost, addReportRecord, hugTreehole, blockUser } = useMockStore();
  const edit = state.postEdits[post.id];
  const visiblePost: PostDetail = {
    ...post,
    title: edit?.title ?? post.title,
    excerpt: edit?.excerpt ?? post.excerpt,
    content: edit?.content ?? post.content,
    tags: edit?.tags ?? post.tags,
  };
  const viewerId = getCurrentUserId();
  const isOwnPost = visiblePost.author.id === viewerId || visiblePost.author.id === "me";
  const authorUser = getAllUsers().find((user) => user.id === (visiblePost.author.id === "me" ? viewerId : visiblePost.author.id));
  const authorIdentityMark = identityMarkFromVerificationRecords(
    visiblePost.author.id === "me" ? viewerId : visiblePost.author.id,
    authorUser?.identityVerifications,
    authorUser?.campusAccessStatus,
  );
  const authorPrimaryBadge = getPrimaryBadgeView(
    state,
    visiblePost.author.id === "me" ? viewerId : visiblePost.author.id,
  );
  const [notice, setNotice] = useAutoDismissNotice();
  const [moreOpen, setMoreOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [blockOpen, setBlockOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);

  const fallbackHref = visiblePost.circleSlug
    ? `/circles/${visiblePost.circleSlug}`
    : visiblePost.kind === "treehole" || visiblePost.source === "树洞与吐槽" || visiblePost.source === "校园树洞"
      ? "/circles/treehole"
      : "/";
  const deleted = isPostDeleted(state, visiblePost.id);
  const authorBlocked = isUserBlocked(state, visiblePost.author.id);
  const showExcerpt = Boolean(
    visiblePost.excerpt.trim() &&
      visiblePost.excerpt.trim() !== visiblePost.content.trim() &&
      !visiblePost.content.trim().startsWith(visiblePost.excerpt.trim()),
  );

  if (deleted) {
    return (
      <Card className="accent-card">
        <CardContent className="grid gap-4 p-5 text-center">
          <h1 className="text-[20px] font-black text-foreground">该动态已删除</h1>
          <p className="text-[13px] leading-6 text-foreground/70">
            内容已从当前列表隐藏，返回后可以继续浏览其他动态。
          </p>
          <Button type="button" className="mx-auto rounded-full shadow-glowA font-bold" onClick={() => safeNavigateBack(router, fallbackHref)}>
            返回上一页
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (authorBlocked) {
    return (
      <Card className="accent-card">
        <CardContent className="grid gap-4 p-5 text-center">
          <h1 className="text-[20px] font-black text-foreground">已屏蔽该用户内容</h1>
          <p className="text-[13px] leading-6 text-foreground/70">
            你已拉黑该作者，所以当前视角不展示这条内容。可在设置页黑名单管理中解除。
          </p>
          <Button type="button" className="mx-auto rounded-full shadow-glowA font-bold" onClick={() => router.push("/settings")}>
            去设置解除
          </Button>
        </CardContent>
      </Card>
    );
  }

  const kindBadgeClass =
    visiblePost.kind === "treehole"
      ? "bg-[var(--tint-ink)] text-[#3f5158] border border-[var(--tint-ink-border)]"
      : visiblePost.kind === "market"
        ? "bg-[var(--tint-coral)] text-[#c75847] border border-[var(--tint-coral-border)]"
        : visiblePost.kind === "buddy"
          ? "bg-[var(--tint-blue)] text-[#1f63ad] border border-[var(--tint-blue-border)]"
          : visiblePost.kind === "circle"
            ? "bg-[var(--tint-teal)] text-[var(--tint-teal-text)] border border-[var(--tint-teal-border)]"
            : visiblePost.kind === "game"
              ? "bg-[var(--tint-mint)] text-[#2e8f75] border border-[var(--tint-mint-border)]"
              : visiblePost.kind === "topic"
                ? "bg-[var(--tint-gold)] text-[#b8861f] border border-[var(--tint-gold-border)]"
                : "bg-[var(--tint-teal)] text-[var(--tint-teal-text)] border border-[var(--tint-teal-border)]";

  return (
    <>
      <article className="detail-enter grid gap-3 pb-28 lg:gap-4 lg:pb-0">
        <header className="frosted-nav sticky top-0 z-40 -mx-4 flex h-14 items-center justify-between border-x-0 border-b border-t-0 px-2 backdrop-blur-md sm:-mx-5 sm:px-5 lg:static lg:mx-0 lg:rounded-xl3 lg:border lg:bg-card/80 lg:shadow-cardA">
          <Button type="button" variant="ghost" size="sm" className="size-9 rounded-full border border-white/70 bg-white/70 text-foreground/75 shadow-navA backdrop-blur-md hover:bg-white hover:text-primary active:scale-95" onClick={() => safeNavigateBack(router, fallbackHref)}>
            <ArrowLeft className="size-[18px]" />
          </Button>
          <span className="text-[15px] font-bold text-foreground lg:hidden">帖子详情</span>
          <Button type="button" variant="ghost" size="icon" aria-label="帖子更多操作" className="size-9 rounded-full border border-white/70 bg-white/70 text-foreground/75 shadow-navA backdrop-blur-md hover:bg-white hover:text-primary active:scale-95" onClick={() => setMoreOpen(true)}>
            <MoreHorizontal className="size-[18px]" />
          </Button>
        </header>

        <section className="relative overflow-hidden rounded-xl2 border p-4 sm:p-5">
          <div className="grid gap-5">
            <div className="flex min-w-0 items-start gap-3">
              {visiblePost.kind === "treehole" && !isOwnPost ? (
                <span className="flex size-12 shrink-0 items-center justify-center rounded-[14px] bg-[var(--tint-ink)] text-[15px] font-black text-[#3f5158] border border-[var(--tint-ink-border)]">匿</span>
              ) : (
                <ProfileAvatarLink
                  profileId={visiblePost.author.id}
                  initials={visiblePost.author.initials}
                  name={visiblePost.author.name}
                  className="size-12 rounded-[14px] text-sm shadow-cardA"
                />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 items-center gap-1.5">
                  {visiblePost.kind === "treehole" && !isOwnPost ? (
                    <span className="truncate text-[15px] font-bold text-foreground">匿名同学</span>
                  ) : (
                    <Link href={getProfileHref(visiblePost.author.id)} className="tap-feedback truncate text-[15px] font-bold text-foreground hover:text-primary">
                      {visiblePost.author.name}
                    </Link>
                  )}
                  {visiblePost.kind !== "treehole" ? (
                    <>
                      <DesignationInlineMark
                        types={(visiblePost.author as { designations?: AccountDesignationType[] }).designations}
                      />
                      <IdentityMark
                        status={authorUser?.campusAccessStatus}
                        identity={authorIdentityMark}
                        variant="icon"
                      />
                    </>
                  ) : null}
                  {visiblePost.kind !== "treehole" && authorPrimaryBadge ? (
                    <BadgeNameplate badge={authorPrimaryBadge} />
                  ) : null}
                </div>
                <div className="mt-1.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                  <Badge className={cn("shrink-0 text-[11px] font-bold", kindBadgeClass)}>
                    {visiblePost.kind === "treehole" ? "树洞" : visiblePost.kind === "market" ? "闲置" : visiblePost.kind === "buddy" ? "搭子" : visiblePost.kind === "circle" ? "圈子" : visiblePost.kind === "game" ? "游戏" : visiblePost.kind === "topic" ? "话题" : "校园"}
                  </Badge>
                  <span className="text-[11px] font-medium text-foreground/60">
                    {visiblePost.circleSlug ? (
                      <Link href={`/circles/${visiblePost.circleSlug}`} className="tap-feedback font-bold text-primary hover:underline">
                        {visiblePost.source}
                      </Link>
                    ) : (
                      visiblePost.source
                    )}
                    {" · "}
                    {visiblePost.createdAt}
                    {isOwnPost ? " · 我的动态" : ""}
                  </span>
                </div>
              </div>
            </div>

            <div>
              <h1 className="text-balance break-words text-[22px] font-black leading-[1.35] tracking-[-0.02em] text-foreground sm:text-[24px]">{visiblePost.title}</h1>
              {showExcerpt ? <p className="mt-2.5 text-[14px] leading-6 text-foreground/70">{visiblePost.excerpt}</p> : null}
            </div>

            {visiblePost.mediaAssetIds?.length ? <MediaGallery assetIds={visiblePost.mediaAssetIds} /> : visiblePost.mediaType !== "text" ? <MediaPlaceholder post={visiblePost} /> : null}

            <div className="whitespace-pre-line break-words text-[15px] leading-7 text-foreground/85">
              {visiblePost.content}
            </div>

            {visiblePost.publishing && visiblePost.publishing.contentDisclosure !== "original" ? (
              <div className="flex flex-wrap text-xs text-muted-foreground">
                <span className="inline-flex min-h-8 items-center gap-1 rounded-full bg-secondary px-3 font-semibold">
                  <Sparkles className="size-3.5" />
                  {visiblePost.publishing.contentDisclosure === "repost"
                    ? "转载"
                    : visiblePost.publishing.contentDisclosure === "ai_assisted"
                      ? "AI 辅助"
                      : "AI 生成"}
                  {visiblePost.publishing.contentDisclosure === "repost" && visiblePost.publishing.sourceNote
                    ? ` · ${visiblePost.publishing.sourceNote}`
                    : ""}
                </span>
              </div>
            ) : null}

            <div className="flex flex-wrap gap-2">
              {visiblePost.tags.map((tag) => (
                <Badge key={tag} className="chip-a border border-border/45 bg-card/80">
                  #{tag}
                </Badge>
              ))}
            </div>

            {visiblePost.kind === "treehole" && (
              <div className="flex items-center gap-2">
                {(() => {
                  const isHugged = state.functionInteractions.huggedTreeholeIds.includes(visiblePost.id);
                  const hugCount = (visiblePost.likes ?? 0) + (isHugged ? 1 : 0);
                  return (
                    <button
                      type="button"
                      className={cn(
                        "tap-feedback inline-flex min-h-11 items-center gap-2 rounded-[16px] px-4 text-[13px] font-bold transition shadow-cardA",
                        isHugged
                          ? "bg-[var(--tint-coral)] text-[#c75847] border border-[var(--tint-coral-border)]"
                          : "bg-card/80 border border-border/45 text-foreground/70 hover:text-foreground",
                      )}
                      onClick={() => {
                        if (!isHugged) hugTreehole(visiblePost.id);
                      }}
                    >
                      <Heart className={cn("size-[18px]", isHugged && "fill-current")} />
                      {isHugged ? "已共情" : "共情"} {hugCount}
                    </button>
                  );
                })()}
              </div>
            )}

            {notice ? <p className="rounded-[16px] bg-[var(--tint-teal)] border border-[var(--tint-teal-border)] px-4 py-3 text-[13px] font-bold text-[var(--tint-teal-text)]">{notice}</p> : null}

            <PostDetailActions postId={visiblePost.id} source={visiblePost} onShare={() => setShareOpen(true)} />
            <PostCommentThread postId={visiblePost.id} postTitle={visiblePost.title} seedComments={visiblePost.comments} />
          </div>
        </section>

      </article>

      <MockSheet
        open={moreOpen}
        title="帖子操作"
        description={isOwnPost ? "管理你发布的内容。" : "管理这条内容在当前账号下的显示与反馈。"}
        onClose={() => setMoreOpen(false)}
      >
        <div className="grid gap-2">
          {isOwnPost ? (
            <>
              <Button asChild variant="outline" className="min-h-12 justify-start rounded-[14px]">
                <Link
                  href={`/creator-center/content/${encodeURIComponent(visiblePost.id)}/edit?from=${encodeURIComponent(`/posts/${visiblePost.id}`)}`}
                  onClick={() => setMoreOpen(false)}
                >
                  <PenLine className="size-4" />
                  编辑内容
                </Link>
              </Button>
              <Button
                type="button"
                variant="destructive"
                className="min-h-12 justify-start rounded-[14px]"
                onClick={() => {
                  setMoreOpen(false);
                  setDeleteOpen(true);
                }}
              >
                <Trash2 className="size-4" />
                删除动态
              </Button>
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                className="min-h-12 justify-start rounded-[14px]"
                onClick={() => {
                  setMoreOpen(false);
                  setReportOpen(true);
                }}
              >
                <Flag className="size-4" />
                举报这条内容
              </Button>
              {visiblePost.kind !== "treehole" ? (
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-12 justify-start rounded-[14px] text-destructive"
                    onClick={() => {
                      setMoreOpen(false);
                      setBlockOpen(true);
                    }}
                >
                  屏蔽该用户
                </Button>
              ) : null}
            </>
          )}
        </div>
      </MockSheet>

        <ReportFlow
          open={reportOpen}
          target={{
            type: "post",
            id: visiblePost.id,
            title: visiblePost.title,
            summary: visiblePost.excerpt || visiblePost.content,
          }}
          onClose={() => setReportOpen(false)}
          onSubmit={(input) => {
            const record = addReportRecord({
              targetType:
                visiblePost.kind === "treehole" ? "treehole" : "post",
              targetId: visiblePost.id,
              targetTitle: visiblePost.title,
              reason: input.reason,
              detail: input.detail,
            });
            return { id: record.id, caseId: null };
          }}
        />
        <ShareToChatSheet
          open={shareOpen}
          card={{
            contentId: visiblePost.id,
            contentType: visiblePost.kind === "treehole" ? "treehole" : "post",
            title: visiblePost.title,
            summary: visiblePost.excerpt || visiblePost.content?.slice(0, 60) || "点击查看详情",
            authorName: visiblePost.author.name,
            coverTone: visiblePost.visualTone ?? "teal",
            href: `/posts/${visiblePost.id}`,
          } satisfies MessageContentCardViewModel}
          onClose={() => setShareOpen(false)}
        />
        <MockDialog
          open={blockOpen}
          title="屏蔽该用户"
          description="屏蔽后将不再看到对方的内容和私信，可在设置中解除。"
          variant="confirm"
          onClose={() => setBlockOpen(false)}
          actions={
            <>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setBlockOpen(false)}
              >
                取消
              </Button>
              <Button
                type="button"
                size="sm"
                variant="destructive"
                onClick={() => {
                  blockUser(visiblePost.author.id);
                  setBlockOpen(false);
                  setNotice("已屏蔽该用户，可在设置中解除。");
                }}
              >
                确认屏蔽
              </Button>
            </>
          }
        />
      <MockDialog
        open={deleteOpen}
        title="删除我的动态"
        description="删除后会从本地我的发布中移除。这个操作不会写入真实数据库。"
        onClose={() => setDeleteOpen(false)}
        actions={
          <>
            <Button type="button" size="sm" variant="ghost" onClick={() => setDeleteOpen(false)}>
              取消
            </Button>
          <Button
            type="button"
            size="sm"
            variant="destructive"
            onClick={() => {
              deletePost(visiblePost.id);
              setDeleteOpen(false);
            }}
          >
            确认删除
          </Button>
          </>
        }
      >
      </MockDialog>
    </>
  );
}
