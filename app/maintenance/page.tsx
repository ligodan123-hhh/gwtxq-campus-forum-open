import type { Metadata } from "next";
import Link from "next/link";
import { Clock3, ShieldCheck, Wrench } from "lucide-react";
import { redirect } from "next/navigation";
import { headers } from "next/headers";

import { Button } from "@/components/ui/button";
import { BrandLockup } from "@/components/brand-lockup";
import { decodeEmergencyHeaderText } from "@/lib/emergency-header";
import { getPlatformRuntimeState } from "@/lib/server/platform-runtime";

export const metadata: Metadata = {
  title: "平台维护中 - 校园同学圈",
};

function recoveryLabel(value: string | null) {
  if (!value) return "恢复时间将在确认后更新";
  return `预计 ${new Date(value).toLocaleString("zh-CN", {
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })} 恢复`;
}

export default async function MaintenancePage() {
  const requestHeaders = await headers();
  const configurationUnavailable =
    requestHeaders.get("x-runtime-config-status") === "invalid";
  const externalMaintenance = requestHeaders.get("x-emergency-mode") === "maintenance";
  const state = configurationUnavailable
    ? {
        mode: "maintenance" as const,
        announcement: "平台正在完成上线前的安全配置，暂时不对外开放。",
        expectedRecoveryAt: null,
      }
    : externalMaintenance
    ? {
        mode: "maintenance" as const,
        announcement: decodeEmergencyHeaderText(
          requestHeaders.get("x-emergency-announcement-b64"),
        ),
        expectedRecoveryAt: requestHeaders.get("x-emergency-recovery-at") || null,
      }
    : await getPlatformRuntimeState({ fresh: true });
  if (!configurationUnavailable && state.mode !== "maintenance") redirect("/");

  return (
    <main className="min-h-dvh bg-slate-50 px-4 py-10 text-slate-950 dark:bg-background dark:text-foreground sm:py-16">
      <section className="mx-auto w-full max-w-[560px] overflow-hidden rounded-[20px] border border-blue-100 bg-white shadow-[0_18px_55px_rgba(30,64,175,0.08)] dark:border-border dark:bg-card">
        <div className="border-b border-blue-100 bg-blue-50/80 px-6 py-6 dark:border-border dark:bg-blue-950/20">
          <BrandLockup className="mb-5" priority />
          <span className="grid size-12 place-items-center rounded-[14px] bg-blue-600 text-white">
            <Wrench className="size-6" />
          </span>
          <h1 className="mt-5 text-2xl font-bold">
            {configurationUnavailable ? "平台暂未开放" : "平台正在维护"}
          </h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            {state.announcement || "我们正在处理一项平台维护工作，请稍后再回来。"}
          </p>
        </div>
        <div className="space-y-4 px-6 py-6">
          <div className="flex items-start gap-3 rounded-[14px] bg-secondary/50 p-4">
            <Clock3 className="mt-0.5 size-5 shrink-0 text-blue-600" />
            <div>
              <p className="text-sm font-semibold">恢复安排</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {configurationUnavailable
                  ? "安全配置完成并通过检查后会自动恢复"
                  : recoveryLabel(state.expectedRecoveryAt)}
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3 px-1 text-xs leading-5 text-muted-foreground">
            <ShieldCheck className="mt-0.5 size-4 shrink-0" />
            <p>账号和已有数据不会因本次维护被清除。</p>
          </div>
          <div className="flex flex-col gap-2 pt-2 sm:flex-row">
            <Button asChild className="sm:flex-1">
              <Link href="/maintenance">刷新状态</Link>
            </Button>
            {!configurationUnavailable ? (
              <Button asChild variant="outline" className="sm:flex-1">
                <Link href="/admin?section=flags">工作人员恢复入口</Link>
              </Button>
            ) : null}
          </div>
        </div>
      </section>
    </main>
  );
}
