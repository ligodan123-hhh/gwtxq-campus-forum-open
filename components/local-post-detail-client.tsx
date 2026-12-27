"use client";

import Link from "next/link";
import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowLeft,
  BadgeCheck,
  CalendarClock,
  CheckCircle2,
  Flag,
  Handshake,
  Heart,
  ImagePlus,
  Mail,
  MessageCircle,
  MoreHorizontal,
  PackageCheck,
  Star,
  ShieldCheck,
  Sparkles,
  Trash2,
  UsersRound,
} from "lucide-react";

import { PostDetailClient } from "@/components/post-detail-client";
import { MediaGallery } from "@/components/media-gallery";
import { PostCommentThread } from "@/components/post-comment-thread";
import { PostDetailActions } from "@/components/post-detail-actions";
import { MockDialog } from "@/components/mock-dialog";
import { MockSheet } from "@/components/mock-sheet";
import { MarketPricing } from "@/components/market-pricing";
import { ReportFlow } from "@/components/report-flow";
import { getProfileHref, ProfileAvatarLink } from "@/components/profile-avatar-link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useMockStore } from "@/hooks/use-mock-store";
import { getCurrentUserId } from "@/lib/mock-data";
import {
  getFunctionPostStatus,
  getAvailableFunctionActions,
  getErrandAssignment,
  getLostFoundCases,
  getMarketTransaction,
  getPostItemByDetailId,
  getProfileById,
  getViewerCapabilities,
  isExpired,
  isPostDeleted,
  type ExpirableStatus,
  type MockFunctionPost,
  type MockWorkflowRecord,
} from "@/lib/mock-store";
import { safeNavigateBack } from "@/lib/navigation";
import { cn } from "@/lib/utils";
import {
  getAvailableWorkflowActions,
  type WorkflowActionName,
  type WorkflowRole,
} from "@/lib/workflow-state-machine";
import { getWorkflowStageLabel, workflowActionPresentation } from "@/lib/workflow-view-model";
import { buildMarketPricing } from "@/lib/market-pricing";

const featureTitle = {
  market: "二手商品详情",
  errand: "跑腿任务详情",
  skills: "技能服务详情",
  buddy: "搭子活动详情",
  lost: "失物招领详情",
  treehole: "树洞详情",
};

function dataText(value: unknown, fallback = "待补充") {
  return typeof value === "string" && value.trim() ? value : fallback;
}

function dataNumber(value: unknown, fallback = 0) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function toPostDetail(item: ReturnType<typeof getPostItemByDetailId>) {
  if (!item) return null;

  const anonymous = item.anonymous || item.featureType === "treehole";

  return {
    id: item.detailId,
    kind: item.kind,
    title: item.title,
    excerpt: item.excerpt,
    content: item.excerpt,
    author: {
      id: anonymous ? "anonymous" : item.authorId,
      name: anonymous ? "匿名同学" : item.authorName,
      initials: anonymous ? "匿" : item.authorInitials,
      campus: item.campus,
      verifiedLabel: anonymous ? "匿名发布" : "广外同学认证",
    },
    source: item.source,
    circleName: item.sourceType === "circle" ? item.source : undefined,
    circleSlug: item.sourceSlug,
    tags: item.tags,
    likes: item.stats.likes,
    commentsCount: item.stats.comments,
    saves: item.stats.saves,
    mediaType: item.mediaType,
    mediaPlaceholder: item.mediaPlaceholder,
    mediaAssetIds: item.mediaAssetIds,
    createdAt: item.createdAt,
    visualTone: item.visualTone,
    comments: [],
    publishing: item.contentDisclosure
      ? {
          contentDisclosure: item.contentDisclosure,
          sourceNote: item.sourceNote,
        }
      : undefined,
  };
}

function HeroMedia({ item }: { item: MockFunctionPost }) {
  if (item.mediaAssetIds?.length) {
    return <MediaGallery assetIds={item.mediaAssetIds} />;
  }
  return (
    <div className="theme-panel flex aspect-[16/10] w-full items-center justify-center rounded-[24px] bg-gradient-to-br from-primary/12 via-background to-secondary/70 p-5 text-center">
      <div className="grid justify-items-center gap-2 text-sm text-muted-foreground">
        <span className="flex size-12 items-center justify-center rounded-full bg-background/82 text-primary shadow-sm">
          <ImagePlus className="size-6" />
        </span>
        <span className="font-semibold text-foreground">图片占位</span>
        <span>{item.mediaPlaceholder}</span>
      </div>
    </div>
  );
}

function FieldGrid({ fields }: { fields: { label: string; value: string | number; highlight?: boolean }[] }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {fields.map((field) => (
        <div key={field.label} className="theme-panel min-w-0 rounded-[18px] p-3">
          <p className="text-xs text-muted-foreground">{field.label}</p>
          <p className={cn("mt-1 truncate text-sm font-black", field.highlight && "text-primary")}>{field.value}</p>
        </div>
      ))}
    </div>
  );
}

function FeatureHeader({ item, status, onBack, onMore }: { item: MockFunctionPost; status: ExpirableStatus; onBack: () => void; onMore: () => void }) {
  return (
    <header className="sticky top-0 z-40 -mx-1 flex min-h-12 items-center justify-between border-b border-border/55 bg-background/92 px-2 backdrop-blur-xl lg:static lg:mx-0 lg:rounded-[16px] lg:border lg:bg-card/72">
      <Button type="button" variant="ghost" size="sm" className="min-h-11 rounded-[12px]" onClick={onBack}>
          <ArrowLeft className="size-4" />
          返回
      </Button>
      <span className="truncate text-sm font-semibold lg:hidden">{featureTitle[item.featureType]}</span>
      <div className="flex items-center gap-1">
        <Badge variant={status === "active" || status === "待接单" || status === "寻找中" || status === "待认领" ? "secondary" : "outline"}>
          {status === "active" ? "展示中" : status}
        </Badge>
        <Button type="button" variant="ghost" size="icon" aria-label="帖子更多操作" className="size-11 rounded-[12px]" onClick={onMore}>
          <MoreHorizontal className="size-5" />
        </Button>
      </div>
    </header>
  );
}

