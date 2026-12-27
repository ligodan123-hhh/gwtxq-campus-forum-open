"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Ban,
  ChevronDown,
  ChevronUp,
  CornerDownRight,
  MoreHorizontal,
  Reply,
  Send,
  ShieldCheck,
  X,
} from "lucide-react";

import { CommentThreadItem } from "@/components/comment-thread-item";
import { MockDialog } from "@/components/mock-dialog";
import { MockSheet } from "@/components/mock-sheet";
import {
  ReportFlow,
  type ReportFlowTarget,
} from "@/components/report-flow";
import { IdentityMark } from "@/components/identity-mark";
import { BadgeNameplate } from "@/components/badge-nameplate";
import { MediaGallery } from "@/components/media-gallery";
import { MediaUploader } from "@/components/media-uploader";
import { ProfileAvatarLink } from "@/components/profile-avatar-link";
import { getProfileHref } from "@/components/profile-avatar-link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAutoDismissNotice } from "@/hooks/use-auto-dismiss-notice";
import { useMockStore } from "@/hooks/use-mock-store";
import { getAllUsers, getCurrentUserId, type PostComment } from "@/lib/mock-data";
import type { MediaAsset } from "@/lib/media-types";
import { isUserBlocked, type MockUserComment } from "@/lib/mock-store";
import { cn } from "@/lib/utils";
import { getPrimaryBadgeView } from "@/lib/badges";
import { identityMarkFromVerificationRecords } from "@/lib/identity-recognition";

type ThreadComment = PostComment & Pick<MockUserComment, "parentId" | "replyToUserId" | "replyToName" | "localOnly">;

type ReplyTarget = {
  rootId: string;
  userId: string;
  userName: string;
};

type PostCommentThreadProps = {
  postId: string;
  postTitle: string;
  seedComments?: PostComment[];
  className?: string;
};

function composerId(postId: string) {
  return `post-comment-composer-${postId}`;
}

export function focusPostCommentComposer(postId: string) {
  if (typeof document === "undefined") return;

  const section = document.getElementById("comments");
  const composer = document.getElementById(composerId(postId)) as HTMLTextAreaElement | null;
  section?.scrollIntoView({ behavior: "smooth", block: "start" });
  window.setTimeout(() => composer?.focus(), 280);
}

