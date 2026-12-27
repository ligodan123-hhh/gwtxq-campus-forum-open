"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ArrowLeft,
  CalendarCheck2,
  CheckCircle2,
  Clock3,
  LoaderCircle,
  MapPin,
  Megaphone,
  ShieldCheck,
  Ticket,
  Users,
} from "lucide-react";

import {
  ACTIVITY_CATEGORY_LABELS,
  ACTIVITY_PHASE_LABELS,
  SIGNUP_STATUS_LABELS,
  formatActivityTime,
  formatActivityMinute,
} from "@/lib/activity-display";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import type { ActivityPhase } from "@/lib/server/activities";
import { cn } from "@/lib/utils";

export type ActivityDetailProps = {
  activity: {
    id: string;
    title: string;
    summary: string;
    body: string;
    category: string;
    mode: string;
    locationName: string;
    startAt: string;
    endAt: string;
    capacity: number | null;
    waitlistEnabled: boolean;
    requireVerified: boolean;
    status: string;
    cancelReason: string | null;
  };
  organizer: { userId: string; nickname: string; handle: string } | null;
  signupCount: number;
  waitlistCount: number;
  viewerSignup: { status: string; waitlistPosition: number | null; note: string | null } | null;
  canManage: boolean;
  canSignup: boolean;
  locationDetail: string | null;
  updates: Array<{ id: string; kind: string; body: string; createdAt: string }>;
  phase: ActivityPhase;
  roster: Array<{
    userId: string;
    status: string;
    nickname: string | null;
    handle: string;
    waitlistPosition: number | null;
  }> | null;
};

