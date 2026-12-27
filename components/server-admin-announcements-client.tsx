"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarClock,
  Eye,
  Megaphone,
  Pause,
  Pencil,
  Play,
  Plus,
  Send,
  StopCircle,
} from "lucide-react";

import { AdminPageHeader } from "@/components/admin-shell";
import { adminToast, AdminPill, AdminTableSkeleton, AdminTableEmpty } from "@/components/admin-polish";
import { AnnouncementBody } from "@/components/announcement-body";
import { MockDialog } from "@/components/mock-dialog";
import { MockSheet } from "@/components/mock-sheet";
import { Button } from "@/components/ui/button";
import { CampusDateTimeField } from "@/components/ui/campus-date-field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  ANNOUNCEMENT_PLACEMENTS,
  announcementAudienceLabels,
  announcementKindLabels,
  announcementPlacementLabels,
  announcementStatusLabels,
  type AnnouncementAudience,
  type AnnouncementKind,
  type AnnouncementPlacement,
  type AnnouncementViewModel,
} from "@/lib/announcements";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import {
  isoToShanghaiLocalInput,
  shanghaiLocalInputToIso,
} from "@/lib/campus-time";

const queryKey = ["admin", "announcements"] as const;

export function ServerAdminAnnouncementsClient() {
  const queryClient = useQueryClient();
  const [editorOpen, setEditorOpen] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [selected, setSelected] = useState<AnnouncementViewModel | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [kind, setKind] = useState<AnnouncementKind>("normal");
  const [audience, setAudience] = useState<AnnouncementAudience>("everyone");
  const [placements, setPlacements] = useState<AnnouncementPlacement[]>([
    "global_banner",
  ]);
  const [ctaLabel, setCtaLabel] = useState("");
  const [ctaPath, setCtaPath] = useState("");
  const [dismissible, setDismissible] = useState(true);
  const [requireAck, setRequireAck] = useState(false);
  const [priority, setPriority] = useState("50");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState("");
  const [previewOpen, setPreviewOpen] = useState(false);
  const [lifecycleAction, setLifecycleAction] = useState<
    "pause" | "resume" | "withdraw" | null
  >(null);
  const lifecycleLabels = {
    pause: "暂停",
    resume: "恢复",
    withdraw: "撤回",
  } as const;
  const query = useQuery({
    queryKey,
    queryFn: () =>
      apiRequest<{ items: AnnouncementViewModel[] }>(
        "/api/admin/announcements",
      ),
  });
  const mutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiRequest<{ items: AnnouncementViewModel[] }>(
        "/api/admin/announcements",
        { method: "POST", body: JSON.stringify(payload) },
      ),
    onSuccess: (result) => {
      queryClient.setQueryData(queryKey, result);
      void queryClient.invalidateQueries({ queryKey: ["announcements"] });
      setEditorOpen(false);
      setScheduleOpen(false);
      setLifecycleAction(null);
      setSelected(null);
      setNotice("");
      setReason("");
      adminToast("公告已更新，用户端展示与审计记录已同步。");
    },
    onError: (error) => {
      setNotice(
        error instanceof ApiClientError ? error.message : "公告操作失败，请稍后重试。",
      );
      adminToast(
        error instanceof ApiClientError ? error.message : "公告操作失败。",
        "danger",
      );
    },
  });
  const items = query.data?.items ?? [];
  const counts = useMemo(
    () => ({
      draft: items.filter((item) => item.status === "draft").length,
      live: items.filter((item) =>
        ["scheduled", "published"].includes(item.status),
      ).length,
      paused: items.filter((item) => item.status === "paused").length,
    }),
    [items],
  );

  function togglePlacement(value: AnnouncementPlacement) {
    setPlacements((current) =>
      current.includes(value)
        ? current.filter((item) => item !== value)
        : [...current, value],
    );
  }

  function openEditor(item?: AnnouncementViewModel) {
    setSelected(item ?? null);
    setTitle(item?.title ?? "");
    setBody(item?.body ?? "");
    setKind(item?.kind ?? "normal");
    setAudience(item?.audience ?? "everyone");
    setPlacements(
      item?.placements?.length ? item.placements : ["global_banner"],
    );
    setCtaLabel(item?.cta?.label ?? "");
    setCtaPath(item?.cta?.path ?? "");
    setDismissible(item?.dismissible ?? true);
    setRequireAck(item?.requireAck ?? false);
    setPriority(String(item?.priority ?? 50));
    setReason("");
    setNotice("");
    setEditorOpen(true);
  }

  function openSchedule(item: AnnouncementViewModel) {
    setSelected(item);
    setStartsAt(isoToShanghaiLocalInput(item.startsAt));
    setEndsAt(isoToShanghaiLocalInput(item.endsAt));
    setReason("");
    setNotice("");
    setScheduleOpen(true);
  }

  function saveDraft() {
    mutation.mutate({
      action: selected ? "update" : "create",
      ...(selected ? { id: selected.id } : {}),
      title: title.trim(),
      body: body.trim(),
      kind,
      audience,
      placements: placements.length ? placements : ["global_banner"],
      ctaLabel: ctaLabel.trim() || null,
      ctaPath: ctaPath.trim() || null,
      dismissible,
      requireAck,
      priority: Number(priority) || 0,
      reason: reason.trim(),
      idempotencyKey: crypto.randomUUID(),
    });
  }

  function transition(
    action: "publish" | "pause" | "resume" | "withdraw" | "expire",
  ) {
    if (!selected) return;
    const startsAtIso = startsAt ? shanghaiLocalInputToIso(startsAt) : null;
    const endsAtIso = endsAt ? shanghaiLocalInputToIso(endsAt) : null;
    if (
      action === "publish" &&
      ((startsAt && !startsAtIso) || (endsAt && !endsAtIso))
    ) {
      setNotice("公告排期时间无效，请按北京时间重新选择。");
      return;
    }
    mutation.mutate({
      action,
      id: selected.id,
      ...(action === "publish"
        ? { startsAt: startsAtIso, endsAt: endsAtIso }
        : {}),
      reason: reason.trim(),
      idempotencyKey: crypto.randomUUID(),
    });
  }

  const scheduledStartIso = startsAt
    ? shanghaiLocalInputToIso(startsAt)
    : null;
  const dirty =
    selected &&
    (title !== selected.title ||
      body !== selected.body ||
      kind !== selected.kind ||
      audience !== selected.audience ||
      Number(priority) !== selected.priority);

  return (
    <div className="mx-auto w-full max-w-[1180px] px-4 py-5 sm:px-6 lg:px-8">
      <AdminPageHeader
        eyebrow="运营与规章"
        title="通知与公告"
        description="一套模型同时承载全站横幅、首页提示、页面指引、必要弹层与通知中心；可排期、可暂停、可确认、可撤回。"
        actions={
          <Button type="button" onClick={() => openEditor()}>
            <Plus className="size-4" />新建草稿
          </Button>
        }
      />

      {notice ? (
        <p role="status" className="mt-4 rounded-[12px] bg-primary/10 px-3 py-2 text-sm text-primary">
          {notice}
        </p>
      ) : null}

      <section className="mt-5 grid gap-3 sm:grid-cols-3">
        <div className="rounded-[16px] border border-border/70 bg-card p-4">
          <p className="text-xs text-muted-foreground">正在展示/已排期</p>
          <p className="mt-1 text-2xl font-black">{counts.live}</p>
        </div>
        <div className="rounded-[16px] border border-border/70 bg-card p-4">
          <p className="text-xs text-muted-foreground">已暂停</p>
          <p className="mt-1 text-2xl font-black">{counts.paused}</p>
        </div>
        <div className="rounded-[16px] border border-border/70 bg-card p-4">
          <p className="text-xs text-muted-foreground">待发布草稿</p>
          <p className="mt-1 text-2xl font-black">{counts.draft}</p>
        </div>
      </section>

      <section className="mt-5 overflow-hidden rounded-[18px] border border-border/70 bg-card">
        {query.isLoading ? (
          <AdminTableSkeleton rows={4} columns={3} />
        ) : items.length ? (
          <div className="divide-y divide-border/60">
            {items.map((item) => (
              <article key={item.id} className="grid gap-3 p-4 transition-colors hover:bg-secondary/40 sm:grid-cols-[1fr_auto] sm:items-center sm:p-5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <AdminPill tone={item.status === "published" ? "success" : item.status === "draft" ? "neutral" : "warning"}>
                      {announcementStatusLabels[item.status]}
                    </AdminPill>
                    <span className="text-[11px] font-semibold text-primary">
                      {announcementKindLabels[item.kind]} · {announcementAudienceLabels[item.audience]}
                    </span>
                    {item.placements.map((placement) => (
                      <span key={placement} className="rounded-full bg-secondary px-2 py-0.5 text-[10px] text-muted-foreground">
                        {announcementPlacementLabels[placement]}
                      </span>
                    ))}
                  </div>
                  <h2 className="mt-2 font-bold">{item.title}</h2>
                  <AnnouncementBody className="mt-1 line-clamp-3 text-sm leading-6 text-muted-foreground">{item.body}</AnnouncementBody>
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    v{item.version} · 优先级 {item.priority}
                    {item.cta ? ` · CTA→${item.cta.path}` : ""}
                    {!item.dismissible ? " · 不可关闭" : ""}
                    {item.requireAck ? " · 需确认" : ""} · {new Date(item.updatedAt).toLocaleString("zh-CN")}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 sm:max-w-[260px] sm:justify-end">
                  {item.status === "draft" ? (
                    <>
                      <Button type="button" size="sm" variant="outline" onClick={() => openEditor(item)}>
                        <Pencil className="size-4" />编辑
                      </Button>
                      <Button type="button" size="sm" onClick={() => openSchedule(item)}>
                        <Send className="size-4" />发布/排期
                      </Button>
                    </>
                  ) : ["scheduled", "published"].includes(item.status) ? (
                    <>
                      <Button type="button" size="sm" variant="outline" onClick={() => { setSelected(item); setReason(""); setLifecycleAction("pause"); }}>
                        <Pause className="size-4" />暂停
                      </Button>
                      <Button type="button" size="sm" variant="destructive" onClick={() => { setSelected(item); setReason(""); setLifecycleAction("withdraw"); }}>
                        <StopCircle className="size-4" />撤回
                      </Button>
                    </>
                  ) : item.status === "paused" ? (
                    <>
                      <Button type="button" size="sm" onClick={() => { setSelected(item); setReason(""); setLifecycleAction("resume"); }}>
                        <Play className="size-4" />恢复
                      </Button>
                      <Button type="button" size="sm" variant="destructive" onClick={() => { setSelected(item); setReason(""); setLifecycleAction("withdraw"); }}>
                        <StopCircle className="size-4" />撤回
                      </Button>
                    </>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        ) : (
          <AdminTableEmpty
            title="还没有公告"
            description="新建草稿后可立即发布或排期，支持全站横幅、弹层与通知中心。"
            action={<Button type="button" onClick={() => openEditor()}><Plus className="size-4" />新建草稿</Button>}
          />
        )}
      </section>

      <MockSheet
        open={editorOpen}
        title={selected ? "编辑公告草稿" : "新建公告草稿"}
        description="每次保存生成新版本；发布后不允许原地篡改。CTA 仅支持站内路径。"
        surface="solid"
        onClose={() => !mutation.isPending && setEditorOpen(false)}
        footer={
          <Button
            type="button"
            className="w-full"
            disabled={mutation.isPending || title.trim().length < 2 || body.trim().length < 2 || reason.trim().length < 8 || placements.length === 0}
            onClick={saveDraft}
          >
            {mutation.isPending ? "保存中…" : "保存草稿版本"}
          </Button>
        }
      >
        <div className="grid gap-4">
          <label className="grid gap-1.5 text-sm font-semibold">标题<Input value={title} maxLength={100} onChange={(event) => setTitle(event.target.value)} /></label>
          <label className="grid gap-1.5 text-sm font-semibold">内容<Textarea value={body} maxLength={2000} className="min-h-36 whitespace-pre-wrap" onChange={(event) => setBody(event.target.value)} /></label>
          <fieldset className="grid gap-2 rounded-[12px] border border-border/60 p-3">
            <legend className="px-1 text-sm font-semibold">展示位置（可多选）</legend>
            <div className="grid grid-cols-2 gap-2">
              {ANNOUNCEMENT_PLACEMENTS.map((value) => (
                <label key={value} className="flex min-h-11 items-center gap-2 rounded-[10px] bg-secondary/40 px-3 text-sm">
                  <input
                    type="checkbox"
                    checked={placements.includes(value)}
                    onChange={() => togglePlacement(value)}
                  />
                  {announcementPlacementLabels[value]}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid grid-cols-2 gap-3">
            <label className="grid gap-1.5 text-sm font-semibold">CTA 文案（可选）<Input value={ctaLabel} maxLength={40} placeholder="例如 去完成认证" onChange={(event) => setCtaLabel(event.target.value)} /></label>
            <label className="grid gap-1.5 text-sm font-semibold">CTA 站内路径（可选）<Input value={ctaPath} maxLength={200} placeholder="/verify" onChange={(event) => setCtaPath(event.target.value)} /></label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex min-h-11 items-center gap-2 rounded-[12px] bg-secondary/40 px-3 text-sm">
              <input type="checkbox" checked={dismissible && !requireAck} disabled={requireAck || kind === "required"} onChange={(event) => setDismissible(event.target.checked)} />
              允许用户关闭
            </label>
            <label className="flex min-h-11 items-center gap-2 rounded-[12px] bg-secondary/40 px-3 text-sm">
              <input type="checkbox" checked={requireAck || kind === "required"} disabled={kind === "required"} onChange={(event) => setRequireAck(event.target.checked)} />
              需要用户确认
            </label>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-[12px] bg-secondary/45 px-3 py-2">
            <p className="text-xs text-muted-foreground">{dirty ? "有尚未保存的修改" : "当前内容已保存"}</p>
            <Button type="button" size="sm" variant="outline" disabled={!title.trim() || !body.trim()} onClick={() => setPreviewOpen(true)}><Eye className="size-4" />预览</Button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="grid gap-1.5 text-sm font-semibold">类型
              <select className="min-h-11 rounded-[12px] border border-input bg-background px-3 text-sm" value={kind} onChange={(event) => setKind(event.target.value as AnnouncementKind)}>
                {Object.entries(announcementKindLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <label className="grid gap-1.5 text-sm font-semibold">受众
              <select className="min-h-11 rounded-[12px] border border-input bg-background px-3 text-sm" value={audience} onChange={(event) => setAudience(event.target.value as AnnouncementAudience)}>
                {Object.entries(announcementAudienceLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
          </div>
          <label className="grid gap-1.5 text-sm font-semibold">优先级（0–100）<Input type="number" min={0} max={100} value={priority} onChange={(event) => setPriority(event.target.value)} /></label>
          <label className="grid gap-1.5 text-sm font-semibold">操作原因<Textarea value={reason} className="min-h-20" placeholder="至少 8 个字，写入审计记录" onChange={(event) => setReason(event.target.value)} /></label>
        </div>
      </MockSheet>

      <MockSheet
        open={scheduleOpen}
        title="发布或排期公告"
        description="留空开始时间即立即发布；结束时间可选。"
        surface="solid"
        onClose={() => !mutation.isPending && setScheduleOpen(false)}
        footer={
          <Button type="button" className="w-full" disabled={mutation.isPending || reason.trim().length < 8} onClick={() => transition("publish")}>
            <CalendarClock className="size-4" />{scheduledStartIso && new Date(scheduledStartIso) > new Date() ? "确认排期" : "立即发布"}
          </Button>
        }
      >
        <div className="grid gap-4">
          <div className="rounded-[14px] bg-secondary/40 p-3"><p className="text-sm font-bold">{selected?.title}</p><AnnouncementBody className="mt-1 text-xs leading-5 text-muted-foreground">{selected?.body ?? ""}</AnnouncementBody></div>
          <CampusDateTimeField label="开始时间" value={startsAt} description="留空即按当前北京时间立即发布。" onValueChange={setStartsAt} />
          <CampusDateTimeField label="结束时间（可选）" value={endsAt} description="到达该北京时间后停止继续展示公告。" onValueChange={setEndsAt} />
          <label className="grid gap-1.5 text-sm font-semibold">发布原因<Textarea value={reason} className="min-h-20" placeholder="至少 8 个字，写入审计记录" onChange={(event) => setReason(event.target.value)} /></label>
        </div>
      </MockSheet>

      <MockSheet
        open={previewOpen}
        title="公告预览"
        description="此处与用户端公告详情使用同一换行和段落规则；预览不会发布公告。"
        surface="solid"
        onClose={() => setPreviewOpen(false)}
      >
        <article className="overflow-hidden rounded-[20px] border border-border/70 bg-card">
          <header className="border-b border-border/60 bg-primary/[0.045] p-5">
            <p className="text-xs font-bold text-primary">校园同学圈 · {announcementKindLabels[kind]} · {placements.map((p) => announcementPlacementLabels[p]).join("、")}</p>
            <h2 className="mt-2 text-xl font-black">{title || "未填写标题"}</h2>
          </header>
          <AnnouncementBody className="p-5 text-[15px] leading-8 text-foreground">{body || "未填写内容"}</AnnouncementBody>
          {ctaLabel.trim() && ctaPath.trim() ? (
            <p className="px-5 pb-5 text-sm font-semibold text-primary">{ctaLabel.trim()} → {ctaPath.trim()}</p>
          ) : null}
        </article>
      </MockSheet>

      <MockDialog
        open={Boolean(lifecycleAction && selected && !editorOpen && !scheduleOpen)}
        title={lifecycleAction ? `${lifecycleLabels[lifecycleAction]}这条公告？` : "公告操作"}
        description={
          lifecycleAction === "withdraw"
            ? "撤回后立即停止新展示，已发布记录和审计时间线仍保留。"
            : lifecycleAction === "pause"
              ? "暂停期间用户端不再展示，可随时恢复，审计记录保留。"
              : "恢复后按原排期继续展示，审计记录保留。"
        }
        onClose={() => !mutation.isPending && (setLifecycleAction(null), setSelected(null))}
        actions={
          <>
            <Button type="button" variant="outline" onClick={() => { setLifecycleAction(null); setSelected(null); }}>取消</Button>
            <Button
              type="button"
              variant={lifecycleAction === "withdraw" ? "destructive" : "default"}
              disabled={mutation.isPending || reason.trim().length < 8 || !lifecycleAction}
              onClick={() => lifecycleAction && transition(lifecycleAction)}
            >
              确认{lifecycleAction ? lifecycleLabels[lifecycleAction] : ""}
            </Button>
          </>
        }
      >
        <Textarea value={reason} className="min-h-24" placeholder="至少 8 个字，说明操作原因（写入审计）" onChange={(event) => setReason(event.target.value)} />
      </MockDialog>
    </div>
  );
}
