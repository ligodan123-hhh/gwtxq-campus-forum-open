"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Building2,
  ChevronDown,
  ChevronUp,
  CircleDot,
  Heart,
  ImagePlus,
  LayoutGrid,
  LoaderCircle,
  MapPin,
  Reply,
  Send,
  Sparkles,
  Trash2,
  MoreHorizontal,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";

import { RemoteMediaGallery } from "@/components/remote-media-gallery";
import { usePlatformRuntime } from "@/components/platform-runtime-provider";
import { CommentThreadItem } from "@/components/comment-thread-item";
import { ReportFlow, type ReportFlowTarget } from "@/components/report-flow";
import { UserAvatarLink } from "@/components/user-avatar-link";
import { MockDialog } from "@/components/mock-dialog";
import { MockSheet } from "@/components/mock-sheet";
import { IdentityMark } from "@/components/identity-mark";
import { DesignationInlineMark } from "@/components/designation-mark";
import { BadgeNameplate } from "@/components/badge-nameplate";
import { ServerWorkflowActions } from "@/components/server-workflow-actions";
import { PostDetailActionBar, PostDetailFooter } from "@/components/post-detail-action-bar";
import { ShareToChatSheet } from "@/components/share-to-chat-sheet";
import type { ServerFeedItem } from "@/lib/community/types";
import type { MessageContentCardViewModel } from "@/lib/message-center";
import { fromServerFeedItem } from "@/lib/community/server-feed-normalizer";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import { usePost } from "@/hooks/community/use-post";
import {
  applyCommunityContentPatch,
  invalidateCommunityContentQueries,
} from "@/hooks/community/query-invalidation";
import { broadcastCommunitySync } from "@/lib/community/sync-events";
import { compressImageForUpload, uploadServerImage } from "@/lib/server-media-client";
import { cn, formatRelativeTime } from "@/lib/utils";
import type { WorkflowType } from "@/lib/workflow-state-machine";
import type { ReportFlowReceipt } from "@/components/report-flow";
import type { PostCommentViewModel } from "@/lib/server/data/post-comments";
import type { GrowthMutationFeedback } from "@/lib/growth-feedback";
import { GROWTH_STAGE_THRESHOLDS } from "@/lib/identity-recognition";
import { applyGrowthMutationFeedback } from "@/hooks/community/growth-feedback";
import { CircleAvatar } from "@/components/circle-avatar";
import { MarketPricing } from "@/components/market-pricing";
import { BuddyTicket } from "@/components/community-content-card";
import { buildMarketPricing } from "@/lib/market-pricing";
import * as pendingComments from "@/lib/comment-pending-store";
import type { PendingComment } from "@/lib/comment-pending-store";

type ServerComment = PostCommentViewModel;
type CommentScope = { postId: string; accountKey: string; active: boolean };
type CommentSubmission = {
  scope: CommentScope;
  accountId: string;
  body: string;
  file: File | null;
  replyToCommentId: string | null;
  revisions: { draft: number; file: number; reply: number };
  retry?: PendingComment;
  intent?: PendingComment;
  postAttempted?: boolean;
};
type PendingState = { scope: CommentScope; status: "loading" | "ready" | "error"; intent: PendingComment | null };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isGrowthStage(value: unknown) {
  return GROWTH_STAGE_THRESHOLDS.some(({ stage }) => stage === value);
}

function isValidGrowthFeedback(value: unknown) {
  // Older responses can omit feedback entirely; preserve the existing null compatibility too.
  if (value == null) return true;
  if (!isRecord(value) || !isFiniteNumber(value.growthDelta) || !isRecord(value.progressChanges) || !Array.isArray(value.newlyUnlocked)) return false;
  const summary = value.progressChanges;
  const confirmation = value.confirmation;
  return isFiniteNumber(summary.score) && isGrowthStage(summary.stage) &&
    (summary.nextStage === null || isGrowthStage(summary.nextStage)) &&
    (summary.nextThreshold === null || isFiniteNumber(summary.nextThreshold)) &&
    isFiniteNumber(summary.remaining) && (summary.updatedAt === null || typeof summary.updatedAt === "string") &&
    value.newlyUnlocked.every(badge => isRecord(badge) && typeof badge.badgeId === "string" &&
      isFiniteNumber(badge.level) && typeof badge.name === "string" && typeof badge.label === "string") &&
    (confirmation === undefined || (isRecord(confirmation) &&
      ["IMMEDIATE", "PENDING_CONFIRMATION", "CONFIRMED_CONTRIBUTION"].some(state => state === confirmation.state) &&
      ["publish", "comment", "activity", "workflow"].some(action => action === confirmation.action) &&
      typeof confirmation.message === "string"));
}

function resolvedCommentAccount(accountKey: string): string | null {
  const [bootstrapId, sessionId] = accountKey.split("|");
  return bootstrapId && sessionId && bootstrapId === sessionId ? bootstrapId : null;
}

function featureText(value: unknown, fallback = "未填写") {
  return typeof value === "string" && value.trim()
    ? value
    : typeof value === "number"
      ? String(value)
      : fallback;
}

