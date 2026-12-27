"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowLeft, Database, Download, LoaderCircle, ShieldAlert, Trash2, Undo2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { MockDialog } from "@/components/mock-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiClientError, apiRequest } from "@/lib/api-client";

type RequestStatus = {
  coolingDays: number;
  deletion: null | {
    id: string;
    status: "pending" | "cancelled" | "held" | "processing" | "completed";
    mediaPolicy: "keep" | "delete";
    requestedAt: string;
    dueAt: string;
    cancelledAt: string | null;
    processedAt: string | null;
    holdReason: string;
  };
  exports: Array<{
    id: string;
    status: "pending" | "processing" | "ready" | "expired" | "failed";
    requestedAt: string;
    readyAt: string | null;
    expiresAt: string | null;
    downloadedAt: string | null;
    downloadUrl: string | null;
  }>;
};

function dateTime(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

export function DataRequestsClient() {
  const [dialog, setDialog] = useState<"request" | "cancel" | null>(null);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [mediaPolicy, setMediaPolicy] = useState<"keep" | "delete">("keep");
  const [notice, setNotice] = useState("");
  const status = useQuery({
    queryKey: ["me", "data-requests"],
    queryFn: () => apiRequest<RequestStatus>("/api/me/data-requests"),
  });
  const deletionMutation = useMutation({
    mutationFn: (action: "request" | "cancel") =>
      apiRequest("/api/me/data-requests/deletion", {
        method: "POST",
        body: JSON.stringify({ action, currentPassword: password, idempotencyKey: crypto.randomUUID(), ...(action === "request" ? { mediaPolicy } : {}) }),
      }),
    onSuccess: async (_, action) => {
      setDialog(null);
      setPassword("");
      setConfirmation("");
      setMediaPolicy("keep");
      setNotice(action === "request" ? "注销申请已提交，冷静期内可随时取消。" : "注销申请已取消，账号恢复正常使用。" );
      await status.refetch();
    },
    onError: (error) => setNotice(error instanceof ApiClientError ? error.message : "操作失败，请稍后重试。"),
  });
  const exportMutation = useMutation({
    mutationFn: () => apiRequest<{ id: string }>("/api/me/data-requests/exports", {
      method: "POST",
      body: JSON.stringify({ idempotencyKey: crypto.randomUUID() }),
    }),
    onSuccess: async () => {
      setNotice("数据导出已生成，可在下方安全下载。导出文件会自动过期。" );
      await status.refetch();
    },
    onError: (error) => setNotice(error instanceof ApiClientError ? error.message : "导出请求失败，请稍后重试。"),
  });

  async function download(item: RequestStatus["exports"][number]) {
    if (!item.downloadUrl) return;
    try {
      const payload = await apiRequest<Record<string, unknown>>(item.downloadUrl);
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `campus-community-export-${item.id}.json`;
      anchor.click();
      URL.revokeObjectURL(url);
      await status.refetch();
    } catch (error) {
      setNotice(error instanceof ApiClientError ? error.message : "下载失败，请稍后重试。" );
    }
  }

  const activeDeletion = status.data?.deletion && ["pending", "held", "processing"].includes(status.data.deletion.status)
    ? status.data.deletion
    : null;

  return (
    <div className="mx-auto min-h-dvh w-full max-w-[520px] px-4 pb-28 pt-3">
      <header className="flex min-h-12 items-center gap-2">
        <Button asChild variant="ghost" size="icon" className="rounded-[12px]"><Link href="/settings/security"><ArrowLeft className="size-5" /></Link></Button>
        <div><h1 className="text-lg font-semibold">我的数据与账号注销</h1><p className="text-xs text-muted-foreground">统一查看请求状态</p></div>
      </header>

      <section className="theme-card mt-4 rounded-[22px] p-4">
        <div className="flex items-start gap-3"><span className="grid size-11 shrink-0 place-items-center rounded-[13px] bg-primary/10 text-primary"><Database className="size-5" /></span><div><h2 className="font-bold">下载我的数据</h2><p className="mt-1 text-sm leading-6 text-muted-foreground">生成 JSON 与清单，包含你的账号、资料、内容、关系、圈子、协作记录和你参与会话中的消息；不会附带其他用户的私密资料。</p></div></div>
        <Button type="button" variant="outline" className="mt-4 min-h-12 w-full rounded-[14px]" disabled={exportMutation.isPending} onClick={() => exportMutation.mutate()}>{exportMutation.isPending ? <LoaderCircle className="size-4 animate-spin" /> : <Download className="size-4" />}生成新的数据导出</Button>
        <div className="mt-4 grid gap-2">
          {status.data?.exports.length ? status.data.exports.map((item) => (
            <article key={item.id} className="rounded-[14px] border border-border/60 bg-background/70 p-3">
              <div className="flex items-center justify-between gap-3"><span><strong className="block text-sm">{item.status === "ready" ? "可下载" : item.status === "expired" ? "已过期" : item.status === "failed" ? "生成失败" : "生成中"}</strong><span className="mt-1 block text-xs text-muted-foreground">申请：{dateTime(item.requestedAt)}{item.expiresAt ? ` · 到期：${dateTime(item.expiresAt)}` : ""}</span></span>{item.downloadUrl ? <Button type="button" size="sm" className="min-h-10" onClick={() => void download(item)}>下载</Button> : null}</div>
            </article>
          )) : <p className="rounded-[14px] bg-secondary/50 px-3 py-4 text-center text-sm text-muted-foreground">还没有数据导出记录。</p>}
        </div>
      </section>

      <section className="theme-card mt-4 rounded-[22px] border-destructive/20 p-4">
        <div className="flex items-start gap-3"><span className="grid size-11 shrink-0 place-items-center rounded-[13px] bg-destructive/10 text-destructive"><ShieldAlert className="size-5" /></span><div><h2 className="font-bold">注销账号</h2><p className="mt-1 text-sm leading-6 text-muted-foreground">申请后进入 {status.data?.coolingDays ?? 14} 天冷静期，期间账号保持可登录但不能发布、评论、私信或互动。到期后删除私密资料并匿名化账号；公开内容和必要治理记录按策略保留。</p></div></div>
        {activeDeletion ? (
          <div className="mt-4 rounded-[14px] border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <strong>{activeDeletion.status === "held" ? "注销暂缓处理" : activeDeletion.status === "processing" ? "正在处理注销" : "注销冷静期中"}</strong>
            <p className="mt-1 leading-6">计划处理时间：{dateTime(activeDeletion.dueAt)}{activeDeletion.holdReason ? `。暂缓原因：${activeDeletion.holdReason}` : ""}</p>
            <p className="mt-1 leading-6">{activeDeletion.mediaPolicy === "delete" ? "历史图片：到期后从帖子与评论中移除并删除。" : "历史图片：保留，作者显示为「已注销用户」。"}</p>
            {activeDeletion.status !== "processing" ? <Button type="button" variant="outline" className="mt-3 min-h-11 bg-white" onClick={() => setDialog("cancel")}><Undo2 className="size-4" />取消注销</Button> : null}
          </div>
        ) : (
          <Button type="button" variant="destructive" className="mt-4 min-h-12 w-full rounded-[14px]" onClick={() => setDialog("request")}><Trash2 className="size-4" />申请注销账号</Button>
        )}
      </section>
      {notice ? <p role="status" className="mt-4 rounded-[14px] bg-secondary/60 px-3 py-3 text-sm leading-6">{notice}</p> : null}

      <MockDialog open={Boolean(dialog)} variant="confirm" title={dialog === "request" ? "确认申请注销账号？" : "确认取消注销？"} description={dialog === "request" ? "冷静期内社区写操作会被限制；到期处理前仍可取消。" : "取消后账号立即恢复正常使用。"} onClose={() => setDialog(null)} actions={<><Button type="button" variant="outline" onClick={() => setDialog(null)}>返回</Button><Button type="button" variant={dialog === "request" ? "destructive" : "default"} disabled={!password || (dialog === "request" && confirmation !== "注销账号") || deletionMutation.isPending} onClick={() => deletionMutation.mutate(dialog!)}>{deletionMutation.isPending ? "正在确认" : dialog === "request" ? "提交注销申请" : "取消注销"}</Button></>}>
        {dialog === "request" ? <fieldset className="grid gap-2">
          <legend className="text-sm font-semibold">历史图片如何处理</legend>
          {([{ value: "keep" as const, title: "保留历史内容", detail: "帖子与评论的图片、文字都保留，作者显示为「已注销用户」。" }, { value: "delete" as const, title: "删除历史图片", detail: "图片从帖子与评论中移除并物理删除，文字与评论区保留。" }]).map((option) => (
            <label key={option.value} className="flex cursor-pointer items-start gap-2 rounded-[12px] border border-border/60 p-3">
              <input type="radio" name="media-policy" value={option.value} checked={mediaPolicy === option.value} onChange={() => setMediaPolicy(option.value)} className="mt-1" />
              <span><strong className="block text-sm">{option.title}</strong><span className="mt-1 block text-xs leading-5 text-muted-foreground">{option.detail}</span></span>
            </label>
          ))}
        </fieldset> : null}
        {dialog === "request" ? <label className="grid gap-1.5 text-sm font-semibold">输入“注销账号”确认<Input value={confirmation} onChange={(event) => setConfirmation(event.target.value)} /></label> : null}
        <label className="mt-3 grid gap-1.5 text-sm font-semibold">当前密码<Input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} /></label>
      </MockDialog>
    </div>
  );
}
