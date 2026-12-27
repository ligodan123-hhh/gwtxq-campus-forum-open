"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertOctagon, CheckCircle2 } from "lucide-react";
import { useState } from "react";

import { MockSheet } from "@/components/mock-sheet";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { apiRequest } from "@/lib/api-client";
import type { CircuitBreakerViewModel } from "@/lib/circuit-breakers";

export function ServerAdminCircuitBreakersClient() {
  const queryClient = useQueryClient();
  const [target, setTarget] = useState<CircuitBreakerViewModel | null>(null);
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState("");
  const query = useQuery({
    queryKey: ["admin", "circuit-breakers"],
    queryFn: () =>
      apiRequest<{ items: CircuitBreakerViewModel[] }>(
        "/api/admin/circuit-breakers",
      ),
  });
  const mutation = useMutation({
    mutationFn: () => {
      if (!target) throw new Error("breaker_confirmation_missing");
      return apiRequest<{ items: CircuitBreakerViewModel[] }>(
        "/api/admin/circuit-breakers",
        {
          method: "PATCH",
          body: JSON.stringify({
            key: target.key,
            blocked: !target.blocked,
            reason: reason.trim(),
            expectedVersion: target.version,
            idempotencyKey: crypto.randomUUID(),
          }),
        },
      );
    },
    onSuccess: (data) => {
      queryClient.setQueryData(["admin", "circuit-breakers"], data);
      setNotice(target?.blocked ? "该功能已恢复。" : "熔断已生效，相关写接口会立即拒绝请求。");
      close();
    },
    onError: (error) => {
      setNotice(error instanceof Error ? error.message : "熔断开关保存失败。");
    },
  });

  function close() {
    setTarget(null);
    setReason("");
  }

  return (
    <section className="rounded-[16px] border border-border/70 bg-card">
      <div className="border-b border-border/60 px-5 py-4">
        <div className="flex items-center gap-2"><AlertOctagon className="size-5 text-amber-600" /><h2 className="font-semibold">独立功能熔断</h2></div>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">局部故障时只暂停受影响写入，避免为了一个模块关闭整个网站。变更前会明确确认，并写入审计。</p>
      </div>
      {notice ? <p role="status" className="mx-4 mt-4 rounded-xl bg-primary/10 px-3 py-2 text-sm text-primary">{notice}</p> : null}
      {query.isLoading ? <div className="h-40 animate-pulse bg-secondary/40" /> : (
        <div className="divide-y divide-border/50">
          {(query.data?.items ?? []).map((item) => (
            <article key={item.key} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
              <span className={`grid size-10 shrink-0 place-items-center rounded-[12px] ${item.blocked ? "bg-destructive/10 text-destructive" : "bg-emerald-500/10 text-emerald-600"}`}>
                {item.blocked ? <AlertOctagon className="size-4.5" /> : <CheckCircle2 className="size-4.5" />}
              </span>
              <div className="min-w-0 flex-1"><h3 className="text-sm font-semibold">{item.label}</h3><p className="mt-1 text-xs leading-5 text-muted-foreground">{item.description}</p>{item.reason ? <p className="mt-1 text-[11px] text-muted-foreground">最近原因：{item.reason}</p> : null}</div>
              <Button type="button" variant={item.blocked ? "default" : "outline"} className="min-h-11 rounded-xl" onClick={() => { setTarget(item); setNotice(""); }}>
                {item.blocked ? "恢复功能" : "启用熔断"}
              </Button>
            </article>
          ))}
        </div>
      )}
      <MockSheet
        open={Boolean(target)}
        title={target?.blocked ? `恢复${target.label}` : `暂停${target?.label ?? "功能"}`}
        description={target?.blocked ? "恢复后相关写接口将重新接受请求。" : "熔断只影响该功能的写入，读取和后台恢复入口不受影响。"}
        surface="solid"
        onClose={() => { if (!mutation.isPending) close(); }}
        footer={<Button className="w-full" disabled={mutation.isPending || reason.trim().length < 8} onClick={() => mutation.mutate()}>{mutation.isPending ? "保存中..." : "确认并记录审计"}</Button>}
      >
        <div className="grid gap-4">
          <label className="grid gap-2 text-sm font-semibold">操作原因<Textarea className="min-h-20" value={reason} placeholder="至少 8 个字，说明故障或恢复依据" onChange={(event) => setReason(event.target.value)} /></label>
          <p className="rounded-[12px] bg-secondary/55 p-3 text-xs leading-5 text-muted-foreground">确认后立即修改对应写接口状态；读取、后台登录与恢复入口不会被该熔断关闭。</p>
        </div>
      </MockSheet>
    </section>
  );
}