function featureDateText(value: unknown, fallback = "时间待定") {
  const raw = featureText(value, fallback);
  const timestamp = new Date(raw);
  if (Number.isNaN(timestamp.getTime())) return raw;
  return new Intl.DateTimeFormat("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(timestamp);
}

export function ServerPostDetailClient({
  postId,
  initialPost,
  initialComments,
}: {
  postId: string;
  initialPost?: ServerFeedItem;
  initialComments?: ServerComment[];
}) {
  const platformRuntime = usePlatformRuntime();
  const router = useRouter();
  const queryClient = useQueryClient();
  const commentInputRef = useRef<HTMLTextAreaElement>(null);
  const [draft, setDraft] = useState("");
  const [commentFile, setCommentFile] = useState<File | null>(null);
  const [replyTo, setReplyTo] = useState<ServerComment | null>(null);
  const [expandedThreads, setExpandedThreads] = useState<Set<string>>(
    new Set(),
  );
  const [confirmDeleteCommentId, setConfirmDeleteCommentId] = useState("");
  const [commentMenu, setCommentMenu] = useState<ServerComment | null>(null);
  const [reportTarget, setReportTarget] = useState<{
    comment: ServerComment;
    target: ReportFlowTarget;
  } | null>(null);
  const [blockTarget, setBlockTarget] = useState<ServerComment | null>(null);
  const [notice, setNotice] = useState("");
  const [pendingState, setPendingState] = useState<PendingState | null>(null);
  const [pendingReadAttempt, setPendingReadAttempt] = useState(0);
  const [confirmDiscardPending, setConfirmDiscardPending] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [primaryActionContainer, setPrimaryActionContainer] = useState<HTMLDivElement | null>(null);
  const commentScopeRef = useRef<CommentScope | null>(null);
  const commentRevisions = useRef({ draft: 0, file: 0, reply: 0 });
  const commentInFlight = useRef<CommentSubmission | null>(null);
  const originalComment = useRef<{ scope: CommentScope; requestId: string; revisions: CommentSubmission["revisions"] } | null>(null);
  const readAccountKey = useCallback(() => {
    const bootstrapId = queryClient.getQueryData<{ viewer?: { id: string } | null }>(["app", "bootstrap"])?.viewer?.id;
    const sessionId = queryClient.getQueryData<{ user?: { id: string } }>(["session"])?.user?.id;
    // Either cache can observe an account change before the other catches up.
    return `${bootstrapId ?? ""}|${sessionId ?? ""}`;
  }, [queryClient]);
  const subscribeAccount = useCallback((onChange: () => void) =>
    queryClient.getQueryCache().subscribe(() => {
      const scope = commentScopeRef.current;
      const nextAccountKey = readAccountKey();
      if (scope && scope.accountKey !== nextAccountKey) {
        const previousIds = scope.accountKey.split("|");
        const nextIds = nextAccountKey.split("|");
        // First hydration can fill missing IDs without ending this composer.
        // Losing or changing a known ID permanently retires the old scope.
        if (scope.active && previousIds.every((id, index) => !id || id === nextIds[index]) &&
          new Set(nextIds.filter(Boolean)).size === 1) scope.accountKey = nextAccountKey;
        else scope.active = false;
      }
      onChange();
    }),
  [queryClient, readAccountKey]);
  const accountKey = useSyncExternalStore(subscribeAccount, readAccountKey, () => "|");
  if (!commentScopeRef.current?.active || commentScopeRef.current.postId !== postId || commentScopeRef.current.accountKey !== accountKey) {
    if (commentScopeRef.current) commentScopeRef.current.active = false;
    commentScopeRef.current = { postId, accountKey, active: true };
  }
  const commentScope = commentScopeRef.current;
  const commentAccountId = resolvedCommentAccount(accountKey);
  const commentAccountConflict = new Set(accountKey.split("|").filter(Boolean)).size > 1;
  const pending = pendingState?.scope === commentScope ? pendingState : null;
  useEffect(() => {
    if (!commentAccountId) {
      setPendingState({ scope: commentScope, status: "loading", intent: null });
      return;
    }
    let active = true;
    setPendingState({ scope: commentScope, status: "loading", intent: null });
    void pendingComments.read(commentAccountId, postId).then(intent => {
      if (active && commentScope.active) setPendingState({ scope: commentScope, status: "ready", intent });
    }).catch(() => {
      if (active && commentScope.active) setPendingState({ scope: commentScope, status: "error", intent: null });
    });
    return () => { active = false; };
  }, [commentAccountId, commentScope, pendingReadAttempt, postId]);
  function isCurrentComment(submission: CommentSubmission) {
    return submission.scope.active && submission.scope === commentScopeRef.current &&
      submission.scope.accountKey === readAccountKey();
  }
  const post = useQuery({
    queryKey: ["post", postId],
    queryFn: () => apiRequest<ServerFeedItem>(`/api/posts/${postId}`),
    initialData: initialPost,
  });
  const comments = useQuery({
    queryKey: ["post", postId, "comments"],
    queryFn: () => apiRequest<ServerComment[]>(`/api/posts/${postId}/comments`),
    initialData: initialComments,
  });
  useEffect(() => {
    if (!post.data || typeof window === "undefined") return;
    if (new URLSearchParams(window.location.search).get("focus") !== "comments")
      return;
    const frame = window.requestAnimationFrame(() => {
      commentInputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [post.data]);
  const postInteractions = usePost({
    contentId: postId,
    remote: post.data ? {
      liked: post.data.viewer.liked,
      saved: post.data.viewer.saved,
      likeCount: post.data.stats.likes,
      saveCount: post.data.stats.saves,
      commentCount: post.data.stats.comments,
    } : undefined,
  });
  const commentsClosed = Boolean(
    post.data?.commentPermission === "off" && !post.data.viewer.owner,
  );
  const comment = useMutation({
    mutationFn: async (submission: CommentSubmission) => {
      if (!isCurrentComment(submission)) return null;
      return pendingComments.withLock(submission.accountId, submission.scope.postId, async () => {
      if (!isCurrentComment(submission)) return null;
      const current = submission.retry ? await pendingComments.read(submission.accountId, submission.scope.postId) : null;
      if (submission.retry && (!current || current.requestId !== submission.retry.requestId)) {
        throw new Error("待确认评论已变化，请重新读取后再试。");
      }
      const reserved = current ? { created: true, intent: current } : await pendingComments.reserve({
        accountId: submission.accountId,
        postId: submission.scope.postId,
        requestId: crypto.randomUUID(),
        body: submission.body.trim(),
        replyToCommentId: submission.replyToCommentId,
        file: submission.file,
      });
      submission.intent = reserved.intent;
      if (isCurrentComment(submission)) setPendingState({ scope: submission.scope, status: "ready", intent: reserved.intent });
      if (!reserved.created) throw new Error("已有待确认评论，请先查看并处理。");
      if (!submission.retry) originalComment.current = { scope: submission.scope, requestId: reserved.intent.requestId, revisions: submission.revisions };
      if (!isCurrentComment(submission)) return null;
      let mediaId = reserved.intent.mediaId;
      if (!mediaId && reserved.intent.file) {
        const uploaded = await uploadServerImage(await compressImageForUpload(reserved.intent.file), "comment", {
          expectedAccountId: submission.accountId,
          assertCurrent: () => {
            if (!isCurrentComment(submission))
              throw new Error("当前评论所属的页面或登录会话已结束。");
          },
        });
        if (!isCurrentComment(submission)) return null;
        // Another tab may have completed the same upload. Always send the
        // first ID committed for this operation, never overwrite its payload.
        mediaId = await pendingComments.saveUploaded(submission.accountId, submission.scope.postId, reserved.intent.requestId, uploaded.id);
        if (!mediaId) throw new Error("待确认评论已变化，请重新读取后再试。");
      }
      if (!isCurrentComment(submission)) return null;
      submission.postAttempted = true;
      const created = await apiRequest<{
        id: string;
        parentId: string | null;
        commentCount: number;
        auditStatus?: "pending" | "approved" | "rejected" | "hidden";
        growthFeedback?: GrowthMutationFeedback;
      }>(
        `/api/posts/${submission.scope.postId}/comments/idempotent`,
        {
          method: "POST",
          body: JSON.stringify({
            body: reserved.intent.body,
            mediaId,
            replyToCommentId: reserved.intent.replyToCommentId,
            idempotencyKey: reserved.intent.requestId,
            expectedAccountId: submission.accountId,
          }),
        },
      );
      // A successful HTTP status is not enough to discard the retry record:
      // the server may have committed even when its response is incomplete.
      if (!created || typeof created !== "object" || typeof created.id !== "string" || !created.id.trim() ||
          (created.parentId !== null && (typeof created.parentId !== "string" || !created.parentId.trim())) ||
          !Number.isSafeInteger(created.commentCount) || created.commentCount < 0 || !isValidGrowthFeedback(created.growthFeedback)) {
        throw new Error("评论返回结果不完整。");
      }
      let cleanupFailed = false;
      try { await pendingComments.acknowledge(reserved.intent.accountId, reserved.intent.postId, reserved.intent.requestId); }
      catch { cleanupFailed = true; }
      return { created, intent: reserved.intent, cleanupFailed };
      });
    },
    onSuccess: (result, submission) => {
      if (!result) return;
      const { created, intent, cleanupFailed } = result;
      if (!isCurrentComment(submission)) return;
      const original = originalComment.current;
      if (!cleanupFailed && original?.scope === submission.scope && original.requestId === intent.requestId) {
        if (commentRevisions.current.draft === original.revisions.draft) setDraft("");
        if (commentRevisions.current.file === original.revisions.file) setCommentFile(null);
        if (commentRevisions.current.reply === original.revisions.reply) setReplyTo(null);
        originalComment.current = null;
      }
      setPendingReadAttempt(value => value + 1);
      if (created.parentId)
        setExpandedThreads((current) =>
          new Set(current).add(created.parentId!),
        );
      const growthMessage = applyGrowthMutationFeedback(
        queryClient,
        created.growthFeedback,
      );
      setNotice(created.auditStatus === "pending" ? "评论已提交审核，通过后会显示在帖子里。" : cleanupFailed ? "评论已发布，但待确认记录未清除；请先核对评论后重试。" : growthMessage ? `评论已发布。${growthMessage}` : "评论已发布。");
      applyCommunityContentPatch(queryClient, {
        contentId: postId,
        commentCount: created.commentCount,
      });
      broadcastCommunitySync({ type: "content.changed", contentId: postId });
      void comments.refetch();
      void post.refetch();
      void invalidateCommunityContentQueries(queryClient);
    },
    onError: (error, submission) => {
      if (!isCurrentComment(submission)) return;
      if (submission.intent || submission.retry) setPendingReadAttempt(value => value + 1);
      setNotice(
        submission.postAttempted
          ? "评论发送结果未确认，请先查看评论列表，再重试这条待确认评论。"
          : error instanceof ApiClientError || error instanceof Error ? error.message : "评论暂未发送，请重试。",
      );
    },
    onSettled: (_created, _error, submission) => {
      if (commentInFlight.current === submission) commentInFlight.current = null;
    },
  });
  useEffect(() => {
    commentScope.active = true;
    comment.reset();
    setDraft("");
    setCommentFile(null);
    setReplyTo(null);
    setExpandedThreads(new Set());
    setNotice("");
    return () => { commentScope.active = false; };
  }, [commentScope]);
  const deleteComment = useMutation({
    mutationFn: (commentId: string) =>
      apiRequest<{ commentCount: number }>(`/api/posts/${postId}/comments/${commentId}`, {
        method: "DELETE",
      }),
    onSuccess: (result, commentId) => {
      queryClient.setQueryData<ServerComment[]>(["post", postId, "comments"], (current) =>
        current?.filter((entry) => entry.id !== commentId && entry.parentId !== commentId),
      );
      setConfirmDeleteCommentId("");
      setNotice("评论已删除。");
      applyCommunityContentPatch(queryClient, {
        contentId: postId,
        commentCount: result.commentCount,
      });
      broadcastCommunitySync({ type: "content.changed", contentId: postId });
      void comments.refetch();
      void post.refetch();
      void invalidateCommunityContentQueries(queryClient);
      void queryClient.invalidateQueries({ queryKey: ["me", "growth"] });
      void queryClient.invalidateQueries({ queryKey: ["me", "badges"] });
      void queryClient.invalidateQueries({ queryKey: ["profile"] });
    },
    onError: (error) =>
      setNotice(
        error instanceof ApiClientError ? error.message : "删除评论失败。",
      ),
  });
  const likeComment = useMutation({
    mutationFn: (commentId: string) =>
      apiRequest(`/api/posts/${postId}/comments/${commentId}/like`, {
        method: "POST",
      }),
    onSuccess: () => void comments.refetch(),
    onError: (error) =>
      setNotice(
        error instanceof ApiClientError ? error.message : "评论点赞失败。",
      ),
  });
  const blockCommentAuthor = useMutation({
    mutationFn: (userId: string) =>
      apiRequest<{ blocked: boolean }>(`/api/profiles/${userId}/block`, {
        method: "POST",
      }),
    onSuccess: () => {
      setNotice("已屏蔽该用户，可在设置中解除。");
      setBlockTarget(null);
      setCommentMenu(null);
      void comments.refetch();
    },
    onError: (error) =>
      setNotice(
        error instanceof ApiClientError ? error.message : "屏蔽失败，请重试。",
      ),
  });
  const { rootComments, repliesByRoot } = useMemo(() => {
    const visibleComments = (comments.data ?? []).filter((entry) => !entry.deleted);
    const roots = visibleComments.filter((entry) => !entry.parentId);
    const replies = new Map<string, ServerComment[]>();
    for (const entry of visibleComments) {
      if (!entry.parentId) continue;
      const siblings = replies.get(entry.parentId) ?? [];
      siblings.push(entry);
      replies.set(entry.parentId, siblings);
    }
    return { rootComments: roots, repliesByRoot: replies };
  }, [comments.data]);
  if (post.isLoading)
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <LoaderCircle className="size-6 animate-spin text-primary" />
      </div>
    );
  if (!post.data)
    return (
      <div className="p-6 text-center">
        <p className="font-semibold">帖子不存在或不可见</p>
        <Button
          type="button"
          variant="outline"
          className="mt-4"
          onClick={() => router.back()}
        >
          返回
        </Button>
      </div>
    );
  const item = post.data;
  const detailBody = item.body?.trim() ? item.body : item.summary;
  const showSummary = Boolean(item.body?.trim() && item.summary && !item.body.trimStart().startsWith(item.summary.trim()));
  const normalizedContent = fromServerFeedItem(item);
  const origin = normalizedContent.origin!;
  // 树洞从发布到展示一律匿名：不显示作者身份、头像、官方标识，也不给人「这是某人发的」的暗示。
  const anonymousPost = item.anonymous || item.type === "treehole";
  const anonymousName = item.type === "treehole" ? "匿名同学" : item.author.nickname;
  const letterTone = item.type === "treehole";
  const disclosureLabel =
    item.contentDisclosure === "repost"
      ? "转载"
      : item.contentDisclosure === "ai_assisted"
        ? "AI 辅助"
        : item.contentDisclosure === "ai_generated"
          ? "AI 生成"
          : null;
  const OriginIcon =
    origin.kind === "circle"
      ? CircleDot
      : origin.kind === "organization"
        ? Building2
        : LayoutGrid;
  function beginReply(entry: ServerComment) {
    commentRevisions.current.reply += 1;
    setReplyTo(entry);
    setExpandedThreads((current) =>
      new Set(current).add(entry.parentId ?? entry.id),
    );
    requestAnimationFrame(() => commentInputRef.current?.focus());
  }
  function renderComment(entry: ServerComment, nested = false) {
    const canOpenAuthor = !letterTone && !entry.anonymous && Boolean(entry.author.id);
    return (
      <CommentThreadItem
        key={entry.id}
        comment={{
          id: entry.id,
          parentId: entry.parentId,
          nested,
          deleted: entry.deleted,
          authorId: entry.author.id,
          authorName: letterTone ? "匿名同学" : entry.author.nickname,
          profileHref: canOpenAuthor ? `/profile/${entry.author.id}` : undefined,
          createdAt: formatRelativeTime(entry.createdAt),
          replyToName: entry.replyTo?.nickname ?? null,
          body: entry.deleted ? "该评论已删除" : entry.body,
        }}
        avatar={
          canOpenAuthor ? <UserAvatarLink
            href={`/profile/${entry.author.id}`}
            initials={entry.author.initials}
            name={entry.author.nickname}
            avatarUrl={entry.author.avatarUrl}
            className="size-9 rounded-[11px] bg-primary/10 text-xs text-primary"
          /> : <span className="flex size-9 shrink-0 items-center justify-center rounded-[11px] bg-primary/10 text-xs text-primary">{letterTone ? "匿" : entry.author.initials}</span>
        }
        identityMark={canOpenAuthor ? <IdentityMark status={entry.author.campusAccessStatus} identity={entry.author.identityMark} compact /> : null}
        badge={canOpenAuthor && entry.author.primaryBadge ? <BadgeNameplate badge={entry.author.primaryBadge} compact /> : null}
        media={entry.media && !entry.deleted ? <RemoteMediaGallery media={[entry.media]} displayVariant="thumb" className="mt-2 max-w-[220px]" /> : null}
        actions={
          entry.deleted ? null : (
            <>
              <button
                type="button"
                aria-pressed={entry.viewer.liked}
                disabled={
                  platformRuntime.readOnly ||
                  entry.viewer.owner ||
                  (likeComment.isPending && likeComment.variables === entry.id)
                }
                title={
                  platformRuntime.readOnly
                    ? platformRuntime.writeDisabledReason
                    : entry.viewer.owner
                      ? "不能给自己的评论点赞"
                      : undefined
                }
                className={cn("press inline-flex min-h-11 items-center gap-1.5 rounded-[12px] px-2 text-xs font-medium", entry.viewer.liked ? "bg-kapok/10 text-kapok" : "text-muted-foreground")}
                onClick={() => likeComment.mutate(entry.id)}
              >
                <Heart className={cn("size-3.5", entry.viewer.liked && "fill-current")} />
                {entry.stats.likes}
              </button>
              <button
                type="button"
                disabled={platformRuntime.readOnly || commentAccountConflict}
                title={
                  platformRuntime.readOnly
                    ? platformRuntime.writeDisabledReason
                    : undefined
                }
                className="press inline-flex min-h-11 items-center gap-1.5 rounded-[12px] px-2 text-xs font-medium text-muted-foreground"
                onClick={() => beginReply(entry)}
              >
                <Reply className="size-3.5" />
                回复
              </button>
              {entry.viewer.owner ? (
                <button
                  type="button"
                  disabled={platformRuntime.readOnly}
                  title={
                    platformRuntime.readOnly
                      ? platformRuntime.writeDisabledReason
                      : undefined
                  }
                  className="press ml-auto inline-flex min-h-11 items-center gap-1 rounded-[12px] px-2 text-xs font-medium text-muted-foreground"
                  onClick={() => setConfirmDeleteCommentId(entry.id)}
                >
                  <Trash2 className="size-3.5" />
                  删除
                </button>
              ) : (
                <button
                  type="button"
                  aria-label={`更多评论操作：${entry.author.nickname}`}
                  className="press ml-auto inline-flex size-11 items-center justify-center rounded-[12px] text-muted-foreground"
                  onClick={() => setCommentMenu(entry)}
                >
                  <MoreHorizontal className="size-4" />
                </button>
              )}
            </>
          )
        }
      />
    );
  }
  const marketPricing =
    item.type === "market"
      ? buildMarketPricing(item.featureData.price, item.featureData.originalPrice)
      : null;
  const featureFields =
    item.type === "market"
      ? [
          ["分类", featureText(item.featureData.category)],
          ["成色", featureText(item.featureData.condition)],
          ["交易地点", featureText(item.featureData.location, "校内公共区域")],
        ]
      : item.type === "errand"
        ? [
            ["酬谢", featureText(item.featureData.reward, "面议")],
            ["起点", featureText(item.featureData.start)],
            ["终点", featureText(item.featureData.end)],
            ["截止", featureDateText(item.featureData.deadline)],
          ]
        : item.type === "skills"
          ? [
              ["方式/价格", featureText(item.featureData.price, "免费互助")],
              [
                "可预约时间",
                featureText(item.featureData.availableTime, "课余时间"),
              ],
            ]
          : item.type === "buddy"
            ? [
                ["时间", featureDateText(item.featureData.startsAt ?? item.featureData.time)],
                ["地点", featureText(item.featureData.location)],
                ["目标人数", featureText(item.featureData.targetPeople, "2")],
              ]
          : item.type === "lost"
            ? [
                [
                  "类型",
                  item.viewer.owner
                    ? item.featureData.kind === "found"
                      ? "我捡到的"
                      : "我丢失的"
                    : `${item.author.gender === "male" ? "他" : item.author.gender === "female" ? "她" : "他（她）"}${item.featureData.kind === "found" ? "捡到的" : "丢失的"}`,
                ],
                ["地点", featureText(item.featureData.location)],
                ["时间", featureText(item.featureData.happenedAt)],
              ]
            : [];
  return (
    <div className="mx-auto min-h-dvh w-full max-w-[720px] bg-background pb-48 sm:pb-8">
      <header className="sticky top-0 z-20 flex min-h-14 items-center gap-2 border-b border-border/60 bg-background/[.97] px-3 sm:bg-background/92 sm:backdrop-blur">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="返回"
          className="rounded-[12px]"
          onClick={() => router.back()}
        >
          <ArrowLeft className="size-5" />
        </Button>
        <h1 className="truncate text-base font-semibold">帖子详情</h1>
      </header>
      <article
        data-content-origin={origin.kind}
        data-content-letter={letterTone ? "true" : undefined}
        className={cn(
          "detail-enter mx-3 mt-3 rounded-[18px] px-4 py-4 shadow-[0_1px_3px_rgba(15,23,42,0.05)] sm:mx-0",
          letterTone
            ? "obj-letter bg-letter text-letter-foreground"
            : "bg-card text-card-foreground",
        )}
      >
        {origin.kind === "circle" ||
        origin.kind === "feature" ||
        origin.kind === "anonymous" ? (
          origin.href ? (
            <Link prefetch={false}
              href={origin.href}
              className={cn(
                "press mb-4 flex min-h-12 items-center gap-2.5 rounded-[14px] px-3 py-2",
                letterTone
                  ? "bg-white/8 text-letter-foreground"
                  : "bg-card text-foreground",
              )}
            >
              {origin.kind === "circle" ? (
                <CircleAvatar
                  name={origin.name}
                  avatarUrl={origin.avatarUrl}
                  className="size-9 rounded-[11px] border-current/15 bg-white/65 text-[9px]"
                />
              ) : (
                <span className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-primary/10 text-primary"><OriginIcon className="size-4" /></span>
              )}
              <span className="min-w-0">
                <span className="block text-[11px] font-medium text-muted-foreground">
                  {origin.label}
                </span>
                <span className="block truncate text-sm font-bold">
                  {origin.name}
                </span>
              </span>
            </Link>
          ) : (
            <div className={cn(
              "mb-4 flex min-h-12 items-center gap-2.5 rounded-[14px] px-3 py-2",
              letterTone
                ? "bg-white/8 text-letter-foreground"
                : "bg-card text-foreground",
            )}>
              {origin.kind === "circle" ? (
                <CircleAvatar
                  name={origin.name}
                  avatarUrl={origin.avatarUrl}
                  className="size-9 rounded-[11px] border-current/15 bg-white/65 text-[9px]"
                />
              ) : (
                <span className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-primary/10 text-primary"><OriginIcon className="size-4" /></span>
              )}
              <span className="min-w-0">
                <span className="block text-[11px] font-medium text-muted-foreground">
                  {origin.label}
                </span>
                <span className="block truncate text-sm font-bold">
                  {origin.name}
                </span>
              </span>
            </div>
          )
        ) : null}
        <div className="flex items-center gap-3">
          {anonymousPost ? (
            <span
              aria-label="匿名头像"
              className={cn(
                "flex size-12 shrink-0 items-center justify-center rounded-full font-bold",
                letterTone ? "bg-white/12 text-letter-foreground" : "bg-primary text-primary-foreground",
              )}
            >
              匿
            </span>
          ) : (
            <UserAvatarLink
              href={item.author.profileHref ?? `/profile/${item.author.id}`}
              initials={item.author.initials}
              name={item.author.nickname}
              avatarUrl={item.author.avatarUrl}
              className="size-12"
            />
          )}
          <div className="min-w-0 flex-1">
            {anonymousPost ? (
              <span className="font-semibold">{anonymousName}</span>
            ) : (
              <Link prefetch={false}
                href={
                  item.author.profileHref ?? `/profile/${item.author.id}`
                }
                className="font-semibold"
              >
                {item.author.nickname}
              </Link>
            )}
            {!anonymousPost ? (
              <IdentityMark
                status={item.author.campusAccessStatus}
                identity={item.author.identityMark}
                variant="icon"
                className="ml-1"
              />
            ) : null}
            <DesignationInlineMark
              types={anonymousPost ? [] : item.author.designations}
              className="ml-1"
            />
            {!anonymousPost && item.author.primaryBadge ? (
              <BadgeNameplate badge={item.author.primaryBadge} className="ml-2" />
            ) : null}
            <p className="mt-0.5 text-xs text-muted-foreground">
              {origin.kind === "organization"
                ? "账号动态"
                : origin.kind === "circle"
                  ? "圈内发布"
                  : origin.kind === "feature"
                    ? origin.name
                    : origin.kind === "anonymous"
                      ? "匿名内容"
                      : "校园日常"}{" "}
              ·{" "}
              <time
                dateTime={item.createdAt}
                title={new Date(item.createdAt).toLocaleString("zh-CN")}
              >
                {formatRelativeTime(item.createdAt)}
              </time>
            </p>
            {item.coauthors?.length ? (
              <p className="mt-1 text-xs text-muted-foreground">
                与{" "}
                {item.coauthors.map((coauthor, index) => (
                  <span key={coauthor.accountId}>
                    {index > 0 ? "、" : null}
                    <Link prefetch={false}
                      href={coauthor.profileHref}
                      className="font-medium text-foreground/75 hover:text-primary"
                    >
                      {coauthor.name}
                    </Link>
                  </span>
                ))}{" "}
                共同创作
              </p>
            ) : null}
          </div>
          {item.viewer.owner ? (
            <Button
              asChild
              variant="outline"
              size="sm"
              className="rounded-[11px]"
            >
              <Link prefetch={false} href="/creator-center">管理</Link>
            </Button>
          ) : null}
        </div>
        {item.featureData.__hasExplicitTitle !== false ? <h2 className="mt-5 text-[22px] font-bold leading-8 tracking-tight">
          {item.title}
        </h2> : null}
        {showSummary ? (
          <p className={item.featureData.__hasExplicitTitle === false ? "mt-5 whitespace-pre-wrap text-[17px] leading-8 text-foreground/88" : "mt-3 text-[15px] leading-7 text-foreground/80"}>
            {item.summary}
          </p>
        ) : null}
        {detailBody ? (
          <p className="mt-4 whitespace-pre-wrap text-[15px] leading-7">
            {detailBody}
          </p>
        ) : null}
        {item.media.length ? (
          <RemoteMediaGallery media={item.media} displayVariant="feed" priority className="mt-4" />
        ) : null}
        {marketPricing ? (
          <MarketPricing
            pricing={marketPricing}
            tag
            className="mt-4 py-2.5 pr-4"
          />
        ) : null}
        {disclosureLabel || item.locationLabel ? (
          <div className="mt-4 flex flex-wrap gap-2 text-xs text-muted-foreground">
            {disclosureLabel ? <span className="inline-flex min-h-8 items-center gap-1 rounded-full bg-secondary px-3 font-semibold"><Sparkles className="size-3.5" />{disclosureLabel}{item.contentDisclosure === "repost" && item.sourceNote ? ` · ${item.sourceNote}` : ""}</span> : null}
            {item.locationLabel ? <span className="inline-flex min-h-8 items-center gap-1 rounded-full bg-secondary px-3 font-semibold"><MapPin className="size-3.5" />{item.locationLabel}</span> : null}
          </div>
        ) : null}
        {item.type === "buddy" ? <BuddyTicket content={normalizedContent} /> : null}
        {featureFields.length ? (
          <div className="mt-4 grid grid-cols-2 gap-2">
            {featureFields.map(([label, value]) => (
              <div key={label} className="rounded-[15px] bg-secondary/45 p-3">
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className="mt-1 text-sm font-semibold">{value}</p>
              </div>
            ))}
          </div>
        ) : null}
        {(["market", "errand", "skills", "buddy", "lost"] as string[]).includes(item.type) ? (
          <ServerWorkflowActions
            postId={item.id}
            type={item.type as WorkflowType}
            status={item.status}
            owner={item.viewer.owner}
            featureData={item.featureData}
            postTitle={item.title}
            onNotice={setNotice}
            primaryActionContainer={primaryActionContainer}
          />
        ) : null}
        <PostDetailFooter>
          <div ref={setPrimaryActionContainer} />
          <PostDetailActionBar
            postId={postId}
            interactions={postInteractions.interactions}
            error={postInteractions.error}
            disabledReason={platformRuntime.readOnly ? platformRuntime.writeDisabledReason : undefined}
            commentDisabledReason={commentsClosed ? "作者已关闭这条内容的评论" : platformRuntime.readOnly ? platformRuntime.writeDisabledReason : undefined}
            onLike={postInteractions.toggleLike}
            onSave={postInteractions.toggleSave}
            onComment={() => commentInputRef.current?.focus()}
            onShare={() => setShareOpen(true)}
          />
        </PostDetailFooter>
      </article>
      <section id="comments" className="mx-3 mb-6 mt-3 rounded-[18px] bg-card px-4 py-5 text-card-foreground shadow-[0_1px_3px_rgba(15,23,42,0.05)] sm:mx-0">
        <h2 className="text-lg font-bold tracking-tight">评论</h2>
        <div className="mt-3 grid gap-3">
          {comments.isLoading ? (
            <p role="status" className="text-sm text-muted-foreground">正在加载评论…</p>
          ) : comments.isError && !comments.data ? (
            <div role="alert" className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
              <span>评论加载失败，请重试。</span>
              <Button variant="ghost" disabled={comments.isFetching} onClick={() => void comments.refetch()}>
                {comments.isFetching ? "正在重试…" : "重新加载评论"}
              </Button>
            </div>
          ) : rootComments.length ? (
            rootComments.map((entry) => {
              const replies = repliesByRoot.get(entry.id) ?? [];
              const expanded = expandedThreads.has(entry.id);
              const visibleReplies = expanded ? replies : replies.slice(0, 2);
              return (
                <div key={entry.id} className="grid gap-2">
                  {renderComment(entry)}
                  {visibleReplies.length ? (
                    <div className="ml-5 grid gap-2 border-l border-border/60 pl-3">
                      {visibleReplies.map((reply) =>
                        renderComment(reply, true),
                      )}
                    </div>
                  ) : null}
                  {replies.length > 2 ? (
                    <button
                      type="button"
                      className="tap-feedback ml-5 inline-flex min-h-10 items-center gap-1 justify-self-start rounded-[10px] px-2 text-xs font-medium text-primary"
                      onClick={() =>
                        setExpandedThreads((current) => {
                          const next = new Set(current);
                          if (next.has(entry.id)) next.delete(entry.id);
                          else next.add(entry.id);
                          return next;
                        })
                      }
                    >
                      {expanded ? (
                        <ChevronUp className="size-4" />
                      ) : (
                        <ChevronDown className="size-4" />
                      )}
                      {expanded
                        ? "收起回复"
                        : `展开其余 ${replies.length - 2} 条回复`}
                    </button>
                  ) : null}
                </div>
              );
            })
          ) : (
              <p className="rounded-[18px] border border-dashed border-border bg-card p-5 text-center text-sm text-muted-foreground">
              还没有评论，来说第一句。
            </p>
          )}
        </div>
        <div className="mt-4 grid gap-3 rounded-[20px] border border-border/60 bg-card p-3.5">
          {!commentAccountId ? <p role="status" className="text-sm text-muted-foreground">正在确认登录状态，请稍后继续评论。</p> : null}
          {pending?.status === "error" ? (
            <div role="alert" className="grid gap-2 rounded-[12px] bg-secondary/60 p-3 text-sm">
              <p>无法读取待确认评论，暂时不能发送，以免重复发布。</p>
              <Button type="button" variant="outline" className="min-h-11" onClick={() => setPendingReadAttempt(value => value + 1)}>重试读取</Button>
            </div>
          ) : null}
          {pending?.status === "ready" && pending.intent ? (
            <div className="grid gap-2 rounded-[12px] bg-secondary/60 p-3 text-sm">
              <p>有一条评论尚未确认是否发布，请先查看评论列表，再重试原内容。</p>
              <p className="break-words text-muted-foreground">{pending.intent.body || "[图片评论]"}</p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" className="min-h-11" disabled={platformRuntime.readOnly || comment.isPending} onClick={() => {
                  if (!commentAccountId || !pending.intent || commentInFlight.current?.scope === commentScope) return;
                  const submission: CommentSubmission = { scope: commentScope, accountId: commentAccountId, body: pending.intent.body, file: pending.intent.file, replyToCommentId: pending.intent.replyToCommentId, revisions: { ...commentRevisions.current }, retry: pending.intent };
                  commentInFlight.current = submission;
                  comment.mutate(submission);
                }}>重试待确认评论</Button>
                <Button type="button" variant="ghost" className="min-h-11" disabled={comment.isPending} onClick={() => setConfirmDiscardPending(true)}>移除待确认记录</Button>
              </div>
            </div>
          ) : null}
          {replyTo ? (
            <div className="flex min-h-10 items-center gap-2 rounded-[12px] bg-primary/10 px-3 text-xs text-primary">
              <Reply className="size-3.5" />
              <span className="min-w-0 flex-1 truncate">
                回复 @{replyTo.author.nickname}
              </span>
              <button
                type="button"
                aria-label="取消回复"
                className="flex size-8 items-center justify-center"
                onClick={() => {
                  commentRevisions.current.reply += 1;
                  setReplyTo(null);
                }}
              >
                <X className="size-4" />
              </button>
            </div>
          ) : null}
          <Textarea
            ref={commentInputRef}
            aria-label="发表评论输入框"
            value={draft}
            disabled={platformRuntime.readOnly || commentsClosed || commentAccountConflict}
            onChange={(event) => {
              commentRevisions.current.draft += 1;
              setDraft(event.target.value);
            }}
            placeholder={
              commentsClosed
                ? "作者已关闭这条内容的评论"
                : platformRuntime.readOnly
                ? "只读模式下暂时不能发表评论"
                : "友善交流，尊重同学"
            }
            className="min-h-24 resize-y rounded-[16px] border-border/60 bg-secondary/50 px-3.5 py-3 text-[15px] leading-6 shadow-none focus-visible:ring-primary/25"
          />
          {commentFile ? (
            <div className="flex min-h-11 items-center gap-2 rounded-[12px] bg-secondary/45 px-3 text-xs">
              <ImagePlus className="size-4 text-primary" />
              <span className="min-w-0 flex-1 truncate">
                {commentFile.name}
              </span>
              <button
                type="button"
                aria-label="移除评论图片"
                onClick={() => {
                  commentRevisions.current.file += 1;
                  setCommentFile(null);
                }}
              >
                <X className="size-4" />
              </button>
            </div>
          ) : null}
          <div className="flex items-center justify-between gap-2">
            <label className="press inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-[14px] border border-border/60 bg-card px-3 text-sm">
              <ImagePlus className="size-4" />
              添加图片
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="hidden"
                disabled={platformRuntime.readOnly || commentsClosed || commentAccountConflict}
                onChange={(event) => {
                  commentRevisions.current.file += 1;
                  setCommentFile(event.target.files?.[0] ?? null);
                  event.target.value = "";
                }}
              />
            </label>
            <Button
              type="button"
              className="press min-h-11 rounded-[14px] px-4"
              disabled={
                platformRuntime.readOnly ||
                commentsClosed ||
                !commentAccountId ||
                pending?.status !== "ready" ||
                Boolean(pending.intent) ||
                (!draft.trim() && !commentFile) ||
                comment.isPending
              }
              title={
                platformRuntime.readOnly
                  ? platformRuntime.writeDisabledReason
                  : undefined
              }
              onClick={() => {
                if (!commentAccountId || pending?.status !== "ready" || pending.intent || commentInFlight.current?.scope === commentScope) return;
                const submission: CommentSubmission = {
                  scope: commentScope,
                  accountId: commentAccountId,
                  body: draft,
                  file: commentFile,
                  replyToCommentId: replyTo?.id ?? null,
                  revisions: { ...commentRevisions.current },
                };
                commentInFlight.current = submission;
                comment.mutate(submission);
              }}
            >
              <Send className="size-4" />
              发布评论
            </Button>
          </div>
          {notice ? (
            <p role="status" className="text-sm text-muted-foreground">
              {notice}
            </p>
          ) : null}
        </div>
      </section>
      <MockDialog
        open={confirmDiscardPending}
        title="移除待确认记录"
        description="这条评论可能已经发布。请先查看评论列表；移除记录不会删除已发布的评论。"
        variant="confirm"
        onClose={() => setConfirmDiscardPending(false)}
        actions={<>
          <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmDiscardPending(false)}>取消</Button>
          <Button type="button" variant="destructive" size="sm" onClick={() => {
            const intent = pending?.intent;
            if (!intent) return;
            void pendingComments.withLock(intent.accountId, intent.postId, () => pendingComments.acknowledge(intent.accountId, intent.postId, intent.requestId)).then(removed => {
              if (!commentScope.active) return;
              setConfirmDiscardPending(false);
              setPendingReadAttempt(value => value + 1);
              setNotice(removed ? "待确认记录已移除，请勿重复发布已存在的评论。" : "待确认记录已变化，请重新查看。");
            }).catch(error => { if (commentScope.active) setNotice(error instanceof Error ? error.message : "待确认记录移除失败，请稍后重试。"); });
          }}>确认移除</Button>
        </>}
      />
      <MockSheet
        open={Boolean(commentMenu)}
        title="评论操作"
        description={
          commentMenu
            ? `针对 ${commentMenu.author.nickname} 的这条评论`
            : undefined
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
                    title: `${commentMenu.author.nickname} 的评论`,
                    summary: commentMenu.body,
                  },
                });
                setCommentMenu(null);
              }}
            >
              举报评论
            </Button>
            {commentMenu.author.id && !commentMenu.anonymous ? <Button
              type="button"
              variant="ghost"
              className="min-h-12 justify-start rounded-[14px] text-destructive"
              onClick={() => {
                setBlockTarget(commentMenu);
                setCommentMenu(null);
              }}
            >
              屏蔽该用户
            </Button> : null}
          </div>
        ) : null}
      </MockSheet>
      <MockDialog
        open={Boolean(confirmDeleteCommentId)}
        title="删除评论"
        description="删除后，这条评论及其回复将从列表移除。"
        variant="confirm"
        onClose={() => setConfirmDeleteCommentId("")}
        actions={
          <>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setConfirmDeleteCommentId("")}
            >
              取消
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={deleteComment.isPending}
              onClick={() =>
                confirmDeleteCommentId &&
                deleteComment.mutate(confirmDeleteCommentId)
              }
            >
              确认删除
            </Button>
          </>
        }
      />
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
              variant="ghost"
              size="sm"
              onClick={() => setBlockTarget(null)}
            >
              取消
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={blockCommentAuthor.isPending}
              onClick={() =>
                blockTarget &&
                blockCommentAuthor.mutate(blockTarget.author.id)
              }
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
        onSubmit={async (input) => {
          if (!reportTarget) throw new Error("举报对象不存在。");
          return apiRequest<ReportFlowReceipt>("/api/reports", {
            method: "POST",
            body: JSON.stringify({
              targetType: "comment",
              targetId: reportTarget.comment.id,
              ...input,
            }),
          });
        }}
      />
      <ShareToChatSheet
        open={shareOpen}
        card={item ? {
          contentId: item.id,
          contentType: item.type === "treehole" ? "treehole" : item.type === "market" ? "market" : item.type === "errand" ? "errand" : item.type === "buddy" ? "buddy" : item.type === "skills" ? "skills" : item.type === "lost" ? "lost" : "post",
          title: item.title || "校园内容",
          summary: item.summary || "点击查看详情",
          authorName: item.author?.nickname ?? "同学",
          coverTone: "teal",
          href: `/posts/${item.id}`,
        } satisfies MessageContentCardViewModel : null}
        onClose={() => setShareOpen(false)}
      />
    </div>
  );
}
