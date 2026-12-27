"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, Database, LoaderCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import { readMediaBlob } from "@/lib/media-repository";

type LocalMedia = {
  id: string;
  ownerId: string;
  purpose: "post" | "comment" | "message" | "avatar" | "cover";
  mimeType: "image/jpeg" | "image/png" | "image/webp" | "image/gif";
  size: number;
  width: number;
  height: number;
  fileName: string;
};
type MigrationReport = {
  users: number;
  posts: number;
  comments: number;
  likes: number;
  saves: number;
  circles: number;
  conversations: number;
  messages: number;
  workflows: number;
  notifications: number;
  badges: number;
  preferences: number;
  drafts: number;
  relationships: number;
  reviews: number;
  activity: number;
  mediaPending: number;
  skipped: string[];
  repeated?: boolean;
};
type MediaReference = { kind: "post" | "comment" | "message"; legacyId: string; position: number };

function extension(asset: LocalMedia) {
  return asset.mimeType === "image/jpeg" ? "jpg" : asset.mimeType.split("/")[1];
}

export function MigrationClient() {
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [report, setReport] = useState<MigrationReport | null>(null);
  const [error, setError] = useState("");

  async function migrate() {
    setBusy(true);
    setError("");
    setReport(null);
    try {
      const stateRaw = localStorage.getItem("gdufs-mock-store-v1");
      if (!stateRaw) throw new Error("当前浏览器没有可迁移的 V4 数据。");
      const usersRaw = localStorage.getItem("gdufs-users") ?? "[]";
      const state = JSON.parse(stateRaw) as Record<string, unknown>;
      const users = JSON.parse(usersRaw) as Record<string, unknown>[];
      const fingerprintBuffer = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(`${usersRaw}:${stateRaw}`),
      );
      const fingerprint = Array.from(
        new Uint8Array(fingerprintBuffer),
        (byte) => byte.toString(16).padStart(2, "0"),
      ).join("");
      setProgress("正在导入账号、帖子和互动…");
      const nextReport = await apiRequest<MigrationReport>(
        "/api/migrations/mock-v4",
        {
          method: "POST",
          headers: { "x-migration-secret": secret },
          body: JSON.stringify({ action: "state", fingerprint, users, state }),
        },
      );
      const media = Object.values(
        (state.mediaAssets ?? {}) as Record<string, LocalMedia>,
      );
      const mediaRefs = new Map<string, MediaReference[]>();
      const localPosts = [
        ...((state.myPosts ?? []) as Array<{
          detailId?: string;
          id?: string;
          mediaAssetIds?: string[];
        }>),
        ...((state.functionPosts ?? []) as Array<{
          detailId?: string;
          id?: string;
          mediaAssetIds?: string[];
        }>),
      ];
      localPosts.forEach((post) =>
        (post.mediaAssetIds ?? []).forEach((mediaId, position) =>
          mediaRefs.set(
            mediaId,
            [
              ...(mediaRefs.get(mediaId) ?? []),
              { kind: "post" as const, legacyId: post.detailId ?? post.id ?? "", position },
            ].filter((ref) => ref.legacyId),
          ),
        ),
      );
      const localComments = (state.myComments ?? []) as Array<{ id?: string; mediaAssetIds?: string[] }>;
      localComments.forEach((comment) => (comment.mediaAssetIds ?? []).forEach((mediaId, position) => { if (comment.id) mediaRefs.set(mediaId, [...(mediaRefs.get(mediaId) ?? []), { kind: "comment", legacyId: comment.id, position }]); }));
      const viewerStates = (state.viewerStateByUser ?? {}) as Record<string, { conversations?: Array<{ messages?: Array<{ id?: string; mediaAssetIds?: string[] }> }> }>;
      const conversations = [...Object.values(viewerStates).flatMap((viewer) => viewer.conversations ?? []), ...((state.conversations ?? []) as Array<{ messages?: Array<{ id?: string; mediaAssetIds?: string[] }> }>)];
      conversations.forEach((conversation) => (conversation.messages ?? []).forEach((message) => (message.mediaAssetIds ?? []).forEach((mediaId, position) => { if (message.id) mediaRefs.set(mediaId, [...(mediaRefs.get(mediaId) ?? []), { kind: "message", legacyId: message.id, position }]); })));
      let uploaded = 0;
      for (const asset of media) {
        const blob = await readMediaBlob(asset.id);
        if (!blob) {
          nextReport.skipped.push(`图片 ${asset.fileName} 缺少本地 Blob`);
          continue;
        }
        setProgress(`正在迁移图片 ${uploaded + 1}/${media.length}…`);
        const prepared = await apiRequest<{
          uploadUrl?: string;
          completed: boolean;
          missingRefs?: string[];
        }>("/api/migrations/mock-v4", {
          method: "POST",
          headers: { "x-migration-secret": secret },
          body: JSON.stringify({
            action: "prepareMedia",
            legacyId: asset.id,
            ownerLegacyId: asset.ownerId,
            mimeType: asset.mimeType,
            byteSize: asset.size,
            purpose: asset.purpose,
            extension: extension(asset),
            refs: mediaRefs.get(asset.id) ?? [],
          }),
        });
        for (const missing of prepared.missingRefs ?? []) nextReport.skipped.push(`图片 ${asset.fileName} 的引用 ${missing} 未找到`);
        if (!prepared.completed && prepared.uploadUrl) {
          const response = await fetch(prepared.uploadUrl, {
            method: "PUT",
            headers: { "content-type": asset.mimeType },
            body: blob,
          });
          if (!response.ok) {
            nextReport.skipped.push(`图片 ${asset.fileName} 上传失败`);
            continue;
          }
          await apiRequest("/api/migrations/mock-v4", {
            method: "POST",
            headers: { "x-migration-secret": secret },
            body: JSON.stringify({
              action: "completeMedia",
              legacyId: asset.id,
              width: asset.width,
              height: asset.height,
            }),
          });
        }
        uploaded += 1;
      }
      setProgress(`迁移完成，已处理 ${uploaded} 张图片。`);
      setReport({
        ...nextReport,
        mediaPending: Math.max(0, media.length - uploaded),
      });
    } catch (caught) {
      setError(
        caught instanceof ApiClientError || caught instanceof Error
          ? caught.message
          : "迁移失败。",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto min-h-dvh w-full max-w-[520px] px-4 pb-28 pt-3">
      <header className="flex min-h-14 items-center gap-2">
        <Button asChild variant="ghost" size="icon">
          <Link href="/settings">
            <ArrowLeft className="size-5" />
          </Link>
        </Button>
        <div>
          <h1 className="text-lg font-semibold">迁移本地 V4 数据</h1>
          <p className="text-xs text-muted-foreground">
            可重复执行，不会重复创建相同记录
          </p>
        </div>
      </header>
      <section className="theme-card mt-4 grid gap-4 rounded-[22px] p-4">
        <span className="flex size-12 items-center justify-center rounded-[15px] bg-primary/10 text-primary">
          <Database className="size-6" />
        </span>
        <div>
          <h2 className="font-semibold">导入当前浏览器数据</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            将账号、资料偏好、帖子、圈子、互动、会话、任务、徽章与 IndexedDB 图片迁移到 Neon 和 R2。原数据只保留为备份。
          </p>
        </div>
        <label className="grid gap-1.5 text-sm font-medium">
          迁移密钥
          <Input
            type="password"
            value={secret}
            onChange={(event) => setSecret(event.target.value)}
            placeholder="MIGRATION_SECRET"
          />
        </label>
        <Button
          type="button"
          className="h-12 rounded-[14px]"
          disabled={busy || secret.length < 32}
          onClick={() => void migrate()}
        >
          {busy ? (
            <LoaderCircle className="size-4 animate-spin" />
          ) : (
            <Database className="size-4" />
          )}
          开始迁移
        </Button>
        {progress ? (
          <p role="status" className="text-sm text-primary">
            {progress}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </section>
      {report ? (
        <section className="theme-card mt-4 rounded-[22px] p-4">
          <h2 className="font-semibold">迁移报告</h2>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
            {([[report.users, "账号"], [report.posts, "帖子"], [report.comments, "评论"], [report.circles, "圈子"], [report.conversations, "会话"], [report.messages, "消息"], [report.workflows, "流程"], [report.notifications, "通知"], [report.badges, "徽章"], [report.relationships, "关系"], [report.drafts, "草稿"], [report.mediaPending, "待处理图片"]] as const).map(([value, label]) => <Stat key={label} value={value} label={label} />)}
          </div>
          {report.skipped.length ? (
            <details className="mt-4 text-sm">
              <summary className="cursor-pointer font-medium text-destructive">
                {report.skipped.length} 项需要处理或重试
              </summary>
              <ul className="mt-2 grid gap-1 text-xs text-muted-foreground">
                {report.skipped.map((item, index) => (
                  <li key={`${item}-${index}`}>{item}</li>
                ))}
              </ul>
            </details>
          ) : (
            <p className="mt-4 text-sm text-primary">没有发现未迁移项目。</p>
          )}
          <Button type="button" variant="outline" className="mt-4 w-full rounded-[13px]" disabled={busy} onClick={() => void migrate()}>重新检查并重试失败项</Button>
        </section>
      ) : null}
    </div>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <div className="rounded-[12px] bg-secondary/45 p-2">
      <p className="text-lg font-bold tabular-nums">{value}</p>
      <p className="text-muted-foreground">{label}</p>
    </div>
  );
}