export function ActivityDetailPanel({ detail }: { detail: ActivityDetailProps }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [updateBody, setUpdateBody] = useState("");
  const [cancelReason, setCancelReason] = useState("");
  const [showCancel, setShowCancel] = useState(false);

  const activeSignup =
    detail.viewerSignup &&
    ["confirmed", "waitlisted", "checked_in"].includes(detail.viewerSignup.status);

  async function run(action: () => Promise<string>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const message = await action();
      setNotice(message);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof ApiClientError ? caught.message : "操作失败，请稍后重试。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto min-h-screen w-full max-w-[680px] px-4 pb-[calc(env(safe-area-inset-bottom)+6rem)] pt-4 sm:px-5 sm:pt-8">
      <Button asChild variant="ghost" className="-ml-2 min-h-11 rounded-full px-3">
        <Link href="/activities">
          <ArrowLeft className="size-4" />
          返回活动
        </Link>
      </Button>

      <article className="mt-3 overflow-hidden rounded-[26px] border border-border/60 bg-card shadow-[var(--card-shadow)]">
        <header className="border-b border-border/60 bg-primary/[0.045] p-5 sm:p-7">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge className="rounded-full px-2 py-0.5 text-[11px]">
              {ACTIVITY_PHASE_LABELS[detail.phase]}
            </Badge>
            <Badge variant="secondary" className="rounded-full px-2 py-0.5 text-[11px]">
              {ACTIVITY_CATEGORY_LABELS[detail.activity.category] ?? "其他"}
            </Badge>
            {detail.activity.requireVerified ? (
              <Badge variant="outline" className="rounded-full px-2 py-0.5 text-[11px]">
                需在校认证
              </Badge>
            ) : null}
          </div>
          <h1 className="mt-3 text-xl font-semibold tracking-tight">{detail.activity.title}</h1>
          <p className="mt-1.5 text-sm leading-6 text-muted-foreground">{detail.activity.summary}</p>
          <div className="mt-4 space-y-1.5 text-xs text-muted-foreground">
            <p className="inline-flex items-center gap-1.5">
              <Clock3 className="size-3.5" />
              {formatActivityTime(new Date(detail.activity.startAt), new Date(detail.activity.endAt))}
            </p>
            <p className="inline-flex items-center gap-1.5">
              <MapPin className="size-3.5" />
              {detail.activity.locationName}
            </p>
            <p className="inline-flex items-center gap-1.5">
              <Users className="size-3.5" />
              {detail.signupCount} 人已报名
              {detail.activity.capacity ? ` / 上限 ${detail.activity.capacity} 人` : ""}
              {detail.waitlistCount > 0 ? ` · ${detail.waitlistCount} 人候补` : ""}
            </p>
          </div>
        </header>

        <div className="space-y-4 p-5 sm:p-7">
          {detail.activity.body ? (
            <p className="whitespace-pre-wrap text-sm leading-6">{detail.activity.body}</p>
          ) : null}

          {detail.locationDetail ? (
            <div className="rounded-[16px] bg-secondary/60 px-3.5 py-2.5 text-xs">
              <span className="font-semibold">集合信息：</span>
              {detail.locationDetail}
            </div>
          ) : detail.phase === "signup_open" && !detail.canManage ? (
            <p className="rounded-[16px] bg-secondary/50 px-3.5 py-2.5 text-xs text-muted-foreground">
              报名成功后可以看到详细集合信息。
            </p>
          ) : null}

          {detail.organizer ? (
            <p className="text-xs text-muted-foreground">
              发起人：
              <Link href={`/u/${detail.organizer.handle}`} className="font-medium text-foreground">
                {detail.organizer.nickname}
              </Link>
            </p>
          ) : null}

          {detail.activity.status === "cancelled" && detail.activity.cancelReason ? (
            <p className="rounded-[16px] bg-destructive/10 px-3.5 py-2.5 text-xs font-medium text-destructive">
              活动已取消：{detail.activity.cancelReason}
            </p>
          ) : null}

          {error ? (
            <p className="rounded-[14px] bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
              {error}
            </p>
          ) : null}
          {notice ? (
            <p className="rounded-[14px] bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-700">
              {notice}
            </p>
          ) : null}

          {detail.canSignup && !activeSignup ? (
            <div className="space-y-2 rounded-[18px] border border-border/60 p-3.5">
              <label className="block text-xs font-medium text-muted-foreground">
                给发起人留言（可选）
                <Input
                  className="mt-1.5 min-h-11"
                  value={note}
                  maxLength={200}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="例如：第一次参加，会稍微晚到几分钟"
                />
              </label>
              <Button
                className="min-h-11 w-full rounded-full"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    const result = await apiRequest<{ signup: { status: string } }>(
                      `/api/activities/${detail.activity.id}/signup`,
                      { method: "POST", body: JSON.stringify({ note: note.trim() || undefined }) },
                    );
                    return result.signup.status === "waitlisted"
                      ? "名额已满，你已进入候补；有空位会自动补位并通知你。"
                      : "报名成功，记得按时到场。";
                  })
                }
              >
                {busy ? <LoaderCircle className="size-4 animate-spin" /> : <Ticket className="size-4" />}
                报名参加
              </Button>
            </div>
          ) : null}

          {activeSignup ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[18px] border border-border/60 bg-secondary/40 px-3.5 py-3">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                {detail.viewerSignup?.status === "checked_in" ? (
                  <CheckCircle2 className="size-4 text-emerald-600" />
                ) : (
                  <CalendarCheck2 className="size-4 text-primary" />
                )}
                {SIGNUP_STATUS_LABELS[detail.viewerSignup?.status ?? ""] ?? "已报名"}
                {detail.viewerSignup?.status === "waitlisted" && detail.viewerSignup.waitlistPosition
                  ? `（候补第 ${detail.viewerSignup.waitlistPosition} 位）`
                  : ""}
              </span>
              {detail.viewerSignup?.status === "confirmed" ||
              detail.viewerSignup?.status === "waitlisted" ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="min-h-9 rounded-full"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      await apiRequest(`/api/activities/${detail.activity.id}/signup`, {
                        method: "DELETE",
                      });
                      return "已取消报名。";
                    })
                  }
                >
                  取消报名
                </Button>
              ) : null}
            </div>
          ) : null}

          {!detail.canSignup && !activeSignup && detail.activity.status === "published" ? (
            <p className="text-xs text-muted-foreground">当前不在报名时间内，或名额与候补都已满。</p>
          ) : null}

          {detail.updates.length > 0 ? (
            <section>
              <h2 className="flex items-center gap-1.5 text-sm font-semibold">
                <Megaphone className="size-4" />
                活动通知
              </h2>
              <ul className="mt-2 space-y-2">
                {detail.updates.map((update) => (
                  <li key={update.id} className="rounded-[16px] bg-secondary/50 px-3.5 py-2.5 text-xs">
                    <p className="font-medium text-muted-foreground">
                      {formatActivityMinute(update.createdAt)}
                    </p>
                    <p className="mt-1 whitespace-pre-wrap text-sm">{update.body}</p>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {detail.canManage ? (
            <section className="space-y-3 rounded-[20px] border border-border/60 p-4">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold">
                <ShieldCheck className="size-4" />
                发起人操作
              </h2>
              <Textarea
                className="min-h-20"
                value={updateBody}
                maxLength={1000}
                onChange={(event) => setUpdateBody(event.target.value)}
                placeholder="发一条活动通知，所有已报名同学都会收到。"
              />
              <Button
                variant="outline"
                className="min-h-10 w-full rounded-full"
                disabled={busy || !updateBody.trim()}
                onClick={() =>
                  run(async () => {
                    await apiRequest(`/api/activities/${detail.activity.id}/updates`, {
                      method: "POST",
                      body: JSON.stringify({ body: updateBody.trim(), kind: "reminder" }),
                    });
                    setUpdateBody("");
                    return "通知已发送。";
                  })
                }
              >
                发送通知
              </Button>

              {detail.roster && detail.roster.length > 0 ? (
                <div>
                  <h3 className="text-xs font-semibold text-muted-foreground">报名名单</h3>
                  <ul className="mt-1.5 space-y-1.5">
                    {detail.roster.map((row) => (
                      <li
                        key={row.userId}
                        className="flex items-center justify-between gap-2 rounded-[14px] bg-secondary/40 px-3 py-2 text-xs"
                      >
                        <span className="min-w-0 truncate font-medium">
                          {row.nickname ?? row.handle}
                        </span>
                        <span className="flex items-center gap-2">
                          <span className="text-muted-foreground">
                            {SIGNUP_STATUS_LABELS[row.status] ?? row.status}
                          </span>
                          {row.status === "confirmed" ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="min-h-8 rounded-full px-2 text-[11px]"
                              disabled={busy}
                              onClick={() =>
                                run(async () => {
                                  await apiRequest(
                                    `/api/activities/${detail.activity.id}/check-in`,
                                    {
                                      method: "POST",
                                      body: JSON.stringify({ userId: row.userId }),
                                    },
                                  );
                                  return `已为 ${row.nickname ?? row.handle} 核销签到。`;
                                })
                              }
                            >
                              核销签到
                            </Button>
                          ) : null}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {detail.activity.status === "published" ? (
                <div className="space-y-2 border-t border-border/60 pt-3">
                  {showCancel ? (
                    <>
                      <Input
                        className="min-h-11"
                        value={cancelReason}
                        maxLength={200}
                        onChange={(event) => setCancelReason(event.target.value)}
                        placeholder="取消原因，会通知所有报名同学"
                      />
                      <div className="flex gap-2">
                        <Button
                          variant="ghost"
                          className="min-h-10 flex-1 rounded-full"
                          onClick={() => setShowCancel(false)}
                        >
                          先不取消
                        </Button>
                        <Button
                          variant="destructive"
                          className="min-h-10 flex-1 rounded-full"
                          disabled={busy || !cancelReason.trim()}
                          onClick={() =>
                            run(async () => {
                              await apiRequest(`/api/activities/${detail.activity.id}`, {
                                method: "DELETE",
                                body: JSON.stringify({ reason: cancelReason.trim() }),
                              });
                              return "活动已取消，并已通知报名同学。";
                            })
                          }
                        >
                          确认取消活动
                        </Button>
                      </div>
                    </>
                  ) : (
                    <Button
                      variant="ghost"
                      className={cn("min-h-10 w-full rounded-full text-destructive")}
                      onClick={() => setShowCancel(true)}
                    >
                      取消这场活动
                    </Button>
                  )}
                </div>
              ) : null}
            </section>
          ) : null}
        </div>
      </article>
    </main>
  );
}