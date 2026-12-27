"use client";

import { ExternalLink, ImageIcon, MessageSquareText, ShieldAlert, UserRound } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import type { ModerationReviewContextViewModel } from "@/lib/moderation-review-context";
import { moderationReasonLabels } from "@/lib/moderation";
import { cn, formatRelativeTime } from "@/lib/utils";

function riskTone(level: "LOW" | "MEDIUM" | "HIGH") {
  if (level === "HIGH") return "border-destructive/35 bg-destructive/5 text-destructive";
  if (level === "MEDIUM") return "border-amber-400/40 bg-amber-500/5 text-amber-800 dark:text-amber-200";
  return "border-emerald-400/35 bg-emerald-500/5 text-emerald-800 dark:text-emerald-200";
}

function reasonLabel(code: string) {
  return moderationReasonLabels[code as keyof typeof moderationReasonLabels] ?? code;
}

export function AdminModerationReviewContext({
  context,
}: {
  context: ModerationReviewContextViewModel;
}) {
  const target = context.target;
  return (
    <section className="grid gap-4 rounded-[16px] border border-border/70 bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold text-primary">完整审核上下文</p>
          <h3 className="mt-1 font-semibold">{target.title}</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            当前状态与自动风险历史分开显示；人工结论不会删除原始风险证据。
          </p>
        </div>
        <Badge variant="outline" className={riskTone(target.riskLevel)}>
          当前风险 {target.riskLevel} · {target.riskScore}
        </Badge>
      </div>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_260px]">
        <div className="rounded-[12px] border border-border/70 bg-secondary/20 p-3.5">
          <p className="text-xs font-bold text-muted-foreground">
            {target.targetType === "post" ? "帖子正文" : "目标评论"}
          </p>
          <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6">
            {target.body || "当前对象没有文字内容。"}
          </p>
          {context.parentPost ? (
            <div className="mt-3 border-t border-border/60 pt-3">
              <p className="text-xs font-bold text-muted-foreground">所属帖子全文</p>
              <p className="mt-1 text-sm font-semibold">
                {context.parentPost.title || "未设置标题"}
              </p>
              <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-muted-foreground">
                {context.parentPost.body || "该帖子没有正文。"}
              </p>
            </div>
          ) : null}
        </div>
        <div className="rounded-[12px] border border-border/70 p-3.5 text-sm">
          <div className="flex items-center gap-2 font-semibold">
            <UserRound className="size-4 text-primary" />
            作者基本信息
          </div>
          <dl className="mt-3 grid gap-2 text-xs">
            <div className="flex justify-between gap-3"><dt className="text-muted-foreground">昵称</dt><dd className="text-right font-medium">{target.author.nickname}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-muted-foreground">用户名</dt><dd className="text-right font-medium">@{target.author.handle}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-muted-foreground">校园身份</dt><dd className="text-right font-medium">{target.author.campusAccessStatus}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-muted-foreground">账号状态</dt><dd className="text-right font-medium">{target.author.lifecycleStatus}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-muted-foreground">当前有效限制</dt><dd className="text-right font-medium">{context.authorGovernance.activeRestrictionCount}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-muted-foreground">历史治理案件</dt><dd className="text-right font-medium">{context.authorGovernance.priorCaseCount}</dd></div>
          </dl>
        </div>
      </div>

      <div className="rounded-[12px] border border-border/70 p-3.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-semibold">
            <ImageIcon className="size-4 text-primary" />
            内容媒体
          </div>
          <span className="text-xs text-muted-foreground">{context.media.length} 项</span>
        </div>
        {context.media.length ? (
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
            {context.media.map((media) => (
              <a
                key={`${media.ownerType}:${media.ownerId}:${media.id}`}
                href={media.detailUrl ?? media.thumbnailUrl ?? undefined}
                target="_blank"
                rel="noreferrer"
                className="group relative aspect-square overflow-hidden rounded-[10px] border border-border bg-secondary"
                aria-label="按需查看原尺寸媒体"
              >
                {media.thumbnailUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={media.thumbnailUrl}
                    alt="审核内容媒体缩略图"
                    loading="lazy"
                    className="size-full object-cover"
                  />
                ) : (
                  <span className="grid size-full place-items-center text-xs text-muted-foreground">媒体不可预览</span>
                )}
                <span className="absolute bottom-1.5 right-1.5 grid size-7 place-items-center rounded-full bg-black/65 text-white opacity-90">
                  <ExternalLink className="size-3.5" />
                </span>
              </a>
            ))}
          </div>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">当前内容没有已完成安全处理的媒体。</p>
        )}
      </div>

      <div className="rounded-[12px] border border-border/70 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-semibold">
            <MessageSquareText className="size-4 text-primary" />
            相关评论上下文
          </div>
          <span className="text-xs text-muted-foreground">
            已展示 {context.comments.items.length} / {context.comments.total}
          </span>
        </div>
        {context.comments.items.length ? (
          <div className="mt-3 max-h-[520px] space-y-2 overflow-y-auto overscroll-contain pr-1">
            {context.comments.items.map((comment) => (
              <article
                key={comment.id}
                className={cn(
                  "rounded-[10px] border px-3 py-2.5 text-sm",
                  comment.isReviewTarget
                    ? "border-primary/40 bg-primary/5"
                    : "border-border/70 bg-secondary/15",
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold">
                    {comment.author.nickname} <span className="font-normal text-muted-foreground">@{comment.author.handle}</span>
                  </span>
                  <span className="text-muted-foreground">{formatRelativeTime(comment.createdAt)}</span>
                </div>
                <p className="mt-1.5 whitespace-pre-wrap break-words leading-6">{comment.body || "空评论"}</p>
                <div className="mt-2 flex flex-wrap gap-1.5 text-[10px] text-muted-foreground">
                  {comment.isReviewTarget ? <Badge variant="secondary">当前审核对象</Badge> : null}
                  <span>{comment.parentId ? "回复" : "一级评论"}</span>
                  <span>审核：{comment.auditStatus}</span>
                  <span>展示：{comment.moderationVisibility}</span>
                  <span>风险：{comment.riskLevel}</span>
                  {comment.deletedAt ? <span>已删除</span> : null}
                </div>
                {comment.media.length ? (
                  <div className="mt-2 flex gap-2 overflow-x-auto">
                    {comment.media.map((media) => (
                      <a key={media.id} href={media.detailUrl ?? media.thumbnailUrl ?? undefined} target="_blank" rel="noreferrer" className="block size-16 shrink-0 overflow-hidden rounded-[8px] border border-border bg-secondary">
                        {media.thumbnailUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={media.thumbnailUrl} alt="评论媒体" loading="lazy" className="size-full object-cover" />
                        ) : null}
                      </a>
                    ))}
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">该帖子当前没有评论。</p>
        )}
        {context.comments.truncated ? (
          <p className="mt-3 rounded-[9px] bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
            评论超过单次安全加载上限，当前展示最早 200 条；请通过对象 ID 检索后继续核查后续评论。
          </p>
        ) : null}
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <div className="rounded-[12px] border border-border/70 p-3.5">
          <div className="flex items-center gap-2 font-semibold">
            <ShieldAlert className="size-4 text-primary" />
            自动风险信号
          </div>
          {context.automatedRiskHistory.length ? (
            <div className="mt-3 space-y-2">
              {context.automatedRiskHistory.map((risk) => (
                <div key={risk.id} className={cn("rounded-[9px] border px-3 py-2 text-xs", riskTone(risk.riskLevel))}>
                  <div className="flex justify-between gap-3 font-semibold"><span>{risk.riskLevel} · {risk.riskScore}</span><span>{formatRelativeTime(risk.createdAt)}</span></div>
                  <p className="mt-1 leading-5">{risk.reasonCodes.map(reasonLabel).join("、") || "未记录命中规则"}</p>
                  <p className="mt-1 opacity-75">规则引擎：{risk.evaluator} · 版本证据保留</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">没有自动风险命中记录。</p>
          )}
        </div>
        <div className="rounded-[12px] border border-border/70 p-3.5">
          <p className="font-semibold">举报与历史处置</p>
          <p className="mt-1 text-xs text-muted-foreground">举报只作为线索；删除内容与限制账号是两个独立动作。</p>
          <div className="mt-3 space-y-2 text-xs">
            {context.reports.map((report) => (
              <div key={report.id} className="rounded-[9px] bg-secondary/35 px-3 py-2">
                <p className="font-semibold">{report.reason}</p>
                <p className="mt-1 whitespace-pre-wrap leading-5 text-muted-foreground">{report.detail || "未填写补充说明"}</p>
              </div>
            ))}
            {context.authorGovernance.recentActions.map((action) => (
              <div key={action.id} className="flex justify-between gap-3 rounded-[9px] bg-secondary/35 px-3 py-2">
                <span>{action.actionType} · {action.status}</span>
                <span className="text-muted-foreground">{formatRelativeTime(action.createdAt)}</span>
              </div>
            ))}
            {!context.reports.length && !context.authorGovernance.recentActions.length ? (
              <p className="text-sm text-muted-foreground">没有相关举报或历史处置。</p>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
