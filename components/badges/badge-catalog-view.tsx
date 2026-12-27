"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  CalendarClock,
  KeyRound,
  LockKeyhole,
  MessageCircle,
  PenLine,
  ShieldCheck,
  UsersRound,
} from "lucide-react";

import { BadgeMedallion } from "@/components/badge-medallion";
import type { BadgeDashboardItemView } from "@/lib/badge-experience";
import { getFunctionalBadgeViewModels } from "@/lib/badges";
import type { CircleCreationEligibility } from "@/lib/circle-governance";
import type {
  EntitlementViewModel,
  IdentityMarkViewModel,
} from "@/lib/identity-recognition";
import { cn } from "@/lib/utils";

type GrowthFilter =
  | "all"
  | "progress"
  | "growth"
  | "mutual-aid"
  | "service"
  | "circle"
  | "honor";

const FILTERS: Array<{ value: GrowthFilter; label: string }> = [
  { value: "all", label: "全部" },
  { value: "progress", label: "进行中" },
  { value: "growth", label: "成长" },
  { value: "mutual-aid", label: "互助" },
  { value: "service", label: "服务" },
  { value: "circle", label: "共建" },
  { value: "honor", label: "荣誉" },
];

function normalizeFilter(value: string | null): GrowthFilter {
  return FILTERS.some((item) => item.value === value)
    ? (value as GrowthFilter)
    : "all";
}

function lifecycle(item: BadgeDashboardItemView) {
  return (
    item.lifecycle ??
    (item.earned ? "active" : item.progress > 0 ? "progress" : "locked")
  );
}

function lifecycleLabel(item: BadgeDashboardItemView) {
  const state = lifecycle(item);
  if (state === "active") return item.definition.kind === "growth" ? `Lv.${item.level}` : "已获得";
  if (state === "expiring") return "即将到期";
  if (state === "expired") return "已失效";
  if (state === "revoked") return item.revokedReason || "已撤销";
  if (state === "progress")
    return `${item.progress}/${item.nextTier?.threshold ?? item.progress}`;
  return "未获得";
}

function matchesFilter(item: BadgeDashboardItemView, filter: GrowthFilter) {
  if (filter === "all") return true;
  if (filter === "progress") return lifecycle(item) === "progress";
  if (filter === "growth") return item.definition.group === "community";
  if (filter === "mutual-aid") return item.definition.group === "mutual-aid";
  if (filter === "service") return item.definition.group === "reputation";
  if (filter === "circle") return item.definition.group === "circle";
  return item.definition.kind === "achievement";
}

export function GrowthBadgeCatalogContent({
  items,
}: {
  items: BadgeDashboardItemView[];
}) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const activeFilter = normalizeFilter(searchParams.get("filter"));
  const growth = items.filter(
    (item) =>
      item.definition.kind !== "certification" &&
      item.definition.kind !== "role" &&
      item.definition.kind !== "functional",
  );
  const visible = growth.filter((item) => matchesFilter(item, activeFilter));
  const earned = growth.filter(
    (item) =>
      item.earned &&
      lifecycle(item) !== "expired" &&
      lifecycle(item) !== "revoked",
  ).length;

  function updateFilter(filter: GrowthFilter) {
    const next = new URLSearchParams(searchParams.toString());
    if (filter === "all") next.delete("filter");
    else next.set("filter", filter);
    const query = next.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  return (
    <>
      <section className="mt-4 flex items-center justify-between rounded-2xl border border-border/60 bg-card p-4">
        <div>
          <p className="text-xs font-medium text-muted-foreground">已获得徽章</p>
          <strong className="mt-1 block text-2xl font-black tabular-nums">
            {earned}
          </strong>
        </div>
        <p className="max-w-[15rem] text-right text-xs leading-5 text-muted-foreground">
          注册并完成邮箱验证即可解锁，不要求校园身份认证
        </p>
      </section>

      <div className="-mx-4 mt-4 overflow-x-auto px-4 pb-1 scrollbar-none">
        <div className="flex w-max min-w-full gap-2">
          {FILTERS.map((filter) => {
            const active = filter.value === activeFilter;
            return (
              <button
                key={filter.value}
                type="button"
                aria-pressed={active}
                className={cn(
                  "tap-feedback min-h-10 shrink-0 rounded-xl border px-3 text-xs font-semibold transition",
                  active
                    ? "border-emerald-600 bg-emerald-600 text-white"
                    : "border-border/60 bg-card text-muted-foreground",
                )}
                onClick={() => updateFilter(filter.value)}
              >
                {filter.label}
              </button>
            );
          })}
        </div>
      </div>

      {visible.length ? (
        <section
          aria-label="徽章列表"
          className="mt-4 grid grid-cols-3 gap-2"
        >
          {visible.map((item) => {
            const state = lifecycle(item);
            const earnedState = state === "active" || state === "expiring";
            return (
              <Link
                key={item.definition.id}
                href={`/me/badges/${item.definition.id}`}
                className={cn(
                  "tap-feedback flex min-h-[156px] min-w-0 flex-col items-center rounded-2xl border border-border/60 bg-card p-2.5 text-center",
                  state === "progress" && "border-emerald-500/30 bg-emerald-500/[.035]",
                  state === "expiring" && "border-amber-500/35",
                  (state === "expired" || state === "revoked") &&
                    "bg-muted/45",
                )}
              >
                <BadgeMedallion
                  badgeId={item.definition.id}
                  name={item.definition.name}
                  category={item.definition.category}
                  kind={item.definition.kind}
                  level={item.level}
                  earned={earnedState}
                  percent={item.percent}
                  state={state}
                  className="size-[62px]"
                />
                <strong className="mt-3 line-clamp-2 min-h-8 text-xs leading-4">
                  {item.definition.name}
                </strong>
                <span
                  className={cn(
                    "mt-auto line-clamp-2 text-[10px] leading-4",
                    earnedState && "font-semibold text-emerald-700 dark:text-emerald-400",
                    state === "expiring" && "text-amber-700 dark:text-amber-400",
                    (state === "locked" ||
                      state === "expired" ||
                      state === "revoked") &&
                      "text-muted-foreground",
                    state === "progress" && "font-semibold text-emerald-700 dark:text-emerald-400",
                  )}
                >
                  {lifecycleLabel(item)}
                </span>
              </Link>
            );
          })}
        </section>
      ) : (
        <div className="mt-4 rounded-2xl border border-dashed border-border bg-card/60 p-7 text-center text-sm text-muted-foreground">
          当前分类还没有对应徽章。
        </div>
      )}
    </>
  );
}

