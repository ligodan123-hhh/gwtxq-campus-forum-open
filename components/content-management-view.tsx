"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  BarChart3,
  ClipboardCheck,
  Eye,
  FilePenLine,
  Filter,
  LoaderCircle,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Trash2,
  ShieldAlert,
} from "lucide-react";

import { DraftList } from "@/components/drafts-client";
import { MobileShell } from "@/components/mobile-shell";
import { MockDialog } from "@/components/mock-dialog";
import { MockSheet } from "@/components/mock-sheet";
import { CircleAvatar } from "@/components/circle-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  filterManagedContent,
  MANAGED_CONTENT_TYPE_LABELS,
  type ManagedContentAction,
  type ManagedContentFilter,
  type ManagedContentStatusGroup,
  type ManagedContentType,
  type ManagedContentViewModel,
} from "@/lib/content-management";
import { cn, formatRelativeTime } from "@/lib/utils";
import { useAppBootstrap } from "@/hooks/use-app-bootstrap";
import { isFeaturePublic } from "@/lib/platform-features";

const typeFilters: Array<"all" | ManagedContentType> = [
  "all",
  "daily",
  "circle",
  "market",
  "errand",
  "skills",
  "buddy",
  "lost",
  "treehole",
];

const statusFilters: Array<{
  value: "all" | ManagedContentStatusGroup;
  label: string;
}> = [
  { value: "all", label: "全部状态" },
  { value: "scheduled", label: "已排期" },
  { value: "review", label: "审核中" },
  { value: "active", label: "展示中" },
  { value: "stopped", label: "已停止" },
  { value: "completed", label: "已完成" },
];

function statusTone(group: ManagedContentStatusGroup) {
  if (group === "scheduled")
    return "bg-indigo-500/10 text-indigo-700 border border-indigo-500/20 dark:text-indigo-200";
  if (group === "review")
    return "bg-amber-500/10 text-amber-800 border border-amber-500/20 dark:text-amber-200";
  if (group === "draft")
    return "bg-secondary text-muted-foreground border border-border";
  if (group === "active")
    return "bg-[var(--tint-teal)] text-[var(--tint-teal-text)] border border-[var(--tint-teal-border)]";
  if (group === "completed")
    return "bg-[var(--tint-blue)] text-[#1f63ad] border border-[var(--tint-blue-border)]";
  return "bg-[var(--tint-ink)] text-[#3f5158] border border-[var(--tint-ink-border)]";
}

function Metric({ value, label }: { value: number; label: string }) {
  return (
    <div className="min-w-0 px-1 text-center">
      <p className="tabular-nums text-[18px] font-extrabold leading-none text-primary">
        {value}
      </p>
      <p className="mt-1 truncate text-[11px] font-semibold text-foreground/65">
        {label}
      </p>
    </div>
  );
}

