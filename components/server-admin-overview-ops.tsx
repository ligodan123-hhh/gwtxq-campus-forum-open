"use client";

// W10 (additive): operations panels surfaced on the admin overview.
// - CampusNowPanel: read-only patrol of the algorithmic campus-now feed.
// - MissionsPanel: list + lightweight active/target editing of growth tasks.
// Both degrade gracefully (render nothing) when the staff role lacks the
// backing capability, so they never block the overview for reviewers.

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Compass, LoaderCircle, RefreshCw, SlidersHorizontal } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { adminToast } from "@/components/admin-polish";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import { adminPostTypeLabel } from "@/lib/management";

type CampusNowItem = {
  id: string;
  type: string;
  title: string;
  summary: string;
  location: string | null;
  campus: string;
  joinedCount: number;
  createdAt: string;
  author: { nickname: string; handle: string };
};

type CampusNowResponse = {
  items: CampusNowItem[];
  distribution: Array<{ type: string; count: number }>;
};

type MissionItem = {
  code: string;
  title: string;
  description: string;
  cadence: "one_time" | "weekly";
  metricType: string;
  target: number;
  rewardKey: string | null;
  active: boolean;
  updatedAt: string | null;
};

function isForbidden(error: unknown) {
  return error instanceof ApiClientError && error.status === 403;
}

function relativeTime(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 60) return `${Math.max(1, minutes)} 分钟前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  return `${Math.floor(hours / 24)} 天前`;
}

export function CampusNowPanel() {
  const query = useQuery({
    queryKey: ["admin", "campus-now"],
    queryFn: () => apiRequest<CampusNowResponse>("/api/admin/campus-now"),
    staleTime: 30_000,
  });

  if (query.isLoading || query.isError) return null;
  const data = query.data;
  if (!data || data.items.length === 0) return null;

  return (
    <section className="rounded-[16px] border border-border/70 bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="grid size-9 place-items-center rounded-[10px] bg-primary/10 text-primary">
            <Compass className="size-4" />
          </span>
          <div>
            <h2 className="font-semibold">校园瞬间巡查</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              算法自动聚合的跑腿/搭子/失物；下架请到「内容审核」处置。
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
          {data.distribution.map((row) => (
            <span
              key={row.type}
              className="rounded-full bg-secondary px-2.5 py-1 text-muted-foreground"
            >
              {adminPostTypeLabel(row.type)} {row.count}
            </span>
          ))}
        </div>
      </div>
      <ul className="mt-4 divide-y divide-border/55">
        {data.items.slice(0, 8).map((item) => (
          <li key={item.id} className="flex items-start gap-3 py-2.5">
            <span className="mt-0.5 shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary">
              {adminPostTypeLabel(item.type)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{item.title}</p>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                {item.author.nickname} · {item.location ?? item.campus} ·{" "}
                {relativeTime(item.createdAt)}
                {item.joinedCount > 0 ? ` · ${item.joinedCount} 人参与` : ""}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function MissionsPanel({ staffRole }: { staffRole: "admin" | "reviewer" }) {
  const canManageMissions = staffRole === "admin";
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["admin", "missions"],
    queryFn: () => apiRequest<{ items: MissionItem[] }>("/api/admin/missions"),
    enabled: canManageMissions,
    staleTime: 60_000,
  });
  const [editing, setEditing] = useState<string | null>(null);
  const [target, setTarget] = useState("");

  const mutation = useMutation({
    mutationFn: (input: { code: string; active?: boolean; target?: number }) =>
      apiRequest("/api/admin/missions", {
        method: "PATCH",
        body: JSON.stringify({
          ...input,
          reason: `W10 运营调整：${input.active === undefined ? "调整目标" : input.active ? "启用任务" : "停用任务"}`,
          idempotencyKey: crypto.randomUUID(),
        }),
      }),
    onSuccess: async () => {
      adminToast("任务配置已更新并写入审计。");
      setEditing(null);
      await queryClient.invalidateQueries({ queryKey: ["admin", "missions"] });
    },
    onError: (error) =>
      adminToast(
        error instanceof ApiClientError ? error.message : "更新失败。",
        "danger",
      ),
  });

  if (!canManageMissions || query.isLoading || query.isError) return null;
  const items = query.data?.items ?? [];
  if (items.length === 0) return null;

  return (
    <section className="rounded-[16px] border border-border/70 bg-card p-4">
      <div className="flex items-center gap-2">
        <span className="grid size-9 place-items-center rounded-[10px] bg-primary/10 text-primary">
          <SlidersHorizontal className="size-4" />
        </span>
        <div>
          <h2 className="font-semibold">成长任务配置</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            每日/成长任务的启用状态与目标值；改写成审计。
          </p>
        </div>
      </div>
      <div className="mt-4 overflow-hidden rounded-[12px] border border-border/60">
        {items.map((item, index) => (
          <div
            key={item.code}
            className={`flex flex-wrap items-center gap-3 px-4 py-3 ${index ? "border-t border-border/55" : ""}`}
          >
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">
                {item.title}{" "}
                <span className="ml-1 rounded-full bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                  {item.cadence === "weekly" ? "每周" : "一次性"}
                </span>
              </p>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                {item.description || item.metricType} · 目标 {item.target}
              </p>
            </div>
            {staffRole === "admin" ? (
              editing === item.code ? (
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    min={1}
                    className="h-9 w-24"
                    value={target}
                    onChange={(event) => setTarget(event.target.value)}
                  />
                  <Button
                    type="button"
                    size="sm"
                    disabled={mutation.isPending || !Number(target)}
                    onClick={() =>
                      mutation.mutate({
                        code: item.code,
                        target: Number(target),
                      })
                    }
                  >
                    {mutation.isPending ? (
                      <LoaderCircle className="size-4 animate-spin" />
                    ) : (
                      "保存"
                    )}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setEditing(null)}
                  >
                    取消
                  </Button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setEditing(item.code);
                      setTarget(String(item.target));
                    }}
                  >
                    改目标
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={item.active ? "outline" : "default"}
                    disabled={mutation.isPending}
                    onClick={() =>
                      mutation.mutate({ code: item.code, active: !item.active })
                    }
                  >
                    {item.active ? "停用" : "启用"}
                  </Button>
                </div>
              )
            ) : (
              <span
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${item.active ? "bg-emerald-500/10 text-emerald-700" : "bg-secondary text-muted-foreground"}`}
              >
                {item.active ? "进行中" : "已停用"}
              </span>
            )}
          </div>
        ))}
      </div>
      <p className="mt-3 flex items-center gap-1 text-[11px] text-muted-foreground">
        <RefreshCw className="size-3" /> 任务定义由代码同步；此处仅调整启用与目标。
      </p>
    </section>
  );
}
