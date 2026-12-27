"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, MapPin, Users } from "lucide-react";

import { AdminPageHeader } from "@/components/admin-shell";
import { AdminTableEmpty } from "@/components/admin-polish";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import { formatActivityTime } from "@/lib/activity-display";

type PendingActivity = {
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
  organizerNickname: string | null;
  organizerHandle: string;
  createdAt: string;
  moderationRiskLevel: string;
  moderationVisibility: string;
};

type PendingResponse = { items: PendingActivity[]; total: number };

const key = ["admin", "activities"] as const;

export function ServerAdminActivitiesClient() {
  const queryClient = useQueryClient();
  const [error, setError] = useState("");
  const [reason, setReason] = useState<Record<string, string>>({});

  const pending = useQuery({
    queryKey: key,
    queryFn: () => apiRequest<PendingResponse>("/api/admin/activities?limit=50"),
  });

  const review = useMutation({
    mutationFn: (input: { id: string; decision: "approve" | "reject"; reason?: string }) =>
      apiRequest(`/api/admin/activities/${input.id}/review`, {
        method: "POST",
        body: JSON.stringify({ decision: input.decision, reason: input.reason }),
      }),
    onSuccess: () => {
      setError("");
      void queryClient.invalidateQueries({ queryKey: key });
    },
    onError: (cause) =>
      setError(cause instanceof ApiClientError ? cause.message : "操作失败，请重试。"),
  });

  const items = pending.data?.items ?? [];

  return (
    <main className="mx-auto w-full max-w-[960px] px-4 pb-16 pt-6 sm:px-6 sm:pt-8">
      <AdminPageHeader
        eyebrow="运营"
        title="活动审核"
        description="同学发起的线下活动需要人工确认后再公开。通过后会通知发起人并出现在「校园活动」列表。"
        actions={
          <Badge variant="secondary" className="rounded-full px-3 py-1 text-xs">
            待审核 {pending.data?.total ?? 0}
          </Badge>
        }
      />

      {error ? (
        <p className="mt-4 rounded-[14px] bg-destructive/10 px-3 py-2 text-xs font-semibold text-destructive">
          {error}
        </p>
      ) : null}

      <section className="mt-5 space-y-3">
        {pending.isLoading ? (
          <p className="text-sm text-muted-foreground">正在读取待审核活动…</p>
        ) : items.length === 0 ? (
          <AdminTableEmpty title="没有待审核活动" description="新的活动提交后会自动出现在这里。" />
        ) : (
          items.map((item) => (
            <article
              key={item.id}
              className="rounded-[20px] border border-border/60 bg-card p-4 sm:p-5"
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge className="rounded-full px-2 py-0.5 text-[11px]">待审核</Badge>
                <Badge variant="outline" className="rounded-full px-2 py-0.5 text-[11px]">
                  风险 {item.moderationRiskLevel}
                </Badge>
                <Badge variant="outline" className="rounded-full px-2 py-0.5 text-[11px]">
                  {item.moderationVisibility}
                </Badge>
              </div>
              <h2 className="mt-2 text-base font-semibold">{item.title}</h2>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">{item.summary}</p>
              <div className="mt-2.5 space-y-1 text-xs text-muted-foreground">
                <p className="inline-flex items-center gap-1.5">
                  <CalendarDays className="size-3.5" />
                  {formatActivityTime(new Date(item.startAt), new Date(item.endAt))}
                </p>
                <p className="inline-flex items-center gap-1.5">
                  <MapPin className="size-3.5" />
                  {item.locationName}
                </p>
                <p className="inline-flex items-center gap-1.5">
                  <Users className="size-3.5" />
                  {item.capacity ? `限 ${item.capacity} 人` : "不限人数"} · 发起人{" "}
                  {item.organizerNickname ?? item.organizerHandle}
                </p>
              </div>
              {item.body ? (
                <p className="mt-3 whitespace-pre-wrap rounded-[14px] bg-secondary/40 p-3 text-xs leading-5">
                  {item.body}
                </p>
              ) : null}
              <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                <Input
                  className="min-h-10 flex-1"
                  placeholder="驳回原因（驳回时必填，会告知发起人）"
                  value={reason[item.id] ?? ""}
                  onChange={(event) =>
                    setReason((prev) => ({ ...prev, [item.id]: event.target.value }))
                  }
                />
                <div className="flex gap-2">
                  <Button
                    className="min-h-10 flex-1 rounded-full sm:flex-none"
                    disabled={review.isPending}
                    onClick={() => review.mutate({ id: item.id, decision: "approve" })}
                  >
                    通过
                  </Button>
                  <Button
                    variant="outline"
                    className="min-h-10 flex-1 rounded-full sm:flex-none"
                    disabled={review.isPending || !(reason[item.id] ?? "").trim()}
                    onClick={() =>
                      review.mutate({
                        id: item.id,
                        decision: "reject",
                        reason: (reason[item.id] ?? "").trim(),
                      })
                    }
                  >
                    驳回
                  </Button>
                </div>
              </div>
            </article>
          ))
        )}
      </section>
    </main>
  );
}