export function ContentManagementView({
  items,
  draftCount,
  loading = false,
  error,
  modeLabel,
  onRetry,
  onDelete,
  onStatusChange,
  draftContent,
}: {
  items: ManagedContentViewModel[];
  draftCount: number;
  loading?: boolean;
  error?: string;
  modeLabel: string;
  onRetry?: () => void;
  onDelete: (item: ManagedContentViewModel) => Promise<void> | void;
  onStatusChange: (
    item: ManagedContentViewModel,
    action: ManagedContentAction,
  ) => Promise<void> | void;
  draftContent?: ReactNode;
}) {
  const router = useRouter();
  const bootstrap = useAppBootstrap();
  const promotionPublic = isFeaturePublic(
    bootstrap.data?.features,
    "paidPromotion",
  );
  const searchParams = useSearchParams();
  const tab = searchParams.get("tab") === "drafts" ? "drafts" : "content";
  const [filter, setFilter] = useState<ManagedContentFilter>({
    query: "",
    type: "all",
    status: "all",
  });
  const [filterOpen, setFilterOpen] = useState(false);
  const [menuTarget, setMenuTarget] = useState<ManagedContentViewModel | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ManagedContentViewModel | null>(null);
  const [statusTarget, setStatusTarget] = useState<{
    item: ManagedContentViewModel;
    action: ManagedContentAction;
  } | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const visible = useMemo(
    () => filterManagedContent(items, filter),
    [filter, items],
  );
  const stats = useMemo(
    () => ({
      published: items.length,
      drafts: draftCount,
      active: items.filter((item) => item.status.group === "active").length,
      stopped: items.filter((item) => item.status.group === "stopped").length,
    }),
    [draftCount, items],
  );
  const activeFilterCount = Number(filter.type !== "all") + Number(filter.status !== "all");

  useEffect(() => {
    const requestedType = searchParams.get("type");
    if (requestedType && typeFilters.includes(requestedType as ManagedContentType)) {
      setFilter((current) => ({ ...current, type: requestedType as ManagedContentType }));
    }
  }, [searchParams]);

  function changeTab(next: "content" | "drafts") {
    router.push(next === "drafts" ? "/creator-center?tab=drafts" : "/creator-center");
  }

  async function runDelete() {
    if (!deleteTarget || busy) return;
    setBusy(true);
    try {
      await onDelete(deleteTarget);
      setNotice("内容已删除，不再出现在公开页面。");
      setDeleteTarget(null);
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "删除失败，请稍后重试。");
    } finally {
      setBusy(false);
    }
  }

  async function runStatusChange() {
    if (!statusTarget || busy) return;
    setBusy(true);
    try {
      await onStatusChange(statusTarget.item, statusTarget.action);
      setNotice(
        statusTarget.action.id === "restore"
          ? "内容已恢复展示。"
          : "内容已停止展示，可在这里恢复。",
      );
      setStatusTarget(null);
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "状态更新失败，请稍后重试。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <MobileShell mainClassName="pb-28">
      <header className="frosted-nav sticky top-0 z-30 -mx-4 flex min-h-[68px] items-center gap-2 border-x-0 border-b border-border/45 border-t-0 bg-background/85 px-4 backdrop-blur-md sm:-mx-5 sm:px-5">
        <Button
          asChild
          variant="ghost"
          size="icon"
          className="size-10 shrink-0 rounded-[14px] border border-border/45 bg-card/70 shadow-cardA"
          aria-label="返回我的页面"
        >
          <Link href="/me">
            <ArrowLeft className="size-[18px]" />
          </Link>
        </Button>
        <div className="min-w-0 flex-1 pt-0.5">
          <h1 className="text-[20px] font-extrabold tracking-[-0.01em] text-foreground">
            内容管理
          </h1>
          <p className="truncate text-[12px] text-foreground/60">{modeLabel}</p>
        </div>
        <Button
          asChild
          size="sm"
          className="h-10 min-h-10 rounded-[14px] px-3.5 text-[13px] font-bold shadow-glowA"
        >
          <Link href="/post/new?from=%2Fcreator-center">
            <Plus className="size-4" />
            发布
          </Link>
        </Button>
      </header>

      <section className="accent-card mt-4 p-3.5">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-[14px] border border-[var(--tint-teal-border)] bg-[var(--tint-teal)] text-[var(--tint-teal-text)]">
            <FilePenLine className="size-[18px]" />
          </span>
          <div className="min-w-0 flex-1 pt-0.5">
            <p className="text-[14px] font-extrabold text-foreground">
              管理我发布了什么
            </p>
            <p className="mt-1 text-[12px] leading-5 text-foreground/65">
              日常、圈子和功能内容都在这里编辑；交易、接单和双方确认请到任务中心。
            </p>
          </div>
          <Link
            href="/me/tasks?from=%2Fcreator-center"
            className="tap-feedback shrink-0 self-center rounded-[12px] border border-[var(--tint-gold-border)] bg-[var(--tint-gold)] px-2.5 py-1.5 text-[11px] font-extrabold text-[#b8861f]"
          >
            任务中心
          </Link>
          {promotionPublic ? <Link
            href="/me/promotions"
            className="tap-feedback shrink-0 self-center rounded-[12px] border border-[var(--tint-blue-border)] bg-[var(--tint-blue)] px-2.5 py-1.5 text-[11px] font-extrabold text-[var(--tint-blue-text)]"
          >
            推广
          </Link> : null}
        </div>
      </section>

      <nav
        className="frosted-chipbar mt-4 grid grid-cols-2 rounded-[22px] p-1.5 shadow-navA"
        aria-label="内容管理分区"
      >
        <button
          type="button"
          className={cn(
            "tap-feedback min-h-12 rounded-[16px] text-[14px] font-bold transition",
            tab === "content"
              ? "bg-primary/12 text-primary shadow-cardA"
              : "text-muted-foreground",
          )}
          onClick={() => changeTab("content")}
        >
          已发布
          {items.length ? (
            <span className="ml-1 tabular-nums text-[11px] opacity-70">
              {items.length}
            </span>
          ) : null}
        </button>
        <button
          type="button"
          className={cn(
            "tap-feedback min-h-12 rounded-[16px] text-[14px] font-bold transition",
            tab === "drafts"
              ? "bg-primary/12 text-primary shadow-cardA"
              : "text-muted-foreground",
          )}
          onClick={() => changeTab("drafts")}
        >
          草稿
          {draftCount ? (
            <span className="ml-1 tabular-nums text-[11px] opacity-70">
              {draftCount}
            </span>
          ) : null}
        </button>
      </nav>

      <section className="accent-card mt-3 grid grid-cols-4 divide-x divide-border/40 overflow-hidden py-3.5">
        <Metric value={stats.published} label="已发布" />
        <Metric value={stats.drafts} label="草稿" />
        <Metric value={stats.active} label="展示中" />
        <Metric value={stats.stopped} label="已停止" />
      </section>

      {notice ? (
        <div
          role="status"
          className="accent-card mt-3 border-2 border-[var(--tint-teal-border)] bg-[var(--tint-teal)] p-3.5"
        >
          <div className="flex items-start gap-2.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-[14px] border border-[var(--tint-teal-border)] bg-white/70 text-[var(--tint-teal-text)]">
              <ClipboardCheck className="size-[18px]" />
            </span>
            <p className="pt-0.5 text-[13px] font-bold leading-6 text-[#0f5f52]">
              {notice}
            </p>
          </div>
        </div>
      ) : null}

      {tab === "drafts" ? (
        <div className="mt-4">
          {draftContent ?? <DraftList />}
        </div>
      ) : (
        <>
          <section className="mt-4 flex items-center gap-2">
            <label className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 size-[18px] -translate-y-1/2 text-foreground/45" />
              <Input
                value={filter.query}
                onChange={(event) =>
                  setFilter((current) => ({ ...current, query: event.target.value }))
                }
                placeholder="搜索标题、来源或内容类型"
                className="h-12 rounded-full border-border/45 bg-secondary/40 pl-11 pr-4 text-[14px] shadow-cardA"
              />
            </label>
            <Button
              type="button"
              variant="ghost"
              className="relative h-12 min-h-12 shrink-0 rounded-[16px] border border-border/45 bg-card/80 px-4 text-[13px] font-bold shadow-cardA"
              onClick={() => setFilterOpen(true)}
            >
              <Filter className="size-[18px]" />
              筛选
              {activeFilterCount ? (
                <span className="flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[10px] font-bold text-primary-foreground">
                  {activeFilterCount}
                </span>
              ) : null}
            </Button>
          </section>

          {loading ? (
            <section className="mt-4 grid gap-2" aria-label="正在加载内容">
              {[0, 1, 2].map((item) => (
                <div
                  key={item}
                  className="h-32 animate-pulse rounded-xl3 bg-secondary/60"
                />
              ))}
            </section>
          ) : error ? (
            <section className="accent-card mt-4 border-2 border-destructive/25 bg-destructive/8 p-5 text-center">
              <p className="text-[14px] font-extrabold text-destructive">
                内容暂时没有加载成功
              </p>
              <p className="mt-1 text-[13px] text-foreground/65">{error}</p>
              {onRetry ? (
                <Button
                  type="button"
                  className="mt-4 h-11 rounded-[14px] px-5 text-[13px] font-bold shadow-cardA"
                  onClick={onRetry}
                >
                  重试
                </Button>
              ) : null}
            </section>
          ) : visible.length ? (
            <section
              className="mt-4 grid gap-3"
              data-testid="managed-content-list"
            >
              {visible.map((item) => (
                <article
                  key={item.id}
                  className="accent-card p-4"
                  data-testid="managed-content-row"
                  data-content-id={item.id}
                  data-content-type={item.type}
                  data-content-status={item.status.group}
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-[16px] border border-[var(--tint-teal-border)] bg-[var(--tint-teal)] text-[15px] font-black text-[var(--tint-teal-text)]">
                      {item.typeLabel.slice(0, 1)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex rounded-full border border-[var(--tint-ink-border)] bg-[var(--tint-ink)] px-2 py-0.5 text-[11px] font-bold text-[#3f5158]">
                          {item.typeLabel}
                        </span>
                        <span
                          className={cn(
                            "inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold",
                            statusTone(item.status.group),
                          )}
                        >
                          {item.status.label}
                        </span>
                        <time className="ml-auto text-[11px] font-semibold tabular-nums text-foreground/55">
                          {formatRelativeTime(item.updatedAt)}
                        </time>
                      </div>
                      <h2 className="mt-2 line-clamp-2 text-[15px] font-extrabold leading-6 text-foreground">
                        {item.title}
                      </h2>
                      <p className="mt-0.5 line-clamp-2 text-[13px] leading-5 text-foreground/65">
                        {item.summary}
                      </p>
                      {item.scheduledAt && item.status.group === "scheduled" ? (
                        <p className="mt-2 text-[12px] font-bold text-indigo-700 dark:text-indigo-200">
                          计划于 {new Intl.DateTimeFormat("zh-CN", {
                            timeZone: "Asia/Shanghai",
                            month: "numeric",
                            day: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                            hour12: false,
                          }).format(new Date(item.scheduledAt))} 发布
                        </p>
                      ) : null}
                      <div className="mt-2 flex min-w-0 items-center gap-2 text-[11px] font-semibold text-foreground/55">
                        {item.type === "circle" ? (
                          <CircleAvatar
                            name={item.sourceName}
                            avatarUrl={item.sourceAvatarUrl}
                            className="size-5 rounded-[6px]"
                            imageClassName="rounded-[6px]"
                          />
                        ) : null}
                        <span className="min-w-0 truncate">来自 {item.sourceName}</span>
                        {item.relatedTaskCount ? (
                          <span className="shrink-0 text-primary">
                            {item.relatedTaskCount} 个协作事项
                          </span>
                        ) : null}
                      </div>
                      {item.moderation?.hidden ? (
                        <div className="mt-3 rounded-[16px] border-2 border-[var(--tint-gold-border)] bg-[var(--tint-gold)] p-3 text-[12px] leading-5 text-[#8a6a1a]">
                          <p className="font-extrabold">展示受限</p>
                          <p className="mt-1 line-clamp-2">
                            {item.moderation.reason}
                          </p>
                          <Link
                            href="/settings/safety?tab=status"
                            className="mt-2 inline-flex min-h-8 items-center font-extrabold text-[#b8861f] underline decoration-current/40 underline-offset-2"
                          >
                            查看原因与申诉
                          </Link>
                        </div>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      aria-label={`管理${item.title}`}
                      className="tap-feedback flex size-10 shrink-0 items-center justify-center rounded-full border border-border/40 bg-card/60 text-foreground/65 hover:bg-secondary/70 hover:text-foreground"
                      onClick={() => setMenuTarget(item)}
                    >
                      <MoreHorizontal className="size-[18px]" />
                    </button>
                  </div>
                  <div className="mt-3.5 flex items-center gap-4 border-t border-border/40 pt-3 text-[12px] font-bold tabular-nums text-foreground/55">
                    <span className="inline-flex items-center gap-1">
                      <span className="size-1.5 rounded-full bg-[var(--tint-coral)]" />
                      {item.stats.likes} 赞
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="size-1.5 rounded-full bg-[var(--tint-teal)]" />
                      {item.stats.comments} 评论
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="size-1.5 rounded-full bg-[var(--tint-gold)]" />
                      {item.stats.saves} 收藏
                    </span>
                    <Link
                      href={item.detailHref}
                      className="ml-auto inline-flex h-9 items-center gap-1 rounded-[12px] border border-primary/20 bg-primary/10 px-3 text-[12px] font-extrabold text-primary"
                    >
                      <Eye className="size-3.5" />
                      查看
                    </Link>
                  </div>
                </article>
              ))}
            </section>
          ) : (
            <section className="accent-card mt-4 border-2 border-dashed border-border/55 p-8 text-center">
              <div className="mx-auto flex size-16 items-center justify-center rounded-[22px] border border-[var(--tint-ink-border)] bg-[var(--tint-ink)] text-[#3f5158]">
                <ClipboardCheck className="size-7" />
              </div>
              <p className="mt-4 text-[15px] font-extrabold text-foreground">
                没有符合条件的内容
              </p>
              <p className="mt-1 text-[13px] leading-6 text-foreground/65">
                换个关键词或重置筛选，也可以直接发布新内容。
              </p>
              <div className="mt-5 flex justify-center gap-2.5">
                <Button
                  type="button"
                  variant="ghost"
                  className="h-11 rounded-[14px] border border-border/45 bg-card/80 px-4 text-[13px] font-bold shadow-cardA"
                  onClick={() =>
                    setFilter({ query: "", type: "all", status: "all" })
                  }
                >
                  重置筛选
                </Button>
                <Button
                  asChild
                  className="h-11 rounded-[14px] px-5 text-[13px] font-bold shadow-glowA"
                >
                  <Link href="/post/new?from=%2Fcreator-center">去发布</Link>
                </Button>
              </div>
            </section>
          )}
        </>
      )}

      <MockSheet
        open={filterOpen}
        title="筛选内容"
        description="按发布类型和当前展示状态查找。"
        surface="solid"
        onClose={() => setFilterOpen(false)}
        footer={<Button type="button" className="h-12 w-full rounded-[14px]" onClick={() => setFilterOpen(false)}>查看 {visible.length} 条内容</Button>}
      >
        <div className="grid gap-5">
          <section>
            <p className="mb-2 text-xs font-bold text-muted-foreground">内容类型</p>
            <div className="grid grid-cols-3 gap-2">
              {typeFilters.map((type) => (
                <button
                  key={type}
                  type="button"
                  aria-pressed={filter.type === type}
                  className={cn(
                    "tap-feedback min-h-11 min-w-0 rounded-[12px] px-2 text-xs font-bold",
                    filter.type === type ? "bg-primary text-primary-foreground" : "bg-secondary/70 text-muted-foreground",
                  )}
                  onClick={() => setFilter((current) => ({ ...current, type }))}
                >
                  <span className="block truncate">{type === "all" ? "全部类型" : MANAGED_CONTENT_TYPE_LABELS[type]}</span>
                </button>
              ))}
            </div>
          </section>
          <section>
            <p className="mb-2 text-xs font-bold text-muted-foreground">展示状态</p>
            <div className="grid grid-cols-2 gap-2">
              {statusFilters.map((status) => (
                <button
                  key={status.value}
                  type="button"
                  aria-pressed={filter.status === status.value}
                  className={cn(
                    "tap-feedback min-h-11 rounded-[12px] px-3 text-sm font-bold",
                    filter.status === status.value ? "bg-primary text-primary-foreground" : "bg-secondary/70 text-muted-foreground",
                  )}
                  onClick={() => setFilter((current) => ({ ...current, status: status.value }))}
                >
                  {status.label}
                </button>
              ))}
            </div>
          </section>
          <Button type="button" variant="ghost" className="rounded-[12px]" onClick={() => setFilter({ query: "", type: "all", status: "all" })}>
            清除筛选
          </Button>
        </div>
      </MockSheet>

      <MockSheet
        open={Boolean(menuTarget)}
        title={menuTarget ? `管理「${menuTarget.title}」` : "内容操作"}
        description={menuTarget ? `${menuTarget.typeLabel} · ${menuTarget.status.label}` : undefined}
        surface="solid"
        onClose={() => setMenuTarget(null)}
      >
        {menuTarget ? (
          <div className="grid gap-5">
            <section className="grid gap-2">
              <p className="px-1 text-[11px] font-bold text-muted-foreground">内容</p>
              <Button asChild variant="outline" className="min-h-12 justify-start rounded-[14px]">
                <Link href={menuTarget.detailHref}><Eye className="size-4" />查看公开页</Link>
              </Button>
              {menuTarget.canEdit ? (
                <Button asChild variant="outline" className="min-h-12 justify-start rounded-[14px]">
                  <Link href={menuTarget.editHref}><Pencil className="size-4" />编辑内容</Link>
                </Button>
              ) : (
                <div className="rounded-[14px] bg-secondary/60 px-3 py-3 text-xs leading-5 text-muted-foreground">
                  {menuTarget.editBlockedReason ?? "当前状态不可编辑。"}
                </div>
              )}
            </section>

            {menuTarget.moderation?.hidden ? (
              <section className="grid gap-2">
                <p className="px-1 text-[11px] font-bold text-muted-foreground">平台治理</p>
                <Button asChild variant="outline" className="min-h-12 justify-start rounded-[14px]">
                  <Link href="/settings/safety?tab=status">
                    <ShieldAlert className="size-4" />
                    查看原因与申诉
                  </Link>
                </Button>
              </section>
            ) : null}

            {menuTarget.statusActions.length ? (
              <section className="grid gap-2">
                <p className="px-1 text-[11px] font-bold text-muted-foreground">展示状态</p>
                {menuTarget.statusActions.map((action) => (
                  <Button
                    key={action.id}
                    type="button"
                    variant="outline"
                    className={cn("min-h-12 justify-start rounded-[14px]", action.tone === "danger" && "text-destructive")}
                    onClick={() => {
                      setMenuTarget(null);
                      setStatusTarget({ item: menuTarget, action });
                    }}
                  >
                    <BarChart3 className="size-4" />
                    {action.label}
                  </Button>
                ))}
              </section>
            ) : null}

            {menuTarget.relatedTaskCount ? (
              <section className="grid gap-2">
                <p className="px-1 text-[11px] font-bold text-muted-foreground">协作</p>
                <Button asChild variant="outline" className="min-h-12 justify-start rounded-[14px]">
                  <Link href={`/me/tasks?content=${encodeURIComponent(menuTarget.id)}&from=%2Fcreator-center`}>
                    <ClipboardCheck className="size-4" />
                    处理 {menuTarget.relatedTaskCount} 个关联事项
                  </Link>
                </Button>
              </section>
            ) : null}

            <section className="grid gap-2 border-t border-border/55 pt-4">
              <p className="px-1 text-[11px] font-bold text-muted-foreground">危险操作</p>
              <Button
                type="button"
                variant="ghost"
                className="min-h-12 justify-start rounded-[14px] bg-destructive/8 text-destructive hover:bg-destructive/12 hover:text-destructive"
                onClick={() => {
                  setMenuTarget(null);
                  setDeleteTarget(menuTarget);
                }}
              >
                <Trash2 className="size-4" />
                删除内容
              </Button>
            </section>
          </div>
        ) : null}
      </MockSheet>

      <MockDialog
        open={Boolean(deleteTarget)}
        title="删除这条内容"
        description="删除后会从首页、圈子、个人主页和搜索结果中移除，暂时无法恢复。"
        variant="confirm"
        onClose={() => setDeleteTarget(null)}
        actions={
          <>
            <Button type="button" variant="ghost" size="sm" onClick={() => setDeleteTarget(null)}>取消</Button>
            <Button type="button" variant="destructive" size="sm" disabled={busy} onClick={() => void runDelete()}>
              {busy ? <LoaderCircle className="size-4 animate-spin" /> : null}
              确认删除
            </Button>
          </>
        }
      />

      <MockDialog
        open={Boolean(statusTarget)}
        title={statusTarget?.action.id === "restore" ? "恢复展示" : "停止展示"}
        description={statusTarget?.action.id === "restore" ? "恢复后同学可以再次看到这条内容。" : "停止后内容不会继续公开展示，但仍保留在内容管理中。"}
        variant="confirm"
        onClose={() => setStatusTarget(null)}
        actions={
          <>
            <Button type="button" variant="ghost" size="sm" onClick={() => setStatusTarget(null)}>取消</Button>
            <Button type="button" size="sm" disabled={busy} onClick={() => void runStatusChange()}>
              {busy ? <LoaderCircle className="size-4 animate-spin" /> : null}
              确认
            </Button>
          </>
        }
      />
    </MobileShell>
  );
}