export function PostCommentThread({ postId, postTitle, seedComments = [], className }: PostCommentThreadProps) {
  const {
    state,
    addComment,
    deleteComment,
    registerMediaAssets,
    addReportRecord,
    blockUser,
  } = useMockStore();
  const [draft, setDraft] = useState("");
  const [mediaAssets, setMediaAssets] = useState<MediaAsset[]>([]);
  const [replyTarget, setReplyTarget] = useState<ReplyTarget | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [commentMenu, setCommentMenu] = useState<ThreadComment | null>(null);
  const [reportTarget, setReportTarget] = useState<{
    comment: ThreadComment;
    target: ReportFlowTarget;
  } | null>(null);
  const [blockTarget, setBlockTarget] = useState<ThreadComment | null>(null);
  const [expandedRootIds, setExpandedRootIds] = useState<Set<string>>(() => new Set());
  const [notice, setNotice] = useAutoDismissNotice();
  const composerRef = useRef<HTMLTextAreaElement | null>(null);

  const comments = useMemo(() => {
    const localComments = state.myComments
      .filter((comment) => comment.postId === postId && comment.localOnly)
      .slice()
      .reverse();
    const seen = new Set<string>();

    return ([...seedComments, ...localComments] as ThreadComment[]).filter((comment) => {
      if (seen.has(comment.id) || isUserBlocked(state, comment.authorId)) return false;
      seen.add(comment.id);
      return true;
    });
  }, [postId, seedComments, state]);

  const { roots, repliesByRoot } = useMemo(() => {
    const byId = new Map(comments.map((comment) => [comment.id, comment]));
    const roots: ThreadComment[] = [];
    const repliesByRoot = new Map<string, ThreadComment[]>();

    for (const comment of comments) {
      if (!comment.parentId || !byId.has(comment.parentId)) {
        roots.push(comment);
        continue;
      }

      const parent = byId.get(comment.parentId);
      const rootId = parent?.parentId && byId.has(parent.parentId) ? parent.parentId : comment.parentId;
      repliesByRoot.set(rootId, [...(repliesByRoot.get(rootId) ?? []), comment]);
    }

    return { roots, repliesByRoot };
  }, [comments]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("focus") === "comments" || window.location.hash === "#comments") {
      window.setTimeout(() => focusPostCommentComposer(postId), 180);
    }
  }, [postId]);

  function startReply(comment: ThreadComment, rootId: string) {
    setExpandedRootIds((current) => new Set(current).add(rootId));
    setReplyTarget({ rootId, userId: comment.authorId, userName: comment.authorName });
    window.setTimeout(() => composerRef.current?.focus(), 0);
  }

  function sendComment() {
    const text = draft.trim();
    if (!text && mediaAssets.length === 0) {
      setNotice("请先写下评论，或者添加一张图片。");
      composerRef.current?.focus();
      return;
    }

    const targetRootId = replyTarget?.rootId;
    registerMediaAssets(mediaAssets);
    addComment({
      postId,
      postTitle,
      authorId: state.profile.id,
      authorName: state.profile.name,
      authorInitials: state.profile.initials,
      text,
      parentId: replyTarget?.rootId,
      replyToUserId: replyTarget?.userId,
      replyToName: replyTarget?.userName,
      mediaAssetIds: mediaAssets.map((asset) => asset.id),
    });
    setDraft("");
    setMediaAssets([]);
    if (targetRootId) {
      setExpandedRootIds((current) => new Set(current).add(targetRootId));
    }
    setReplyTarget(null);
    setNotice(replyTarget ? "回复已发布。" : "评论已发布。");
  }

  function renderComment(comment: ThreadComment, rootId: string, nested = false) {
    const deleted = state.deletedCommentIds.includes(comment.id);
    const canDelete = comment.authorId === state.profile.id || comment.authorId === "me";
    const authorId = comment.authorId === "me" ? getCurrentUserId() : comment.authorId;
    const authorUser = getAllUsers().find((user) => user.id === authorId);
    const authorStatus = authorUser?.campusAccessStatus;
    const authorIdentityMark = identityMarkFromVerificationRecords(
      authorId,
      authorUser?.identityVerifications,
      authorStatus,
    );
    const primaryBadge = getPrimaryBadgeView(
      state,
      comment.authorId === "me" ? state.profile.id : comment.authorId,
    );

    return (
      <div key={comment.id} className={cn(nested && "ml-8 border-l-2 border-primary/18 pl-2")}>
        <CommentThreadItem
          comment={{
            id: comment.id,
            parentId: nested ? rootId : null,
            nested,
            deleted,
            authorId: comment.authorId,
            authorName: comment.authorName,
            profileHref: getProfileHref(comment.authorId),
            createdAt: comment.createdAt,
            replyToName: comment.replyToName ?? null,
            body: deleted ? "该评论已删除" : comment.text,
          }}
          avatar={
            <ProfileAvatarLink
              profileId={comment.authorId}
              initials={comment.authorInitials}
              name={comment.authorName}
              className="size-9 bg-secondary text-xs text-secondary-foreground shadow-none"
            />
          }
          identityMark={<IdentityMark status={authorStatus} identity={authorIdentityMark} compact />}
          badge={primaryBadge ? <BadgeNameplate badge={primaryBadge} compact /> : null}
          media={comment.mediaAssetIds?.length ? <MediaGallery assetIds={comment.mediaAssetIds} className="mt-2 max-w-[260px]" /> : null}
          actions={
            deleted ? null : (
              <>
                <button
                  type="button"
                  data-comment-action="reply"
                  className="tap-feedback inline-flex min-h-10 items-center gap-1 rounded-[10px] px-2 text-xs font-medium text-muted-foreground transition hover:bg-background/65 hover:text-foreground active:scale-95"
                  onClick={() => startReply(comment, rootId)}
                >
                  <Reply className="size-3.5" />
                  回复
                </button>
                {canDelete ? (
                  <button
                    type="button"
                    data-comment-action="delete"
                    className="tap-feedback inline-flex min-h-10 items-center rounded-[10px] px-2 text-xs font-medium text-destructive transition hover:bg-destructive/10 active:scale-95"
                    onClick={() => setDeleteTarget(comment.id)}
                  >
                    删除
                  </button>
                ) : (
                  <button
                    type="button"
                    aria-label={`更多评论操作：${comment.authorName}`}
                    className="tap-feedback ml-auto inline-flex size-10 items-center justify-center rounded-[10px] text-muted-foreground"
                    onClick={() => setCommentMenu(comment)}
                  >
                    <MoreHorizontal className="size-4" />
                  </button>
                )}
              </>
            )
          }
        />
      </div>
    );
  }

  return (
    <section id="comments" className={cn("scroll-mt-16 border-t border-border/60 pt-5", className)}>
      <div className="flex min-w-0 items-end justify-between gap-3">
        <div>
          <h2 className="text-[18px] font-semibold tracking-[-0.01em]">评论</h2>
          <p className="mt-1 text-xs text-muted-foreground">说清楚一点，也给对方留一点善意。</p>
        </div>
        <Badge data-comment-count="true" variant="outline" className="rounded-[10px] tabular-nums">{comments.filter((comment) => !state.deletedCommentIds.includes(comment.id)).length} 条</Badge>
      </div>

      <div className="mt-4 grid gap-3">
        {roots.length > 0 ? (
          roots.map((root) => {
            const replies = repliesByRoot.get(root.id) ?? [];
            const expanded = expandedRootIds.has(root.id);
            const visibleReplies = expanded ? replies : replies.slice(0, 2);
            const hiddenCount = Math.max(0, replies.length - visibleReplies.length);

            return (
              <div key={root.id} className="grid gap-2">
                {renderComment(root, root.id)}
                {visibleReplies.map((reply) => renderComment(reply, root.id, true))}
                {replies.length > 2 ? (
                  <button
                    type="button"
                    aria-expanded={expanded}
                    className="tap-feedback ml-8 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-[12px] px-3 text-xs font-semibold text-primary hover:bg-primary/8"
                    onClick={() => {
                      setExpandedRootIds((current) => {
                        const next = new Set(current);
                        if (expanded) next.delete(root.id);
                        else next.add(root.id);
                        return next;
                      });
                    }}
                  >
                    {expanded ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
                    {expanded ? "收起回复" : `展开其余 ${hiddenCount} 条回复`}
                  </button>
                ) : null}
              </div>
            );
          })
        ) : (
          <div className="rounded-[16px] bg-secondary/22 px-4 py-6 text-center">
            <p className="text-sm font-semibold">还没有评论</p>
            <p className="mt-1 text-xs text-muted-foreground">可以先问一句，或者分享你的经验。</p>
          </div>
        )}
      </div>

      <div className="mt-5 grid gap-2">
        {replyTarget ? (
          <div className="flex min-h-11 items-center gap-2 rounded-[12px] bg-primary/10 px-3 text-xs text-primary">
            <CornerDownRight className="size-4 shrink-0" />
            <span className="min-w-0 flex-1 truncate">回复 @{replyTarget.userName}</span>
            <button
              type="button"
              aria-label="取消回复"
              className="tap-feedback flex size-9 shrink-0 items-center justify-center rounded-[10px] hover:bg-primary/10"
              onClick={() => setReplyTarget(null)}
            >
              <X className="size-4" />
            </button>
          </div>
        ) : null}
        <Textarea
          ref={composerRef}
          id={composerId(postId)}
          value={draft}
          maxLength={500}
          onChange={(event) => {
            setDraft(event.target.value);
            setNotice("");
          }}
          placeholder={replyTarget ? `回复 @${replyTarget.userName}` : "写下你的评论"}
          aria-label="发表评论输入框"
          className="min-h-[96px] rounded-[16px] bg-background/72 text-[15px] leading-6"
        />
        <MediaUploader value={mediaAssets} onChange={setMediaAssets} ownerId={getCurrentUserId()} purpose="comment" maxFiles={1} label="添加一张评论图片" />
        <div className="flex min-w-0 items-center justify-between gap-3">
          <p className="min-w-0 flex items-center gap-1.5 text-xs text-muted-foreground">
            <ShieldCheck className="size-3.5 shrink-0 text-primary" />
            <span className="truncate">{notice || "请勿公开手机号、宿舍号或精确住址。"}</span>
          </p>
          <Button type="button" data-comment-submit="true" size="sm" className="min-h-11 shrink-0 rounded-[12px] px-4" onClick={sendComment}>
            <Send className="size-4" />
            发送
          </Button>
        </div>
      </div>

      <MockDialog
        open={Boolean(deleteTarget)}
        title="删除评论"
        description="删除后会保留一条占位，已有回复不会丢失。"
        onClose={() => setDeleteTarget(null)}
        actions={
          <>
            <Button type="button" size="sm" variant="ghost" onClick={() => setDeleteTarget(null)}>取消</Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={() => {
                if (deleteTarget) deleteComment(deleteTarget);
                setDeleteTarget(null);
                setNotice("评论已删除。");
              }}
            >
              确认删除
            </Button>
          </>
        }
      />
      <MockSheet
        open={Boolean(commentMenu)}
        title="评论操作"
        description={
          commentMenu ? `针对 ${commentMenu.authorName} 的这条评论` : undefined
        }
        surface="solid"
        onClose={() => setCommentMenu(null)}
      >
        {commentMenu ? (
          <div className="grid gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-12 justify-start rounded-[14px]"
              onClick={() => {
                setReportTarget({
                  comment: commentMenu,
                  target: {
                    type: "comment",
                    id: commentMenu.id,
                    title: `${commentMenu.authorName} 的评论`,
                    summary: commentMenu.text,
                  },
                });
                setCommentMenu(null);
              }}
            >
              举报评论
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="min-h-12 justify-start rounded-[14px] text-destructive"
              onClick={() => {
                setBlockTarget(commentMenu);
                setCommentMenu(null);
              }}
            >
              <Ban className="size-4" />
              屏蔽该用户
            </Button>
          </div>
        ) : null}
      </MockSheet>
      <MockDialog
        open={Boolean(blockTarget)}
        title="屏蔽该用户"
        description="屏蔽后将不再看到对方的内容和私信，可在设置中解除。"
        variant="confirm"
        onClose={() => setBlockTarget(null)}
        actions={
          <>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setBlockTarget(null)}
            >
              取消
            </Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={() => {
                if (!blockTarget) return;
                blockUser(blockTarget.authorId);
                setBlockTarget(null);
                setNotice("已屏蔽该用户，可在设置中解除。");
              }}
            >
              确认屏蔽
            </Button>
          </>
        }
      />
      <ReportFlow
        open={Boolean(reportTarget)}
        target={reportTarget?.target ?? null}
        onClose={() => setReportTarget(null)}
        onSubmit={(input) => {
          if (!reportTarget) throw new Error("举报对象不存在。");
          const record = addReportRecord({
            targetType: "comment",
            targetId: reportTarget.comment.id,
            targetTitle: reportTarget.target.title,
            reason: input.reason,
            detail: input.detail,
          });
          return { id: record.id, caseId: null };
        }}
      />
    </section>
  );
}
