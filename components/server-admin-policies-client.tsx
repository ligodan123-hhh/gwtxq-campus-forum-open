"use client";

import { useEffect, useMemo, useState } from "react";
import { adminToast } from "@/components/admin-polish";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  BookOpenText,
  CheckCircle2,
  Clock3,
  FilePenLine,
  Plus,
} from "lucide-react";

import {
  AdminPageHeader,
  AdminStatusNotice,
} from "@/components/admin-shell";
import { MockDialog } from "@/components/mock-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ApiClientError, apiRequest } from "@/lib/api-client";
import type { PlatformPolicyVersionViewModel } from "@/lib/management";
import { cn } from "@/lib/utils";

type PoliciesResponse = {
  items: PlatformPolicyVersionViewModel[];
};

function dateText(value: string | null) {
  if (!value) return "尚未发布";
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

const statusLabel = {
  draft: "草稿",
  published: "当前生效",
  replaced: "历史版本",
} as const;

export function ServerAdminPoliciesClient() {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [content, setContent] = useState("");
  const [requiresAcknowledgement, setRequiresAcknowledgement] = useState(false);
  const [reason, setReason] = useState("");
  const [publishOpen, setPublishOpen] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (notice) adminToast(notice, /失败|错误|不能|拒绝|无法/.test(notice) ? "danger" : "success");
  }, [notice]);

  const query = useQuery({
    queryKey: ["admin", "platform-policies"],
    queryFn: () =>
      apiRequest<PoliciesResponse>("/api/admin/policies"),
  });
  const items = query.data?.items ?? [];
  const selected = useMemo(
    () => items.find((item) => item.id === selectedId) ?? items[0] ?? null,
    [items, selectedId],
  );
  const current = items.find((item) => item.status === "published") ?? null;

  useEffect(() => {
    if (creating) return;
    if (!selected) {
      setTitle("");
      setSummary("");
      setContent("");
      return;
    }
    setSelectedId(selected.id);
    setTitle(selected.title);
    setSummary(selected.summary);
    setContent(selected.content);
    setRequiresAcknowledgement(selected.requiresAcknowledgement);
  }, [creating, selected]);

  const save = useMutation({
    mutationFn: () =>
      apiRequest<PoliciesResponse>("/api/admin/policies", {
        method: "POST",
        body: JSON.stringify(
          creating
            ? {
                action: "create_draft",
                title,
                summary,
                content,
                requiresAcknowledgement,
                reason,
                idempotencyKey: crypto.randomUUID(),
              }
            : {
                action: "update_draft",
                id: selected?.id,
                title,
                summary,
                content,
                requiresAcknowledgement,
                reason,
                idempotencyKey: crypto.randomUUID(),
              },
        ),
      }),
    onSuccess: async (data) => {
      const draft = data.items.find((item) => item.status === "draft");
      setCreating(false);
      setSelectedId(draft?.id ?? data.items[0]?.id ?? null);
      setNotice("社区规范草稿已保存，修改记录已写入审计。");
      setReason("");
      await query.refetch();
    },
    onError: (error) =>
      setNotice(
        error instanceof ApiClientError
          ? error.message
          : "社区规范保存失败，请稍后重试。",
      ),
  });

  const publish = useMutation({
    mutationFn: () =>
      apiRequest<PoliciesResponse>("/api/admin/policies", {
        method: "POST",
        body: JSON.stringify({
          action: "publish",
          id: selected?.id,
          reason,
          idempotencyKey: crypto.randomUUID(),
        }),
      }),
    onSuccess: async () => {
      setPublishOpen(false);
      setNotice("新版本已发布，上一版本已转为只读历史。");
      setReason("");
      await query.refetch();
    },
    onError: (error) =>
      setNotice(
        error instanceof ApiClientError
          ? error.message
          : "发布失败，请稍后重试。",
      ),
  });

  function beginDraft() {
    setCreating(true);
    setSelectedId(null);
    setTitle(current?.title ?? "校园同学圈社区规范");
    setSummary(current?.summary ?? "共同维护真实、友善、安全的校园交流环境。");
    setContent(current?.content ?? "");
    setRequiresAcknowledgement(false);
    setReason("");
    setNotice("");
  }

  const editable = creating || selected?.status === "draft";
  const canSave =
    editable &&
    title.trim().length >= 2 &&
    content.trim().length >= 20 &&
    reason.trim().length >= 8;

  return (
    <main className="min-w-0 px-4 pb-16 pt-5 sm:px-6 lg:px-8 lg:pt-7">
      <div className="mx-auto max-w-[1180px]">
        <AdminPageHeader
          eyebrow="运营与规章"
          title="社区规范"
          description="平台规范使用版本化发布。历史版本不可改写，圈子规则不能覆盖平台安全规范。"
          actions={
            <Button
              type="button"
              variant="outline"
              disabled={items.some((item) => item.status === "draft")}
              onClick={beginDraft}
            >
              <Plus className="size-4" />
              新建版本
            </Button>
          }
        />
        <AdminStatusNotice
          className="mt-5"
          tone={notice.includes("失败") ? "danger" : "success"}
        >
          {notice}
        </AdminStatusNotice>

        <div className="mt-6 grid min-w-0 gap-5 xl:grid-cols-[300px_minmax(0,1fr)]">
          <aside className="overflow-hidden rounded-[14px] border border-border/70 bg-card">
            <div className="border-b border-border/60 px-4 py-3">
              <h2 className="text-sm font-semibold">版本记录</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                {items.length} 个版本
              </p>
            </div>
            {query.isLoading ? (
              <div className="space-y-2 p-3">
                {[0, 1, 2].map((item) => (
                  <div
                    key={item}
                    className="h-20 animate-pulse rounded-[10px] bg-secondary"
                  />
                ))}
              </div>
            ) : items.length ? (
              <div className="divide-y divide-border/60">
                {items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={cn(
                      "w-full px-4 py-3 text-left transition-colors hover:bg-secondary/45",
                      !creating && selected?.id === item.id && "bg-secondary/65",
                    )}
                    onClick={() => {
                      setCreating(false);
                      setSelectedId(item.id);
                      setReason("");
                    }}
                  >
                    <span className="flex items-center justify-between gap-3">
                      <strong className="text-sm">版本 {item.version}</strong>
                      <span
                        className={cn(
                          "text-[11px] font-semibold",
                          item.status === "published"
                            ? "text-primary"
                            : "text-muted-foreground",
                        )}
                      >
                        {statusLabel[item.status]}
                      </span>
                    </span>
                    <span className="mt-1 block truncate text-xs text-muted-foreground">
                      {item.title}
                    </span>
                    <span className="mt-1 block text-[11px] text-muted-foreground">
                      {dateText(item.publishedAt ?? item.updatedAt)}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="px-5 py-10 text-center">
                <BookOpenText className="mx-auto size-6 text-muted-foreground" />
                <p className="mt-3 text-sm font-semibold">尚无规范版本</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  新建首个草稿后再发布。
                </p>
              </div>
            )}
          </aside>

          <section className="min-w-0 rounded-[14px] border border-border/70 bg-card p-4 sm:p-5">
            {creating || selected ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-primary">
                      {creating
                        ? "新版本草稿"
                        : `版本 ${selected?.version} · ${selected ? statusLabel[selected.status] : ""}`}
                    </p>
                    <h2 className="mt-1 text-lg font-semibold">
                      {editable ? "编辑规范内容" : "查看只读历史"}
                    </h2>
                  </div>
                  {selected?.status === "published" ? (
                    <span className="inline-flex items-center gap-1.5 rounded-[8px] bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">
                      <CheckCircle2 className="size-3.5" />
                      全站生效中
                    </span>
                  ) : selected?.status === "replaced" ? (
                    <span className="inline-flex items-center gap-1.5 rounded-[8px] bg-secondary px-2.5 py-1 text-xs text-muted-foreground">
                      <Clock3 className="size-3.5" />
                      历史版本
                    </span>
                  ) : null}
                </div>
                <div className="mt-5 grid gap-4">
                  <label className="grid gap-1.5 text-xs font-semibold">
                    标题
                    <Input
                      value={title}
                      readOnly={!editable}
                      onChange={(event) => setTitle(event.target.value)}
                    />
                  </label>
                  {editable ? (
                    <label className="flex cursor-pointer items-start gap-3 rounded-[12px] bg-secondary/40 p-3 text-xs leading-5">
                      <input
                        type="checkbox"
                        className="mt-0.5 size-4 accent-[hsl(var(--primary))]"
                        checked={requiresAcknowledgement}
                        onChange={(event) => setRequiresAcknowledgement(event.target.checked)}
                      />
                      <span>
                        <strong className="block text-foreground">这是重大更新，要求已登录用户确认</strong>
                        <span className="mt-0.5 block text-muted-foreground">发布后会显示一次性确认页，并按用户和版本保存回执。</span>
                      </span>
                    </label>
                  ) : selected?.requiresAcknowledgement ? (
                    <p className="rounded-[10px] bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">该版本发布时要求用户确认。</p>
                  ) : null}
                  <label className="grid gap-1.5 text-xs font-semibold">
                    摘要
                    <Input
                      value={summary}
                      readOnly={!editable}
                      onChange={(event) => setSummary(event.target.value)}
                    />
                  </label>
                  <label className="grid gap-1.5 text-xs font-semibold">
                    正文
                    <Textarea
                      value={content}
                      readOnly={!editable}
                      className="min-h-[360px] resize-y leading-7"
                      onChange={(event) => setContent(event.target.value)}
                    />
                  </label>
                  {editable ? (
                    <label className="grid gap-1.5 text-xs font-semibold">
                      本次修改理由
                      <Input
                        value={reason}
                        placeholder="至少 8 个字，将写入审计记录"
                        onChange={(event) => setReason(event.target.value)}
                      />
                    </label>
                  ) : (
                    <p className="text-xs leading-5 text-muted-foreground">
                      {selected?.publishedBy
                        ? `${selected.publishedBy.nickname} 于 ${dateText(selected.publishedAt)} 发布`
                        : "该版本未发布"}
                    </p>
                  )}
                </div>
                {editable ? (
                  <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-border/60 pt-4">
                    {creating ? (
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => {
                          setCreating(false);
                          setSelectedId(items[0]?.id ?? null);
                        }}
                      >
                        取消
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      variant="outline"
                      disabled={!canSave || save.isPending}
                      onClick={() => save.mutate()}
                    >
                      <FilePenLine className="size-4" />
                      {save.isPending ? "保存中" : "保存草稿"}
                    </Button>
                    {!creating && selected?.status === "draft" ? (
                      <Button
                        type="button"
                        disabled={
                          reason.trim().length < 8 || publish.isPending
                        }
                        onClick={() => setPublishOpen(true)}
                      >
                        发布并替换当前版本
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </>
            ) : (
              <div className="flex min-h-[420px] flex-col items-center justify-center text-center">
                <BookOpenText className="size-7 text-muted-foreground" />
                <p className="mt-3 text-sm font-semibold">
                  从首个规范草稿开始
                </p>
                <Button type="button" className="mt-4" onClick={beginDraft}>
                  <Plus className="size-4" />
                  新建草稿
                </Button>
              </div>
            )}
          </section>
        </div>
      </div>

      <MockDialog
        open={publishOpen}
        variant="confirm"
        title="发布这版社区规范？"
        description="发布后会立即成为全站当前规范，上一版本转为只读历史。身份认证、处罚和权限规则不会被正文自动改写。"
        onClose={() => setPublishOpen(false)}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => setPublishOpen(false)}
            >
              取消
            </Button>
            <Button
              type="button"
              disabled={
                reason.trim().length < 8 || publish.isPending
              }
              onClick={() => publish.mutate()}
            >
              {publish.isPending ? "发布中" : "确认发布"}
            </Button>
          </>
        }
      />
    </main>
  );
}