function formatExpiry(value: string | null | undefined) {
  if (!value) return "长期有效";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "有效期以系统记录为准";
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
}

const BASE_PERMISSIONS = [
  { label: "发布与回复", detail: "发布动态、参与评论", icon: PenLine },
  { label: "同学私信", detail: "发起和继续会话", icon: MessageCircle },
  { label: "加入圈子", detail: "加入普通用户圈", icon: UsersRound },
  { label: "功能圈协作", detail: "使用校园互助功能", icon: ShieldCheck },
];

export function FunctionalBadgeCatalogContent({
  items,
  circleEligibility,
  entitlements = [],
  identity,
}: {
  items: BadgeDashboardItemView[];
  circleEligibility?: CircleCreationEligibility;
  entitlements?: EntitlementViewModel[];
  identity?: IdentityMarkViewModel | null;
}) {
  const views = getFunctionalBadgeViewModels(circleEligibility);
  const itemMap = new Map(items.map((item) => [item.definition.id, item]));
  const active = views.filter((item) => item.status === "active");
  const locked = views.filter((item) => item.status === "locked");
  const entitlementByKey = new Map(
    entitlements.map((item) => [item.key, item]),
  );

  return (
    <>
      <section className="mt-4 rounded-2xl border border-blue-500/20 bg-blue-500/[.055] p-4">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-blue-500/10 text-blue-700 dark:text-blue-300">
            <ShieldCheck className="size-5" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-blue-700 dark:text-blue-300">
              当前基础身份
            </p>
            <strong className="mt-0.5 block">
              {identity?.label ?? "普通校园社区用户"}
            </strong>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              未认证用户也可以正常使用基础社区功能。
            </p>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2">
          {BASE_PERMISSIONS.map((permission) => (
            <div
              key={permission.label}
              className="flex min-w-0 items-center gap-2 rounded-xl bg-card/75 p-2.5"
            >
              <permission.icon className="size-4 shrink-0 text-blue-600 dark:text-blue-300" />
              <span className="min-w-0">
                <strong className="block truncate text-xs">
                  {permission.label}
                </strong>
                <span className="mt-0.5 block truncate text-[10px] text-muted-foreground">
                  {permission.detail}
                </span>
              </span>
            </div>
          ))}
        </div>
      </section>

      {[
        {
          title: "已拥有的特殊权限",
          description: "由身份、角色或平台审核授予",
          list: active,
          empty: "暂无特殊权限，当前使用普通用户权限。",
        },
        {
          title: "尚未解锁",
          description: "满足对应条件后自动生效",
          list: locked,
          empty: "当前可用权限都已解锁。",
        },
      ].map((section) => (
        <section key={section.title} className="mt-6">
          <div className="flex items-end justify-between gap-3">
            <div>
              <h2 className="font-bold">{section.title}</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {section.description}
              </p>
            </div>
            <span className="text-xs tabular-nums text-muted-foreground">
              {section.list.length} 项
            </span>
          </div>
          <div className="mt-3 grid gap-2.5">
            {section.list.length ? (
              section.list.map((view) => {
                const item = itemMap.get(view.id);
                const entitlement = entitlementByKey.get(view.permissionKey);
                const activeState = view.status === "active";
                return (
                  <Link
                    key={view.id}
                    href={`/me/badges/${view.id}`}
                    className={cn(
                      "tap-feedback rounded-2xl border bg-card p-4",
                      activeState
                        ? "border-violet-500/25"
                        : "border-border/60",
                    )}
                  >
                    <div className="flex items-start gap-3">
                      <span
                        className={cn(
                          "grid size-11 shrink-0 place-items-center rounded-xl",
                          activeState
                            ? "bg-violet-500/10 text-violet-700 dark:text-violet-300"
                            : "bg-muted text-muted-foreground",
                        )}
                      >
                        {activeState ? (
                          <KeyRound className="size-5" />
                        ) : (
                          <LockKeyhole className="size-5" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-start justify-between gap-2">
                          <strong>{view.name}</strong>
                          <span
                            className={cn(
                              "shrink-0 rounded-md px-2 py-1 text-[10px] font-bold",
                              activeState
                                ? "bg-violet-500/10 text-violet-700 dark:text-violet-300"
                                : "bg-muted text-muted-foreground",
                            )}
                          >
                            {view.statusLabel}
                          </span>
                        </span>
                        <span className="mt-1 block text-xs leading-5 text-muted-foreground">
                          {view.description}
                        </span>
                      </span>
                    </div>
                    <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-border/55 pt-3 text-xs">
                      <div>
                        <dt className="text-muted-foreground">获得方式</dt>
                        <dd className="mt-1 font-medium">
                          {activeState ? view.source : view.unlockCondition}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">作用范围</dt>
                        <dd className="mt-1 font-medium">{view.scope}</dd>
                      </div>
                      <div className="col-span-2 flex items-center justify-between gap-3">
                        <span className="flex items-center gap-1.5 text-muted-foreground">
                          <CalendarClock className="size-3.5" />
                          {formatExpiry(
                            entitlement?.expiresAt ?? view.expiresAt,
                          )}
                        </span>
                        <span className="flex items-center gap-1 font-semibold text-violet-700 dark:text-violet-300">
                          {item?.slot
                            ? `展示位 ${item.slot}`
                            : activeState
                              ? "查看权限"
                              : "查看条件"}
                          <ArrowRight className="size-3.5" />
                        </span>
                      </div>
                    </dl>
                    {view.id === "circle-create-access" && circleEligibility ? (
                      <div className="mt-3 grid gap-1.5 border-t border-border/55 pt-3" data-testid="circle-badge-requirements">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium">在校生认证</span>
                          <span className={circleEligibility.studentIdentityVerified ? "font-semibold text-emerald-700 dark:text-emerald-400" : "text-muted-foreground"}>
                            {circleEligibility.studentIdentityVerified ? "已完成" : "未完成"}
                          </span>
                        </div>
                        {circleEligibility.badgeRequirements.map((requirement) => (
                          <div key={requirement.badgeId} className="flex items-center justify-between gap-3 rounded-lg bg-secondary/45 px-2.5 py-2 text-xs">
                            <span className="min-w-0 truncate">{requirement.name} · Lv.1</span>
                            <span className={cn("shrink-0 tabular-nums", requirement.earned ? "font-semibold text-emerald-700 dark:text-emerald-400" : "text-muted-foreground")}>
                              {requirement.earned ? "已获得" : `${requirement.current}/${requirement.threshold}${requirement.unit}`}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </Link>
                );
              })
            ) : (
              <p className="rounded-2xl border border-dashed border-border bg-card/60 p-5 text-sm text-muted-foreground">
                {section.empty}
              </p>
            )}
          </div>
        </section>
      ))}

      <section className="mt-6 rounded-2xl border border-violet-500/20 bg-violet-500/[.055] p-4 text-xs leading-5 text-muted-foreground">
        所有完成注册的账号都能获得和升级成长徽章，不要求校园认证。只有“创建圈子”这项权限额外要求有效在校生认证，并集齐初次发声、友善互动两枚 Lv.1 徽章；每人最多创建 1 个圈子。该资格不能通过成长值、积分或会员直接购买，也不能由付费绕过。
      </section>
    </>
  );
}
