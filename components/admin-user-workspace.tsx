"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import Image from "next/image";
import {
  BadgeCheck,
  FileText,
  Gavel,
  ImageIcon,
  KeyRound,
  LoaderCircle,
  MessageSquareLock,
  ShieldAlert,
  UserRound,
} from "lucide-react";

import { AdminDrawer, AdminPill, adminPostTypeColor } from "@/components/admin-polish";
import { MockDialog } from "@/components/mock-dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ApiClientError, apiRequest } from "@/lib/api-client";
import {
  adminPostTypeLabel,
  adminVisibilityLabel,
  campusAccessStatusLabel,
  identityClaimStatusLabel,
  identityClaimTypeLabel,
  type AdminOperationDetailViewModel,
} from "@/lib/management";
import { mediaImageSrc } from "@/lib/media-variants";
import { moderationActionLabels, type ModerationActionType } from "@/lib/moderation";
import { cn } from "@/lib/utils";

type UserTab =
  | "overview"
  | "identity"
  | "content"
  | "cases"
  | "penalties"
  | "security"
  | "conversations";

type PrivacyGrant = {
  grantId: string;
  targetUserId: string;
  expiresAt: string;
};

type ConversationRow = {
  id: string;
  type: string;
  title: string;
  requestStatus: string;
  participants: Array<{ userId: string; nickname: string }>;
  messageCount: number;
  lastActivityAt: string;
  closedAt: string | null;
};

type ControlledMessage = {
  id: string;
  sender: { id: string; nickname: string };
  kind: string;
  body: string | null;
  status: "retained" | "recalled" | "deleted";
  auditStatus: string;
  createdAt: string;
};

type MessagePage = {
  messages: ControlledMessage[];
  nextCursor: string | null;
};

type UserPostItem = {
  id: string;
  type: string;
  title: string;
  body: string;
  summary: string;
  anonymous: boolean;
  visibility: string;
  auditStatus: string;
  publicationState: string;
  deleted: boolean;
  riskLevel: string;
  createdAt: string;
  updatedAt: string;
  circleName: string | null;
  counts: { comments: number; likes: number; media: number };
  media: Array<{
    id: string;
    url: string | null;
    width: number | null;
    height: number | null;
    mimeType: string;
  }>;
  activeActionTypes: string[];
  openCaseId: string | null;
};

type UserPostPage = {
  items: UserPostItem[];
  nextOffset: number | null;
};

const PRIVACY_REASON_PRESETS = [
  "处理举报并核实相关内容",
  "复核用户申诉与处置记录",
  "进行安全检查与风险排查",
  "配合上级复核与合规检查",
] as const;

function postStatusLabel(item: UserPostItem) {
  if (item.deleted) return "已删除";
  if (item.auditStatus === "pending") return "待审核";
  if (item.auditStatus === "hidden") return "已隐藏";
  if (item.auditStatus === "rejected") return "已拒绝";
  if (item.auditStatus === "approved") return "已通过";
  return item.auditStatus;
}

function postStatusTone(item: UserPostItem) {
  if (item.deleted) return "danger" as const;
  if (item.activeActionTypes.length) return "danger" as const;
  if (item.auditStatus === "pending") return "warning" as const;
  if (item.auditStatus === "hidden" || item.auditStatus === "rejected") {
    return "warning" as const;
  }
  return "success" as const;
}

function postPreviewText(item: UserPostItem) {
  return (item.body || item.summary || "").trim();
}

const tabs: Array<{
  id: UserTab;
  label: string;
  icon: typeof UserRound;
}> = [
  { id: "overview", label: "概览", icon: UserRound },
  { id: "identity", label: "身份", icon: BadgeCheck },
  { id: "content", label: "内容", icon: FileText },
  { id: "cases", label: "举报与案件", icon: ShieldAlert },
  { id: "penalties", label: "处罚与申诉", icon: Gavel },
  { id: "security", label: "账号安全", icon: KeyRound },
  { id: "conversations", label: "聊天记录", icon: MessageSquareLock },
];

function errorMessage(error: unknown) {
  return error instanceof ApiClientError
    ? error.message
    : "操作失败，请稍后重试。";
}

function operationKey(prefix: string) {
  return `${prefix}:${crypto.randomUUID()}`;
}

