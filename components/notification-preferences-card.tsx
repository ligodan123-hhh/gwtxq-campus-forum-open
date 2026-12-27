"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, LoaderCircle } from "lucide-react";
import { useState } from "react";

import { CustomSelect } from "@/components/ui/select";
import { useDatabaseBackend } from "@/components/server-state-provider";
import { apiRequest } from "@/lib/api-client";
import {
  NOTIFICATION_DND_RANGES,
  type NotificationPreferences,
  type NotificationPreferencesResponse,
} from "@/lib/notification-preferences";

const TOGGLES: Array<{ key: keyof Omit<NotificationPreferences, "dndRange">; label: string; hint: string }> = [
  { key: "enabled", label: "推送总开关", hint: "关闭后所有系统通知都不再提醒" },
  { key: "comments", label: "评论与回复", hint: "有人评论你的内容或回复你" },
  { key: "likes", label: "点赞", hint: "有人赞了你的内容" },
  { key: "messages", label: "私信", hint: "同学给你发私信" },
  { key: "follows", label: "关注", hint: "有人关注你" },
  { key: "announcements", label: "公告与系统", hint: "校园公告、审核结果" },
  { key: "activity", label: "活动提醒", hint: "报名与线下活动变更" },
];

export function NotificationPreferencesCard() {
  const databaseMode = useDatabaseBackend();
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState<keyof NotificationPreferences | null>(null);
  const [error, setError] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ["me", "notification-preferences"],
    queryFn: () => apiRequest<NotificationPreferencesResponse>("/api/me/notification-preferences"),
    enabled: databaseMode,
    staleTime: 30_000,
  });

  if (!databaseMode) return null;
  const preferences = query.data?.preferences;

  async function patch(update: Partial<NotificationPreferences>) {
    if (!preferences) return;
    const key = Object.keys(update)[0] as keyof NotificationPreferences;
    setSaving(key);
    setError(null);
    try {
      const next = await apiRequest<NotificationPreferencesResponse>("/api/me/notification-preferences", {
        method: "PATCH",
        body: JSON.stringify(update),
      });
      queryClient.setQueryData(["me", "notification-preferences"], next);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "保存失败，请稍后再试。");
    } finally {
      setSaving(null);
    }
  }

  if (query.isLoading) {
    return (
      <section className="grid gap-2.5">
        <h2 className="px-1 text-xs font-bold tracking-wide text-muted-foreground">消息通知</h2>
        <div className="flex items-center gap-2 rounded-[20px] border border-border/60 bg-card px-4 py-5 text-sm text-muted-foreground">
          <LoaderCircle className="size-4 animate-spin" /> 正在读取通知偏好…
        </div>
      </section>
    );
  }

  if (query.isError || !preferences) {
    return (
      <section className="grid gap-2.5">
        <h2 className="px-1 text-xs font-bold tracking-wide text-muted-foreground">消息通知</h2>
        <div className="rounded-[20px] border border-border/60 bg-card px-4 py-5 text-sm text-muted-foreground">
          通知偏好暂时读取失败，稍后再打开设置试试。
        </div>
      </section>
    );
  }

  return (
    <section className="grid gap-2.5">
      <h2 className="px-1 text-xs font-bold tracking-wide text-muted-foreground">消息通知</h2>
      <div className="overflow-hidden rounded-[20px] border border-border/60 bg-card">
        {TOGGLES.map((toggle, index) => (
          <div
            key={toggle.key}
            className={`flex items-center gap-3 px-4 py-3.5 ${index > 0 ? "border-t border-border/50" : ""}`}
          >
            <BellRing className="size-[18px] shrink-0 text-foreground/60" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">{toggle.label}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{toggle.hint}</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={preferences[toggle.key]}
              aria-label={toggle.label}
              disabled={saving !== null}
              onClick={() => void patch({ [toggle.key]: !preferences[toggle.key] })}
              className={`press relative h-7 w-12 shrink-0 rounded-full border transition-colors ${
                preferences[toggle.key]
                  ? "border-primary/40 bg-primary"
                  : "border-border bg-muted"
              } disabled:opacity-60`}
            >
              <span
                className={`absolute top-1/2 size-5 -translate-y-1/2 rounded-full bg-card shadow transition-all ${
                  preferences[toggle.key] ? "left-6" : "left-1"
                }`}
              />
            </button>
          </div>
        ))}
        <div className="flex items-center gap-3 border-t border-border/50 px-4 py-3.5">
          <BellRing className="size-[18px] shrink-0 text-foreground/60" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">免打扰</p>
            <p className="mt-0.5 text-xs text-muted-foreground">在设定时段内不弹通知（站内消息仍会保留）</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={preferences.dnd}
            aria-label="免打扰"
            disabled={saving !== null}
            onClick={() => void patch({ dnd: !preferences.dnd })}
            className={`press relative h-7 w-12 shrink-0 rounded-full border transition-colors ${
              preferences.dnd ? "border-primary/40 bg-primary" : "border-border bg-muted"
            } disabled:opacity-60`}
          >
            <span
              className={`absolute top-1/2 size-5 -translate-y-1/2 rounded-full bg-card shadow transition-all ${
                preferences.dnd ? "left-6" : "left-1"
              }`}
            />
          </button>
        </div>
        {preferences.dnd ? (
          <div className="flex items-center gap-3 border-t border-border/50 px-4 py-3.5">
            <span className="w-[18px] shrink-0" />
            <p className="min-w-0 flex-1 text-sm">免打扰时段</p>
            <CustomSelect
              ariaLabel="免打扰时段"
              value={preferences.dndRange}
              options={NOTIFICATION_DND_RANGES.map((range) => ({ value: range, label: range }))}
              onChange={(value) => void patch({ dndRange: value as NotificationPreferences["dndRange"] })}
            />
          </div>
        ) : null}
      </div>
      {query.data?.pushAvailable === false ? (
        <p className="px-1 text-xs leading-5 text-muted-foreground">
          当前版本尚未接入系统推送通道，偏好会先保存，接入后按这里的设置生效。
        </p>
      ) : null}
      {error ? <p className="px-1 text-xs text-kapok">{error}</p> : null}
    </section>
  );
}