function LocalFunctionDetail({ item }: { item: MockFunctionPost }) {
  const router = useRouter();
  const pathname = usePathname();
  const {
    state,
    acceptErrandTask,
    createOrOpenConversation,
    sendMessage,
    requestMarketPurchase,
    acceptMarketPurchase,
    confirmMarketHandoff,
    confirmMarketReceipt,
    cancelMarketPurchase,
    submitSkillBooking,
    joinBuddyMatch,
    actOnMockWorkflow,
    submitLostFoundClue,
    submitLostFoundCase,
    acceptLostFoundCase,
    markLostFoundHandoff,
    completeLostFoundCase,
    updateLostFoundStatus,
    updateFunctionPostStatus,
    addReportRecord,
    hugTreehole,
    deletePost,
    submitWorkflowReview,
  } = useMockStore();
  const [notice, setNotice] = useState("");
  const [moreOpen, setMoreOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [confirm, setConfirm] = useState<{
    title: string;
    description: string;
    action: () => void;
    destructive?: boolean;
  } | null>(null);
  const [lostCaseDraft, setLostCaseDraft] = useState("");
  const [lostCaseOpen, setLostCaseOpen] = useState(false);
  const [skillBookingOpen, setSkillBookingOpen] = useState(false);
  const [preferredTime, setPreferredTime] = useState("");
  const [bookingNote, setBookingNote] = useState("");
  const [workflowReason, setWorkflowReason] = useState<{
    workflow: MockWorkflowRecord;
    action: Extract<WorkflowActionName, "cancel" | "leave">;
    label: string;
  } | null>(null);
  const [workflowReasonText, setWorkflowReasonText] = useState("");
  const [thankDraft, setThankDraft] = useState("");
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewText, setReviewText] = useState("");
  const status = getFunctionPostStatus(state, item);
  const viewerId = getCurrentUserId();
  const capabilities = getViewerCapabilities(state, item, viewerId);
  const own = capabilities.isOwner || item.authorId === "me";
  const data = item.functionData ?? {};
  const marketTransaction = getMarketTransaction(state, item.detailId);
  const errandAssignment = getErrandAssignment(state, item.detailId);
  const lostCases = getLostFoundCases(state, item.detailId);
  const availableActions = getAvailableFunctionActions(state, item, viewerId);
  const canEdit = item.featureType === "market" || item.featureType === "errand" || item.featureType === "lost"
    ? availableActions.has("edit")
    : own;

  function setMarketStatus(nextStatus: Extract<ExpirableStatus, "已售出" | "已下架">) {
    updateFunctionPostStatus(item.detailId, nextStatus);
    setNotice(nextStatus === "已售出" ? "已标记售出，内容不再进入活跃推荐。" : "已下架，内容不再进入活跃推荐。");
  }

  function confirmDanger(title: string, description: string, action: () => void) {
    setConfirm({ title, description, action, destructive: true });
  }

  function confirmWorkflow(title: string, description: string, action: () => void) {
    setConfirm({ title, description, action, destructive: false });
  }

  function sendFixedContact(text: string) {
    const existing = state.conversations.find((conversation) => conversation.tab === "dm" && conversation.targetId === item.authorId);
    const conversationId = createOrOpenConversation(item.authorId);
    if (!existing?.messages.some((message) => message.text === text)) sendMessage(conversationId, text);
    router.push(`/messages?mode=chat&type=dm&user=${encodeURIComponent(item.authorId)}`);
  }

  function workflowRole(workflow: MockWorkflowRecord): WorkflowRole {
    return workflow.ownerId === viewerId ? "owner" : "participant";
  }

  function runWorkflowAction(
    workflow: MockWorkflowRecord,
    action: WorkflowActionName,
    reason = "",
  ) {
    const presentation = workflowActionPresentation(
      { entityType: workflow.entityType, stage: workflow.stage, viewer: { role: workflowRole(workflow) } },
      action,
    );
    actOnMockWorkflow(workflow.id, action, reason);
    setNotice(`${presentation.label}已记录，任务中心和协作聊天会同步更新。`);
  }

  function requestWorkflowAction(workflow: MockWorkflowRecord, action: WorkflowActionName) {
    const presentation = workflowActionPresentation(
      { entityType: workflow.entityType, stage: workflow.stage, viewer: { role: workflowRole(workflow) } },
      action,
    );
    if (action === "cancel" || action === "leave") {
      setWorkflowReason({ workflow, action, label: presentation.label });
      setWorkflowReasonText("");
      return;
    }
    const dangerous = ["reject", "decline"].includes(action);
    const request = dangerous ? confirmDanger : confirmWorkflow;
    request(`${presentation.label}？`, presentation.description, () =>
      runWorkflowAction(workflow, action),
    );
  }

  function workflowActionButton(
    workflow: MockWorkflowRecord,
    action: WorkflowActionName,
    className = "",
  ) {
    const presentation = workflowActionPresentation(
      { entityType: workflow.entityType, stage: workflow.stage, viewer: { role: workflowRole(workflow) } },
      action,
    );
    return (
      <Button
        key={`${workflow.id}-${action}`}
        type="button"
        variant={presentation.tone === "danger" ? "outline" : presentation.tone === "secondary" ? "outline" : "default"}
        className={cn("min-h-11 rounded-[13px]", presentation.tone === "danger" && "text-destructive", className)}
        onClick={() => requestWorkflowAction(workflow, action)}
      >
        {presentation.label}
      </Button>
    );
  }

  function renderMarket() {
    return (
      <>
        <MarketPricing
          pricing={buildMarketPricing(data.price, data.originalPrice)}
          className="rounded-[16px] bg-primary/8 px-3.5 py-3"
        />
        <FieldGrid
          fields={[
            { label: "分类", value: dataText(data.category, "未填写") },
            { label: "成色", value: dataText(data.condition, "未填写") },
            { label: "交易地点", value: dataText(data.location, "校内公共区域") },
          ]}
        />
        {own ? (
          <div className="grid gap-2">
            <p className="rounded-[14px] bg-secondary/40 p-3 text-sm leading-6 text-muted-foreground">咨询会直接进入私信。展示状态由你在内容管理更新，协作事项在任务中心处理，平台不介入付款或交付。</p>
            <div className="grid grid-cols-2 gap-2"><Button variant="outline" className="rounded-full" onClick={() => router.push("/creator-center")}>管理内容</Button><Button variant="destructive" className="rounded-full" disabled={status === "已下架"} onClick={() => confirmDanger("下架商品", "下架后不会在大厅和二手功能圈展示。", () => setMarketStatus("已下架"))}>下架</Button></div>
          </div>
        ) : (
          <div className="grid gap-2">
            <Button className="rounded-full" onClick={() => {
              requestMarketPurchase(item.detailId);
              sendFixedContact(`你好，我对「${item.title}」感兴趣，请问还在吗？如果方便，我们可以约校内公共区域当面沟通。`);
            }}><Mail className="size-4" />感兴趣，联系卖家</Button>
            <p className="rounded-[14px] bg-secondary/40 p-3 text-xs leading-5 text-muted-foreground">平台不提供支付、担保或验货服务。建议在校内公共区域当面沟通和交付。</p>
          </div>
        )}
      </>
    );
  }

  function renderErrand() {
    const workflows = state.workflows
      .filter(
        (workflow) =>
          workflow.entityType === "errand" &&
          workflow.entityId === item.detailId &&
          (workflow.ownerId === viewerId || workflow.participantId === viewerId),
      )
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const workflow = own
      ? workflows.find((record) => record.stage === "request_pending")
        ?? workflows.find((record) => ["active", "awaiting_confirmation"].includes(record.status))
        ?? workflows[0]
      : workflows.find(
          (record) =>
            record.participantId === viewerId &&
            ["pending", "active", "awaiting_confirmation"].includes(record.status),
        ) ?? workflows[0];
    const role = workflow ? workflowRole(workflow) : null;
    const actions = workflow && role
      ? getAvailableWorkflowActions({ type: "errand", stage: workflow.stage, role })
      : [];
    const pendingCount = workflows.filter((record) => record.stage === "request_pending").length;

    return (
      <>
        <FieldGrid
          fields={[
            { label: "互助类别", value: dataText(data.helpType ?? data.category ?? data.taskType, "校园互助") },
            { label: "交接地点", value: dataText(data.location, "校内公共区域"), highlight: true },
            { label: "截止时间", value: dataText(data.deadline, "尽快") },
            { label: "响应时效", value: dataText(data.urgency, "今天") },
            { label: "互助方式", value: dataText(data.reward, "无偿互助") },
          ]}
        />
        {workflow ? (
          <section className="grid gap-3 rounded-[18px] border border-border/70 bg-card p-3.5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-muted-foreground">
                  {own ? `响应管理${pendingCount ? ` · ${pendingCount} 条待处理` : ""}` : "我的响应"}
                </p>
                <p className="mt-1 font-bold">{getWorkflowStageLabel(workflow.stage)}</p>
              </div>
              <Badge variant={actions.length ? "default" : "secondary"}>{actions.length ? "需要处理" : "等待对方"}</Badge>
            </div>
            {actions.length ? <div className="grid grid-cols-2 gap-2">{actions.map((action) => workflowActionButton(workflow, action))}</div> : null}
            <div className="grid grid-cols-2 gap-2">
              {workflow.conversationId ? (
                <Button asChild variant="outline" className="min-h-11 rounded-[13px]"><Link prefetch={false} href={`/messages?mode=chat&conversation=${encodeURIComponent(workflow.conversationId)}&workflow=${encodeURIComponent(workflow.id)}`}><MessageCircle className="size-4" />协作聊天</Link></Button>
              ) : <span />}
              <Button asChild variant="outline" className="min-h-11 rounded-[13px]"><Link prefetch={false} href={`/me/tasks?workflow=${encodeURIComponent(workflow.id)}&from=${encodeURIComponent(pathname)}`}>查看完整流程</Link></Button>
            </div>
          </section>
        ) : own ? (
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" className="rounded-[13px]" onClick={() => setMoreOpen(true)}>管理互助内容</Button>
            <Button asChild variant="outline" className="rounded-[13px]"><Link prefetch={false} href="/me/tasks">响应任务</Link></Button>
          </div>
        ) : (
          <div className="grid gap-2">
            <Button
              type="button"
              className="rounded-full"
              disabled={status !== "待接单"}
              onClick={() => confirmWorkflow("响应这条需求", "响应会先交给发起人确认；接受后才会建立协作聊天。", () => {
                const result = acceptErrandTask(item.detailId);
                if (result?.conversationId) {
                  router.push(`/messages?mode=chat&conversation=${encodeURIComponent(result.conversationId)}`);
                } else if (result) {
                  setNotice("响应已发送，等待发起人接受。");
                }
              })}
            >
              <Handshake className="size-4" />
              {status === "待接单" ? "响应这条需求" : "暂不可响应"}
            </Button>
          </div>
        )}
        <p className="rounded-[14px] bg-secondary/40 p-3 text-xs leading-5 text-muted-foreground">酬谢由双方线下自行约定；平台不收款、不托管、不担保，也不提供赔付。</p>
      </>
    );
  }

  function renderSkills() {
    const workflows = state.workflows
      .filter(
        (workflow) =>
          workflow.entityType === "skills" &&
          workflow.entityId === item.detailId &&
          (workflow.ownerId === viewerId || workflow.participantId === viewerId),
      )
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const workflow = workflows.find((record) =>
      ["pending", "active", "awaiting_confirmation"].includes(record.status),
    ) ?? workflows[0];
    const role = workflow ? workflowRole(workflow) : null;
    const actions = workflow && role
      ? getAvailableWorkflowActions({
          type: "skills",
          stage: workflow.stage,
          role,
        })
      : [];
    const pendingCount = workflows.filter((record) => record.stage === "request_pending").length;

    return (
      <>
        <FieldGrid
          fields={[
            { label: "服务类型", value: dataText(data.serviceType, "技能服务") },
            { label: "价格/方式", value: dataText(data.price, "免费互助"), highlight: true },
            { label: "可约时间", value: dataText(data.availableTime, "课余时间") },
            { label: "发布者", value: item.authorName },
          ]}
        />
        {workflow ? (
          <section className="grid gap-3 rounded-[18px] border border-border/70 bg-card p-3.5">
            <div className="flex min-w-0 items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-muted-foreground">
                  {own ? `预约管理${pendingCount ? ` · ${pendingCount} 条待处理` : ""}` : "我的预约"}
                </p>
                <p className="mt-1 font-bold">{getWorkflowStageLabel(workflow.stage)}</p>
              </div>
              <Badge variant={actions.length ? "default" : "secondary"}>{actions.length ? "需要处理" : "已同步"}</Badge>
            </div>
            {workflow.payload.preferredTime ? (
              <div className="rounded-[14px] bg-secondary/40 px-3 py-2.5 text-sm leading-6">
                <p><span className="text-muted-foreground">期望时间：</span>{workflow.payload.preferredTime}</p>
                {workflow.payload.note ? <p className="mt-1 break-words"><span className="text-muted-foreground">留言：</span>{workflow.payload.note}</p> : null}
              </div>
            ) : null}
            {actions.length ? <div className="grid grid-cols-2 gap-2">{actions.map((action) => workflowActionButton(workflow, action))}</div> : null}
            <div className="grid grid-cols-2 gap-2">
              {workflow.conversationId ? (
                <Button asChild variant="outline" className="min-h-11 rounded-[13px]">
                  <Link prefetch={false} href={`/messages?mode=chat&conversation=${encodeURIComponent(workflow.conversationId)}&workflow=${encodeURIComponent(workflow.id)}`}><MessageCircle className="size-4" />联系对方</Link>
                </Button>
              ) : <span />}
              <Button asChild variant="outline" className="min-h-11 rounded-[13px]"><Link prefetch={false} href={`/me/tasks?workflow=${encodeURIComponent(workflow.id)}&from=${encodeURIComponent(pathname)}`}>查看完整流程</Link></Button>
            </div>
          </section>
        ) : own ? (
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" className="rounded-[13px]" onClick={() => setMoreOpen(true)}>管理服务内容</Button>
            <Button asChild variant="outline" className="rounded-[13px]"><Link prefetch={false} href="/me/tasks">预约任务</Link></Button>
          </div>
        ) : (
          <Button type="button" className="min-h-11 rounded-[13px]" onClick={() => setSkillBookingOpen(true)}><Sparkles className="size-4" />预约并联系</Button>
        )}
      </>
    );
  }

  function renderBuddy() {
    const workflows = state.workflows
      .filter(
        (workflow) =>
          workflow.entityType === "buddy" &&
          workflow.entityId === item.detailId &&
          (workflow.ownerId === viewerId || workflow.participantId === viewerId),
      )
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const workflow = own
      ? workflows.find((record) => record.stage === "request_pending")
        ?? workflows.find((record) => ["joined", "confirmation_pending"].includes(record.stage))
        ?? workflows[0]
      : workflows.find((record) => record.participantId === viewerId && ["pending", "active", "awaiting_confirmation"].includes(record.status)) ?? workflows[0];
    const currentPeople = Math.max(1, dataNumber(data.currentPeople, 1));
    const targetPeople = dataNumber(data.targetPeople, dataNumber(data.target, 2));
    const expired = status === "已过期" || isExpired(dataText(data.expiresAt, ""));
    const role = workflow ? workflowRole(workflow) : null;
    const actions = workflow && role
      ? getAvailableWorkflowActions({ type: "buddy", stage: workflow.stage, role })
      : [];

    return (
      <>
        <FieldGrid
          fields={[
            { label: "类型", value: dataText(data.buddyType, "搭子") },
            { label: "开始时间", value: dataText(data.startsAt ?? data.time, "时间待定") },
            { label: "地点", value: dataText(data.location, "地点待定") },
            { label: "人数", value: `${Math.min(currentPeople, targetPeople)} / ${targetPeople}`, highlight: true },
          ]}
        />
        <div className="rounded-[18px] bg-secondary/35 p-3 text-sm leading-6 text-muted-foreground">
          {dataText(data.budget, "费用由参与者线下自行约定。")}
          <p className="mt-1.5 text-xs">申请通过后才会进入本次搭子小队聊天，不会加入公开圈子群。</p>
        </div>
        {workflow ? (
          <section className="grid gap-3 rounded-[18px] border border-border/70 bg-card p-3.5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-muted-foreground">{own ? "申请与小队进度" : "我的参加状态"}</p>
                <p className="mt-1 font-bold">{getWorkflowStageLabel(workflow.stage)}</p>
              </div>
              <Badge variant={actions.length ? "default" : "secondary"}>{actions.length ? "有下一步" : "等待对方"}</Badge>
            </div>
            {actions.length ? <div className="grid grid-cols-2 gap-2">{actions.map((action) => workflowActionButton(workflow, action))}</div> : null}
            <div className="grid grid-cols-2 gap-2">
              {workflow.conversationId ? (
                <Button asChild variant="outline" className="min-h-11 rounded-[13px]"><Link prefetch={false} href={`/messages?mode=chat&conversation=${encodeURIComponent(workflow.conversationId)}&workflow=${encodeURIComponent(workflow.id)}`}><MessageCircle className="size-4" />小队聊天</Link></Button>
              ) : <span />}
              <Button asChild variant="outline" className="min-h-11 rounded-[13px]"><Link prefetch={false} href={`/me/tasks?workflow=${encodeURIComponent(workflow.id)}&from=${encodeURIComponent(pathname)}`}>查看完整流程</Link></Button>
            </div>
          </section>
        ) : own ? (
          <div className="grid grid-cols-2 gap-2"><Button variant="outline" className="rounded-[13px]" onClick={() => setMoreOpen(true)}>管理搭子内容</Button><Button asChild variant="outline" className="rounded-[13px]"><Link prefetch={false} href="/me/tasks">协作任务</Link></Button></div>
        ) : (
          <Button
            type="button"
            className="min-h-11 rounded-[13px]"
            disabled={currentPeople >= targetPeople || expired}
            onClick={() => confirmWorkflow("申请加入", "发起人接受后，你才会进入本次搭子小队聊天。", () => {
              const result = joinBuddyMatch(item.detailId);
              if (result?.conversationId) {
                router.push(`/messages?mode=chat&conversation=${encodeURIComponent(result.conversationId)}&workflow=${encodeURIComponent(result.workflowId)}`);
              } else if (result) {
                setNotice("申请已发送，等待发起人接受。");
              }
            })}
          >
            <UsersRound className="size-4" />
            {expired ? "已过期" : currentPeople >= targetPeople ? "人数已满" : "申请加入"}
          </Button>
        )}
      </>
    );
  }

  function renderLost() {
    const kind = dataText(data.kind, "lost") === "found" ? "捡到" : "丢失";
    const authorProfile = getProfileById(state, item.authorId);
    const pronoun = authorProfile?.gender === "男" ? "他" : authorProfile?.gender === "女" ? "她" : "他（她）";
    const ownershipLabel = own ? (kind === "捡到" ? "我捡到的" : "我丢失的") : (kind === "捡到" ? `${pronoun}捡到的` : `${pronoun}丢失的`);
    const myCase = lostCases.find((record) => record.participantId === viewerId && record.status !== "rejected" && record.status !== "cancelled");
    const activeCase = lostCases.find((record) => record.status === "accepted" || record.status === "handoff_pending" || record.status === "completed");
    const submittedCase = lostCases.find((record) => record.status === "submitted");

    return (
      <>
        <FieldGrid
          fields={[
            { label: "类型", value: ownershipLabel, highlight: true },
            { label: "状态", value: status },
            { label: "地点", value: dataText(data.location, "地点待补充") },
            { label: "时间", value: dataText(data.happenedAt, "时间待补充") },
          ]}
        />
        {own ? (
          <div className="grid gap-2">
            {submittedCase && !activeCase ? (
              <div className="rounded-[18px] bg-primary/10 p-3 text-sm leading-6">
                <p className="font-semibold text-primary">{submittedCase.kind === "claim" ? "收到私密认领申请" : "收到一条线索"}</p>
                <p className="mt-1 break-words text-muted-foreground">{submittedCase.message}</p>
                <Button className="mt-3 w-full rounded-full" onClick={() => acceptLostFoundCase(submittedCase.id)}>采纳并联系对方</Button>
              </div>
            ) : activeCase?.status === "accepted" && activeCase.kind === "clue" ? (
              <div className="grid gap-2">
                <Input value={thankDraft} onChange={(event) => setThankDraft(event.target.value)} maxLength={100} placeholder="感谢语（可选）" className="h-11 rounded-[14px]" />
                <Button className="rounded-full" onClick={() => confirmDanger("确认已找回", "确认物品已经找回并结束这条信息？", () => completeLostFoundCase(activeCase.id, thankDraft))}>
                  <CheckCircle2 className="size-4" />确认已找回
                </Button>
              </div>
            ) : activeCase?.status === "accepted" && activeCase.kind === "claim" ? (
              <Button className="rounded-full" onClick={() => confirmDanger("确认已交还", "确认已经把物品交给认领同学？", () => markLostFoundHandoff(activeCase.id))}>确认已交还</Button>
            ) : activeCase?.status === "handoff_pending" ? (
              <p className="rounded-[14px] bg-primary/10 p-3 text-center text-sm font-semibold text-primary">已交还，等待认领同学确认领取</p>
            ) : activeCase?.status === "completed" ? (
              <p className="rounded-[14px] bg-primary/10 p-3 text-center text-sm font-semibold text-primary">流程已完成，感谢每一位提供帮助的同学</p>
            ) : (
              <Button
                type="button"
                variant="destructive"
                className="rounded-full"
                disabled={status === "已关闭" || status === "已找回" || status === "已归还"}
                onClick={() => confirmDanger("关闭信息", "关闭后别人不会继续在活跃列表联系你。", () => updateLostFoundStatus(item.detailId, "已关闭"))}
              >
                关闭信息
              </Button>
            )}
            {activeCase ? <Button asChild variant="outline" className="rounded-full"><Link prefetch={false} href={`/messages?mode=chat&type=dm&user=${activeCase.participantId}`}>联系对方</Link></Button> : null}
          </div>
        ) : (
          <div className="grid gap-2">
            <Button className="rounded-full" disabled={status === "已关闭" || status === "已找回" || status === "已归还"} onClick={() => setLostCaseOpen(true)}><MessageCircle className="size-4" />{kind === "捡到" ? "提交认领并联系" : "提交线索并联系"}</Button>
            <p className="rounded-[14px] bg-secondary/40 p-3 text-xs leading-5 text-muted-foreground">请在私信中核对物品特征，不要公开学号、手机号或其他敏感信息。</p>
          </div>
        )}
      </>
    );
  }

  function renderWorkflowReview() {
    const reviewContext = item.featureType === "market" && marketTransaction?.status === "completed"
      ? {
          featureType: "market" as const,
        revieweeId: marketTransaction.sellerId === viewerId ? marketTransaction.buyerId : marketTransaction.sellerId,
        }
      : item.featureType === "errand" && errandAssignment?.status === "completed"
        ? {
            featureType: "errand" as const,
        revieweeId: errandAssignment.publisherId === viewerId ? errandAssignment.runnerId : errandAssignment.publisherId,
          }
        : null;
    if (!reviewContext) return null;
    const reviewed = state.workflowReviews.some(
      (review) => review.featureType === reviewContext.featureType && review.postId === item.detailId && review.reviewerId === viewerId,
    );

    if (reviewed) {
      return <p className="rounded-[16px] bg-primary/10 p-3 text-center text-sm font-semibold text-primary">评价已提交，感谢你的真实反馈</p>;
    }

    return (
      <div className="grid gap-3 rounded-[18px] border border-border/70 p-3">
        <div>
          <p className="text-sm font-semibold">完成评价</p>
                  <p className="mt-1 text-xs text-muted-foreground">每位参与者只能评价一次，文字内容会按社区规范审核。</p>
        </div>
        <div className="flex gap-1" aria-label={`${reviewRating} 星`}>
          {[1, 2, 3, 4, 5].map((rating) => (
            <button
              key={rating}
              type="button"
              aria-label={`${rating} 星`}
              className="tap-feedback flex size-11 items-center justify-center rounded-[12px] hover:bg-secondary/60"
              onClick={() => setReviewRating(rating)}
            >
              <Star className={cn("size-5", rating <= reviewRating ? "fill-amber-400 text-amber-500" : "text-muted-foreground")} />
            </button>
          ))}
        </div>
        <Textarea value={reviewText} onChange={(event) => setReviewText(event.target.value)} maxLength={300} placeholder="补充一句评价（可选）" className="min-h-20 rounded-[14px]" />
        <Button
          className="rounded-full"
          onClick={() => {
            submitWorkflowReview({
              featureType: reviewContext.featureType,
              postId: item.detailId,
              revieweeId: reviewContext.revieweeId,
              rating: reviewRating,
              comment: reviewText,
            });
            setReviewText("");
            setNotice("评价已提交。");
          }}
        >
          提交评价
        </Button>
      </div>
    );
  }

  const contentByType = {
    market: renderMarket,
    errand: renderErrand,
    skills: renderSkills,
    buddy: renderBuddy,
    lost: renderLost,
    treehole: () => {
      const isHugged = state.functionInteractions.huggedTreeholeIds.includes(item.detailId);
      const resonance = typeof data.resonance === "number" ? data.resonance : 0;

      return (
        <div className="grid gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              className={cn(
                "tap-feedback inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium",
                isHugged ? "bg-primary/20 text-primary" : "bg-secondary/50 text-muted-foreground",
              )}
              onClick={() => {
                if (!isHugged) {
                  hugTreehole(item.detailId);
                  setNotice("已共情。");
                }
              }}
            >
              <Heart className={cn("size-3.5", isHugged && "fill-current")} />
              {isHugged ? "已共情" : "共情"} {resonance + (isHugged ? 1 : 0)}
            </button>
          </div>
          {own ? (
            <Button
              type="button"
              variant="ghost"
              className="h-12 w-full rounded-[16px] text-destructive"
              onClick={() => {
                setConfirm({
                  title: "删除树洞",
                  description: "删除后不可恢复。",
                  action: () => {
                    deletePost(item.detailId);
                    setNotice("已删除这条树洞。");
                    router.push("/circles/treehole");
                  },
                });
              }}
            >
              <Trash2 className="size-4" />
              删除
            </Button>
          ) : null}
        </div>
      );
    },
  };

  return (
    <>
    <article className="grid gap-3 pb-28 lg:gap-4 lg:pb-0">
      <FeatureHeader
        item={item}
        status={status}
        onBack={() => safeNavigateBack(router, `/circles/${item.sourceSlug}`)}
        onMore={() => setMoreOpen(true)}
      />

      <section className="theme-card rounded-[20px] p-4 sm:p-5">
        <div className="grid gap-5">
          <div className="flex min-w-0 items-start gap-3">
            <ProfileAvatarLink
              profileId={item.authorId}
              initials={item.authorInitials}
              name={item.authorName}
              className="size-11 bg-primary text-sm text-primary-foreground"
            />
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-1.5">
            <Link prefetch={false} href={item.authorId === viewerId ? "/me" : getProfileHref(item.authorId)} className="tap-feedback truncate text-sm font-semibold hover:text-primary">
                  {own ? "我发布的内容" : item.authorName}
                </Link>
                {capabilities.isVerifiedAuthor && !own ? <BadgeCheck className="size-4 shrink-0 text-primary" /> : null}
                <span className={cn("truncate text-[11px]", own || capabilities.isParticipant ? "font-semibold text-primary" : "text-muted-foreground")}>{own ? `我的${featureTitle[item.featureType].replace("详情", "")}` : capabilities.isParticipant ? "我正在参与" : featureTitle[item.featureType]}</span>
              </div>
              <div className="mt-1 flex min-w-0 flex-wrap gap-2 text-xs text-muted-foreground">
                <Link prefetch={false} href={`/circles/${item.sourceSlug}`} className="tap-feedback font-semibold text-primary hover:underline">
                  {item.source}
                </Link>
                <span>{item.createdAt}</span>
              </div>
            </div>
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap gap-2">
              <Badge>{item.source}</Badge>
              <Badge variant="outline">{status === "active" ? "展示中" : status}</Badge>
            </div>
            {item.hasExplicitTitle !== false ? <h1 className="mt-4 break-words text-[24px] font-black leading-8">{item.title}</h1> : null}
            <p className={item.hasExplicitTitle === false ? "mt-4 break-words text-[17px] leading-8 text-foreground/88" : "mt-2 break-words text-sm leading-6 text-muted-foreground"}>{item.excerpt}</p>
          </div>

          <HeroMedia item={item} />

          <div className="flex flex-wrap gap-2">
            {item.tags.map((tag) => (
              <Badge key={tag} variant="secondary">
                {tag}
              </Badge>
            ))}
          </div>

          {contentByType[item.featureType]?.()}
          {renderWorkflowReview()}

          <div className="rounded-[18px] bg-secondary/35 p-3 text-xs leading-5 text-muted-foreground">
            <ShieldCheck className="mr-1 inline size-3.5 text-primary" />
                平台只帮助双方建立联系，不提供支付、担保、物流或赔付；请保护个人信息并谨慎沟通。
          </div>

          {notice ? <p className="rounded-[18px] bg-primary/10 p-3 text-sm font-semibold text-primary">{notice}</p> : null}

          <PostDetailActions postId={item.detailId} source={item} />
          <PostCommentThread postId={item.detailId} postTitle={item.title} />
        </div>
      </section>

      <section className="theme-panel flex min-w-0 items-start gap-2 rounded-[18px] p-3 text-xs leading-5 text-muted-foreground">
        <CalendarClock className="mt-0.5 size-4 shrink-0 text-primary" />
        <span>
              请及时确认内容状态，已完成或失效的信息应停止展示。
        </span>
      </section>
    </article>
    <MockSheet
      open={lostCaseOpen}
      title={dataText(data.kind, "lost") === "found" ? "提交认领核对" : "提交失物线索"}
      description="核对信息只用于本次协作，不会展示在公开内容中。"
      surface="solid"
      onClose={() => setLostCaseOpen(false)}
      footer={(
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" variant="outline" className="min-h-11 rounded-[12px]" onClick={() => setLostCaseOpen(false)}>取消</Button>
          <Button
            type="button"
            className="min-h-11 rounded-[12px]"
            disabled={lostCaseDraft.trim().length < 4}
            onClick={() => {
              const result = submitLostFoundCase(item.detailId, lostCaseDraft.trim());
              if (!result) return;
              const intro = dataText(data.kind, "lost") === "found"
                ? `你好，我可能是「${item.title}」的失主，想核对一下物品特征。`
                : `你好，我可能有「${item.title}」的线索，想和你确认一下。`;
              const existingConversation = state.conversations.find(
                (conversation) => conversation.id === result.conversationId,
              );
              if (!existingConversation?.messages.some((message) => message.text === intro)) {
                sendMessage(result.conversationId, intro);
              }
              setLostCaseOpen(false);
              setLostCaseDraft("");
              router.push(`/messages?mode=chat&conversation=${encodeURIComponent(result.conversationId)}`);
            }}
          >
            提交并进入聊天
          </Button>
        </div>
      )}
    >
      <Textarea
        value={lostCaseDraft}
        onChange={(event) => setLostCaseDraft(event.target.value)}
        placeholder={dataText(data.kind, "lost") === "found" ? "描述不公开的物品特征" : "说明你在哪里看到或捡到"}
        maxLength={300}
        className="min-h-28 rounded-[14px]"
      />
      <p className="mt-3 text-xs leading-5 text-muted-foreground">不要填写手机号、学号、证件号码或完整核对答案。</p>
    </MockSheet>
    <MockSheet
      open={skillBookingOpen}
      title="预约技能服务"
      description="填写期望时间和简短留言，服务者接受后才进入正式协作。"
      surface="solid"
      onClose={() => setSkillBookingOpen(false)}
      footer={(
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" variant="outline" className="min-h-11 rounded-[12px]" onClick={() => setSkillBookingOpen(false)}>取消</Button>
          <Button
            type="button"
            className="min-h-11 rounded-[12px]"
            disabled={preferredTime.trim().length < 2}
            onClick={() => {
              if (preferredTime.trim().length < 2) return;
              const result = submitSkillBooking(item.detailId, preferredTime.trim(), bookingNote.trim());
              setSkillBookingOpen(false);
              setPreferredTime("");
              setBookingNote("");
              if (result) {
                router.push(`/messages?mode=chat&conversation=${encodeURIComponent(result.conversationId)}&workflow=${encodeURIComponent(result.workflowId)}`);
              }
            }}
          >
            提交预约
          </Button>
        </div>
      )}
    >
      <div className="grid gap-4">
        <label className="grid gap-2 text-sm font-semibold">
          期望时间
          <Input value={preferredTime} onChange={(event) => setPreferredTime(event.target.value)} placeholder="例如：周三 19:00 后" maxLength={40} className="min-h-11 rounded-[13px]" />
        </label>
        <label className="grid gap-2 text-sm font-semibold">
          留言 <span className="font-normal text-muted-foreground">可选</span>
          <Textarea value={bookingNote} onChange={(event) => setBookingNote(event.target.value)} placeholder="简单说明想学习或咨询的内容" maxLength={160} rows={4} className="resize-none rounded-[15px]" />
        </label>
        <p className="rounded-[14px] bg-secondary/40 p-3 text-xs leading-5 text-muted-foreground">这里只记录校园内的预约意向，不收款、不担保，也不会公开你的留言。</p>
      </div>
    </MockSheet>
    <MockSheet
      open={Boolean(workflowReason)}
      title={workflowReason?.label ?? "说明原因"}
      description="原因会告知对方，并保留在协作时间线中。"
      surface="solid"
      onClose={() => {
        setWorkflowReason(null);
        setWorkflowReasonText("");
      }}
      footer={(
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" variant="outline" className="min-h-11 rounded-[12px]" onClick={() => setWorkflowReason(null)}>返回</Button>
          <Button
            type="button"
            variant="destructive"
            className="min-h-11 rounded-[12px]"
            disabled={workflowReasonText.trim().length < 2}
            onClick={() => {
              if (!workflowReason || workflowReasonText.trim().length < 2) return;
              runWorkflowAction(workflowReason.workflow, workflowReason.action, workflowReasonText.trim());
              setWorkflowReason(null);
              setWorkflowReasonText("");
            }}
          >
            确认提交
          </Button>
        </div>
      )}
    >
      <label className="grid gap-2 text-sm font-semibold">
        简单说明原因
        <Textarea value={workflowReasonText} onChange={(event) => setWorkflowReasonText(event.target.value)} placeholder="例如：时间安排发生变化" maxLength={100} rows={4} className="resize-none rounded-[15px]" />
        <span className="text-xs font-normal text-muted-foreground">至少填写 2 个字</span>
      </label>
    </MockSheet>
    <MockSheet
      open={moreOpen}
      title="帖子操作"
      description={own ? "管理你发布的功能圈内容。" : "反馈不合适的内容。"}
      onClose={() => setMoreOpen(false)}
    >
      <div className="grid gap-2">
        {own ? (
          <>
            {canEdit ? (
              <Button asChild variant="outline" className="min-h-12 justify-start rounded-[14px]">
                <Link prefetch={false}
                  href={`/creator-center/content/${encodeURIComponent(item.detailId)}/edit?from=${encodeURIComponent(`${pathname}?postId=${item.detailId}`)}`}
                  onClick={() => setMoreOpen(false)}
                >
                  编辑内容
                </Link>
              </Button>
            ) : null}
            <Button
              type="button"
              variant="destructive"
              className="min-h-12 justify-start rounded-[14px]"
              onClick={() => {
                setMoreOpen(false);
                confirmDanger("删除内容", "确认删除这条内容？删除后会从相关列表同步移除。", () => {
                  deletePost(item.detailId);
                  router.push(`/circles/${item.sourceSlug}`);
                });
              }}
            >
              <Trash2 className="size-4" />删除内容
            </Button>
          </>
        ) : (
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
        )}
      </div>
    </MockSheet>
    <ReportFlow
      open={reportOpen}
      target={{
        type: "post",
        id: item.detailId,
        title: item.title,
        summary: item.excerpt,
      }}
      onClose={() => setReportOpen(false)}
      onSubmit={(input) => {
        const record = addReportRecord({
          targetType: item.featureType,
          targetId: item.detailId,
          targetTitle: item.title,
          reason: input.reason,
          detail: input.detail,
        });
        return { id: record.id, caseId: null };
      }}
    />
    <MockDialog
      open={Boolean(confirm)}
      title={confirm?.title ?? ""}
      description={confirm?.description}
      onClose={() => setConfirm(null)}
      actions={
        <>
          <Button type="button" size="sm" variant="ghost" onClick={() => setConfirm(null)}>
            取消
          </Button>
          <Button
            type="button"
            size="sm"
            variant={confirm?.destructive === false ? "default" : "destructive"}
            onClick={() => {
              confirm?.action();
              setConfirm(null);
            }}
          >
            {confirm?.title.includes("删除") ? "确认删除" : "确认"}
          </Button>
        </>
      }
    />
    </>
  );
}

export function LocalPostDetailClient({ postId }: { postId: string }) {
  const router = useRouter();
  const { state } = useMockStore();
  const item = getPostItemByDetailId(state, postId);

  if (!item) {
    const deleted = isPostDeleted(state, postId);
    return (
      <Card className="theme-card rounded-[22px]">
        <CardContent className="grid gap-4 p-5 text-center">
          <h1 className="text-xl font-black">{deleted ? "这条内容已删除" : "没有找到这条动态"}</h1>
          <p className="text-sm leading-6 text-muted-foreground">
            {deleted
              ? "列表已同步隐藏这条内容。"
              : "内容可能已被删除、停止展示，或当前账号没有查看权限。"}
          </p>
          <Button type="button" className="mx-auto rounded-full" onClick={() => safeNavigateBack(router, "/")}>
            返回上一页
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (item.featureType && item.featureType !== "treehole") {
    return <LocalFunctionDetail item={item as MockFunctionPost} />;
  }

  const post = toPostDetail(item);
  return post ? <PostDetailClient post={post} /> : null;
}