function timeText(value: string) {
  return new Intl.DateTimeFormat("zh-CN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export function AdminUserWorkspace({
  detail,
  isOwner,
}: {
  detail: AdminOperationDetailViewModel;
  isOwner: boolean;
}) {
  const [tab, setTab] = useState<UserTab>("overview");
  const [securityReason, setSecurityReason] = useState(
    "后台安全处置：由创始人在用户工作台发起",
  );
  const [securityNotice, setSecurityNotice] = useState("");
  const [pendingSecurityAction, setPendingSecurityAction] = useState<
    "force_logout" | "force_password_reset" | null
  >(null);
  const [privacyReason, setPrivacyReason] = useState<string>(
    PRIVACY_REASON_PRESETS[0],
  );
  const [privacyNote, setPrivacyNote] = useState("");
  const [privacyGrant, setPrivacyGrant] = useState<PrivacyGrant | null>(null);
  const [privacyNotice, setPrivacyNotice] = useState("");
  const [selectedConversationId, setSelectedConversationId] = useState("");
  const [messages, setMessages] = useState<ControlledMessage[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [postOffset, setPostOffset] = useState(0);
  const [selectedPost, setSelectedPost] = useState<UserPostItem | null>(null);

  const userPosts = useQuery({
    queryKey: ["admin", "user-posts", detail.item.id, postOffset],
    queryFn: () =>
      apiRequest<UserPostPage>(
        `/api/admin/users/${detail.item.id}/posts?limit=20&offset=${postOffset}`,
      ),
    enabled: tab === "content",
  });

  const grantMutation = useMutation({
    mutationFn: (reason: string) =>
      apiRequest<PrivacyGrant>("/api/admin/privacy-access", {
        method: "POST",
        body: JSON.stringify({
          targetUserId: detail.item.id,
          reason,
          idempotencyKey: operationKey(`privacy:${detail.item.id}`),
        }),
      }),
    onSuccess: (grant) => {
      setPrivacyGrant(grant);
      setPrivacyNotice("临时授权已生效，仅限该用户，有效期 10 分钟。");
    },
    onError: (error) => {
      setPrivacyNotice(errorMessage(error));
    },
  });

  const conversations = useQuery({
    queryKey: ["admin", "user-conversations", detail.item.id, privacyGrant?.grantId],
    queryFn: () =>
      apiRequest<ConversationRow[]>(
        `/api/admin/users/${detail.item.id}/conversations?grantId=${privacyGrant!.grantId}`,
      ),
    enabled: Boolean(privacyGrant),
  });

  const loadMessages = useMutation({
    mutationFn: ({ conversationId, cursor }: { conversationId: string; cursor?: string }) =>
      apiRequest<MessagePage>(
        `/api/admin/users/${detail.item.id}/conversations/${conversationId}/messages?grantId=${privacyGrant!.grantId}${cursor ? `&cursor=${cursor}` : ""}`,
      ),
    onSuccess: (page, variables) => {
      setMessages((current) =>
        variables.cursor ? [...current, ...page.messages] : page.messages,
      );
      setNextCursor(page.nextCursor);
    },
    onError: (error) => setPrivacyNotice(errorMessage(error)),
  });

  useEffect(() => {
    if (!privacyGrant) return;
    const delay = new Date(privacyGrant.expiresAt).getTime() - Date.now();
    if (delay <= 0) {
      setPrivacyGrant(null);
      return;
    }
    const timeout = window.setTimeout(() => {
      setPrivacyGrant(null);
      setSelectedConversationId("");
      setMessages([]);
      setPrivacyNotice("临时授权已过期，请填写访问原因后重新申请。");
    }, delay);
    return () => window.clearTimeout(timeout);
  }, [privacyGrant]);

  const securityMutation = useMutation({
    mutationFn: (action: "force_logout" | "force_password_reset") =>
      apiRequest(`/api/admin/users/${detail.item.id}/security`, {
        method: "POST",
        body: JSON.stringify({
          action,
          reason: securityReason.trim(),
          idempotencyKey: operationKey(`security:${detail.item.id}`),
        }),
      }),
    onSuccess: () => {
      setSecurityNotice("账号安全操作已执行，并已写入审计记录。");
      setSecurityReason("");
      setPendingSecurityAction(null);
    },
    onError: (error) => setSecurityNotice(errorMessage(error)),
  });

  const activeActions = detail.activeActions;
  const claims = detail.identityClaims ?? [];
  const statusText = useMemo(
    () =>
      activeActions.length
        ? "存在有效限制"
        : campusAccessStatusLabel(detail.item.status),
    [activeActions.length, detail.item.status],
  );

  return (
    <section className="mt-5 rounded-[16px] border border-border/70 bg-card">
      <div
        role="tablist"
        aria-label="用户管理详情"
        className="flex gap-1 overflow-x-auto border-b border-border/60 p-2 [scrollbar-width:none]"
      >
        {tabs.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              className={cn(
                "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-[10px] px-3 text-xs font-semibold",
                tab === item.id
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-secondary",
              )}
              onClick={() => setTab(item.id)}
            >
              <Icon className="size-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" className="p-4 sm:p-5">
        {tab === "overview" ? (
          <div className="grid gap-5">
            <section>
              <h3 className="text-sm font-semibold">账号与资料</h3>
              <div className="mt-2 grid gap-3 sm:grid-cols-2">
                <InfoCard label="账号" value={detail.userSummary ? `${detail.userSummary.profile.nickname} · @${detail.userSummary.handle}` : detail.item.title} />
                <InfoCard label="邮箱" value={detail.userSummary ? `${detail.userSummary.email} · ${detail.userSummary.emailVerified ? "已验证" : "未验证"}` : detail.item.subtitle} />
                <InfoCard label="注册时间" value={detail.userSummary ? timeText(detail.userSummary.createdAt) : "暂无"} />
                <InfoCard label="账号状态" value={detail.userSummary ? ({ active: "正常", pending_deletion: "待注销", deleted: "已注销" } as Record<string, string>)[detail.userSummary.lifecycleStatus] ?? detail.userSummary.lifecycleStatus : "暂无"} />
                <InfoCard label="学生认证" value={detail.userSummary ? campusAccessStatusLabel(detail.userSummary.campusAccessStatus) : statusText} />
                <InfoCard label="校园资料" value={detail.userSummary ? [detail.userSummary.profile.college, detail.userSummary.profile.major, detail.userSummary.profile.year].filter(Boolean).join(" · ") || "未填写" : "未填写"} />
                <InfoCard label="当前治理状态" value={statusText} />
              </div>
              {detail.userSummary?.profile.bio ? <p className="mt-3 whitespace-pre-wrap rounded-[12px] bg-secondary/45 p-3 text-sm leading-6 text-muted-foreground">{detail.userSummary.profile.bio}</p> : null}
            </section>
            {detail.userSummary ? (
              <section>
                <h3 className="text-sm font-semibold">内容、成长与社交</h3>
                <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <InfoCard label="帖子 / 评论" value={`${detail.userSummary.counts.posts} / ${detail.userSummary.counts.comments}`} />
                  <InfoCard label="有效徽章" value={`${detail.userSummary.counts.activeBadges} 枚`} />
                  <InfoCard label="圈子" value={`创建 ${detail.userSummary.counts.circlesOwned} · 加入 ${detail.userSummary.counts.circleMemberships}`} />
                  <InfoCard label="关注关系" value={`粉丝 ${detail.userSummary.counts.followers} · 关注 ${detail.userSummary.counts.following}`} />
                  <InfoCard label="有效会话" value={`${detail.userSummary.counts.activeSessions} 个登录会话`} />
                  <InfoCard label="关联案件" value={detail.relatedCaseId ? "已有治理案件" : "暂无治理案件"} />
                </div>
              </section>
            ) : null}
          </div>
        ) : null}

        {tab === "identity" ? (
          claims.length ? (
            <div className="space-y-2">
              {claims.map((claim) => (
                <div
                  key={claim.id}
                  className="rounded-[12px] bg-secondary/60 px-3 py-3 text-sm"
                >
                  <strong>{identityClaimTypeLabel(claim.type)}</strong>
                  <span className="ml-2 text-xs text-muted-foreground">
                    {identityClaimStatusLabel(claim.status)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <EmptyText>该用户暂无身份认证记录。</EmptyText>
          )
        ) : null}

        {tab === "content" ? (
          <div className="grid gap-3">
            <p className="text-xs leading-5 text-muted-foreground">
              这里直接列出该用户发布的内容，点开就能预览全文与图片；需要处置时从预览里进入内容审核或举报案件。
            </p>
            {userPosts.isLoading ? (
              <LoaderCircle className="mx-auto my-8 size-5 animate-spin" />
            ) : userPosts.data?.items.length ? (
              <>
                <div className="grid gap-2">
                  {userPosts.data.items.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className="tap-feedback min-h-14 w-full rounded-[12px] border border-border/70 bg-card px-3 py-2.5 text-left hover:border-primary/40"
                      onClick={() => setSelectedPost(item)}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={cn(
                                "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                                adminPostTypeColor(item.type),
                              )}
                            >
                              {adminPostTypeLabel(item.type)}
                            </span>
                            <AdminPill tone={postStatusTone(item)}>
                              {postStatusLabel(item)}
                            </AdminPill>
                            {item.anonymous ? (
                              <AdminPill tone="info">匿名</AdminPill>
                            ) : null}
                            {item.activeActionTypes.length ? (
                              <AdminPill tone="danger">有生效处置</AdminPill>
                            ) : null}
                          </div>
                          <strong className="mt-1.5 block truncate text-sm">
                            {item.title || "无标题"}
                          </strong>
                          <p className="mt-0.5 line-clamp-2 text-xs leading-5 text-muted-foreground">
                            {postPreviewText(item) || "（无正文）"}
                          </p>
                        </div>
                        {item.counts.media ? (
                          <span className="mt-1 inline-flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground">
                            <ImageIcon className="size-3.5" />
                            {item.counts.media}
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
                        <span>{timeText(item.createdAt)}</span>
                        {item.circleName ? <span>{item.circleName}</span> : null}
                        <span>
                          赞 {item.counts.likes} · 评论 {item.counts.comments}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
                {userPosts.data.nextOffset !== null ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11"
                    disabled={userPosts.isFetching}
                    onClick={() => setPostOffset(userPosts.data?.nextOffset ?? 0)}
                  >
                    加载更多
                  </Button>
                ) : null}
              </>
            ) : (
              <EmptyText>该用户还没有发布过内容。</EmptyText>
            )}
          </div>
        ) : null}

        {tab === "cases" ? (
          <div>
            <InfoCard
              label="当前关联案件"
              value={detail.relatedCaseId ?? "暂无"}
            />
            <p className="mt-3 text-xs leading-5 text-muted-foreground">
              举报处理包含负责人、优先级和案件时间线；批量操作只用于领取或分配。
            </p>
          </div>
        ) : null}

        {tab === "penalties" ? (
          detail.actionHistory.length ? (
            <div className="divide-y divide-border/60 rounded-[12px] border border-border/70">
              {detail.actionHistory.map((action) => (
                <div key={action.id} className="p-3">
                  <strong className="text-sm">
                    {moderationActionLabels[
                      action.actionType as ModerationActionType
                    ] ?? action.actionType}
                  </strong>
                  <span className="ml-2 text-xs text-muted-foreground">
                    {action.status}
                  </span>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    {action.userMessage}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <EmptyText>该用户暂无处罚或申诉关联记录。</EmptyText>
          )
        ) : null}

        {tab === "security" ? (
          isOwner ? (
            <div>
              <p className="text-sm leading-6 text-muted-foreground">
                登录时已完成 MFA，这里点一次就能执行；操作原因会自动写入审计记录，不需要手写。
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  disabled={securityMutation.isPending}
                  onClick={() => setPendingSecurityAction("force_logout")}
                >
                  强制退出全部会话
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  className="min-h-11"
                  disabled={securityMutation.isPending}
                  onClick={() =>
                    setPendingSecurityAction("force_password_reset")
                  }
                >
                  强制修改密码
                </Button>
              </div>
              {securityNotice ? (
                <p role="status" className="mt-3 text-sm text-primary">
                  {securityNotice}
                </p>
              ) : null}
            </div>
          ) : (
            <EmptyText>账号安全高风险操作仅限创始人。</EmptyText>
          )
        ) : null}

        {tab === "conversations" ? (
          !isOwner ? (
            <EmptyText>
              审核员只能在消息举报案件中查看被举报消息前后各 3 条必要上下文。
            </EmptyText>
          ) : privacyGrant ? (
            <div className="grid gap-4 lg:grid-cols-[240px_minmax(0,1fr)]">
              <div className="space-y-2">
                <p className="text-xs text-muted-foreground">
                  授权至 {timeText(privacyGrant.expiresAt)}
                </p>
                {conversations.isLoading ? (
                  <LoaderCircle className="mx-auto my-6 size-5 animate-spin" />
                ) : conversations.data?.length ? (
                  conversations.data.map((conversation) => (
                    <button
                      key={conversation.id}
                      type="button"
                      className={cn(
                        "min-h-12 w-full rounded-[11px] border px-3 py-2 text-left",
                        selectedConversationId === conversation.id
                          ? "border-primary bg-primary/10"
                          : "border-border",
                      )}
                      onClick={() => {
                        setSelectedConversationId(conversation.id);
                        setMessages([]);
                        setNextCursor(null);
                        loadMessages.mutate({ conversationId: conversation.id });
                      }}
                    >
                      <strong className="block truncate text-sm">
                        {conversation.title}
                      </strong>
                      <span className="text-[11px] text-muted-foreground">
                        {conversation.messageCount} 条 · {timeText(conversation.lastActivityAt)}
                      </span>
                    </button>
                  ))
                ) : (
                  <EmptyText>该用户暂无会话。</EmptyText>
                )}
              </div>
              <div className="min-h-52 rounded-[12px] bg-secondary/35 p-3">
                {loadMessages.isPending && !messages.length ? (
                  <LoaderCircle className="mx-auto my-10 size-5 animate-spin" />
                ) : messages.length ? (
                  <div className="space-y-2">
                    {messages.map((message) => (
                      <div key={message.id} className="rounded-[10px] bg-card p-3 text-sm">
                        <div className="flex justify-between gap-3 text-xs text-muted-foreground">
                          <strong>{message.sender.nickname}</strong>
                          <span>{timeText(message.createdAt)}</span>
                        </div>
                        <p className="mt-2 whitespace-pre-wrap break-words leading-6">
                          {message.status === "retained"
                            ? message.body || `[${message.kind}]`
                            : message.status === "recalled"
                              ? "该消息已撤回"
                              : "该消息已删除"}
                        </p>
                      </div>
                    ))}
                    {nextCursor ? (
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-11 w-full"
                        disabled={loadMessages.isPending}
                        onClick={() =>
                          loadMessages.mutate({
                            conversationId: selectedConversationId,
                            cursor: nextCursor,
                          })
                        }
                      >
                        加载更早消息
                      </Button>
                    ) : null}
                  </div>
                ) : (
                  <EmptyText>选择会话后查看消息。每次打开和翻页都会记录审计。</EmptyText>
                )}
              </div>
            </div>
          ) : (
            <div className="max-w-xl">
              <p className="text-sm leading-6 text-muted-foreground">
                后台登录时已经完成身份与 MFA 验证，这里只需点选访问用途即可，不再重复确认。授权仅作用于当前用户 10 分钟，打开会话都会记录审计。
              </p>
              <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label="访问用途">
                {PRIVACY_REASON_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    role="radio"
                    aria-checked={privacyReason === preset}
                    className={cn(
                      "min-h-9 rounded-full border px-3 text-xs",
                      privacyReason === preset
                        ? "border-primary bg-primary/10 font-semibold text-primary"
                        : "border-border text-muted-foreground hover:bg-secondary",
                    )}
                    onClick={() => setPrivacyReason(preset)}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <Textarea
                className="mt-3 min-h-16"
                value={privacyNote}
                placeholder="补充说明（可选，例如工单号或举报编号）"
                onChange={(event) => setPrivacyNote(event.target.value)}
              />
              <Button
                type="button"
                className="mt-3 min-h-11"
                disabled={privacyReason.trim().length < 10 || grantMutation.isPending}
                onClick={() =>
                  grantMutation.mutate(
                    `${privacyReason.trim()}${
                      privacyNote.trim() ? `：${privacyNote.trim()}` : ""
                    }`,
                  )
                }
              >
                一键查看聊天记录
              </Button>
              {privacyNotice ? (
                <p role="status" className="mt-3 text-sm text-primary">
                  {privacyNotice}
                </p>
              ) : null}
            </div>
          )
        ) : null}
      </div>
      <MockDialog
        open={Boolean(pendingSecurityAction)}
        variant="confirm"
        title={
          pendingSecurityAction === "force_password_reset"
            ? "确认要求用户修改密码？"
            : "确认强制退出全部会话？"
        }
        description="该操作会立即使用户现有登录状态失效，并写入不可省略的后台审计记录。"
        onClose={() => setPendingSecurityAction(null)}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => setPendingSecurityAction(null)}
            >
              取消
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={
                !pendingSecurityAction ||
                securityReason.trim().length < 10 ||
                securityMutation.isPending
              }
              onClick={() => {
                if (pendingSecurityAction) {
                  securityMutation.mutate(pendingSecurityAction);
                }
              }}
            >
              确认执行
            </Button>
          </>
        }
      >
        <p className="rounded-[10px] bg-secondary/55 p-3 text-sm leading-6 text-muted-foreground">
          操作原因：{securityReason.trim()}
        </p>
      </MockDialog>
      <AdminDrawer
        open={Boolean(selectedPost)}
        title={selectedPost?.title || "无标题内容"}
        description={
          selectedPost
            ? `${adminPostTypeLabel(selectedPost.type)} · ${timeText(selectedPost.createdAt)}`
            : undefined
        }
        onClose={() => setSelectedPost(null)}
        footer={
          selectedPost ? (
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline" className="min-h-11">
                <a href={`/admin?section=content&q=${selectedPost.id}`}>
                  在内容审核中打开
                </a>
              </Button>
              {selectedPost.openCaseId ? (
                <Button asChild variant="outline" className="min-h-11">
                  <a
                    href={`/admin?section=cases&case=${selectedPost.openCaseId}&deepLink=1`}
                  >
                    查看举报案件
                  </a>
                </Button>
              ) : null}
            </div>
          ) : null
        }
      >
        {selectedPost ? (
          <div className="grid gap-4">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                  adminPostTypeColor(selectedPost.type),
                )}
              >
                {adminPostTypeLabel(selectedPost.type)}
              </span>
              <AdminPill tone={postStatusTone(selectedPost)}>
                {postStatusLabel(selectedPost)}
              </AdminPill>
              <AdminPill tone="neutral">
                {adminVisibilityLabel(selectedPost.visibility)}
              </AdminPill>
              {selectedPost.anonymous ? (
                <AdminPill tone="info">匿名发布</AdminPill>
              ) : null}
              {selectedPost.circleName ? (
                <AdminPill tone="neutral">{selectedPost.circleName}</AdminPill>
              ) : null}
              {selectedPost.riskLevel !== "LOW" ? (
                <AdminPill tone="warning">风险 {selectedPost.riskLevel}</AdminPill>
              ) : null}
            </div>
            {selectedPost.title ? (
              <h3 className="text-[15px] font-bold leading-6">
                {selectedPost.title}
              </h3>
            ) : null}
            <p className="whitespace-pre-wrap break-words text-sm leading-7">
              {postPreviewText(selectedPost) || "（这条内容没有正文）"}
            </p>
            {selectedPost.media.length ? (
              <div className="grid grid-cols-2 gap-2">
                {selectedPost.media.map((media) => (
                  <Image
                    key={media.id}
                    src={mediaImageSrc(media.url, "thumb") ?? ""}
                    alt="内容图片"
                    width={media.width ?? 480}
                    height={media.height ?? 360}
                    unoptimized
                    className="h-auto w-full rounded-[10px] border border-border/60 object-cover"
                  />
                ))}
              </div>
            ) : null}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <InfoCard label="点赞" value={`${selectedPost.counts.likes}`} />
              <InfoCard label="评论" value={`${selectedPost.counts.comments}`} />
              <InfoCard label="图片" value={`${selectedPost.counts.media}`} />
              <InfoCard label="发布时间" value={timeText(selectedPost.createdAt)} />
              <InfoCard
                label="治理动作"
                value={
                  selectedPost.activeActionTypes.length
                    ? selectedPost.activeActionTypes.join("、")
                    : "无"
                }
              />
              <InfoCard
                label="关联案件"
                value={selectedPost.openCaseId ? "有进行中案件" : "无"}
              />
            </div>
          </div>
        ) : null}
      </AdminDrawer>
    </section>
  );
}

function InfoCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[12px] bg-secondary/55 p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <strong className="mt-1 block break-words text-sm">{value}</strong>
    </div>
  );
}

function EmptyText({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-[12px] bg-secondary/45 p-4 text-sm leading-6 text-muted-foreground">
      {children}
    </p>
  );
}
