"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Activity,
  BadgeDollarSign,
  BookOpenText,
  CalendarCheck2,
  CircleDot,
  ChevronDown,
  FileCheck2,
  Flag,
  Megaphone,
  PackageOpen,
  Users,
  Award,
  ClipboardList,
  FileClock,
  LayoutDashboard,
  KeyRound,
  LogOut,
  MailCheck,
  Menu,
  MessageSquareText,
  ScrollText,
  Search,
  ShieldCheck,
  Sparkles,
  UserCog,
  Pin,
} from "lucide-react";

import { MockSheet } from "@/components/mock-sheet";
import {
  AdminCommandPalette,
  openAdminCommandPalette,
} from "@/components/admin-command-palette";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiRequest } from "@/lib/api-client";
import type { AdminSection } from "@/lib/management";
import { cn } from "@/lib/utils";

type AdminNavigationItem = {
  id: AdminSection;
  label: string;
  icon: typeof LayoutDashboard;
};

const items: AdminNavigationItem[] = [
  { id: "overview", label: "总览", icon: LayoutDashboard },
  { id: "cases", label: "举报中心", icon: ClipboardList },
  { id: "content", label: "内容审核", icon: FileCheck2 },
  { id: "activities", label: "活动审核", icon: CalendarCheck2 },
  { id: "appeals", label: "申诉复核", icon: FileClock },
  { id: "users", label: "用户管理", icon: Users },
  { id: "feedback", label: "用户反馈", icon: MessageSquareText },
  { id: "verifications", label: "身份审核", icon: ShieldCheck },
  { id: "circles", label: "圈子管理", icon: CircleDot },
  { id: "roles", label: "治理人员账号", icon: UserCog },
  { id: "badges", label: "徽章与成长", icon: Award },
  { id: "growth", label: "成长审计", icon: Sparkles },
  { id: "commerce", label: "商品与会员", icon: PackageOpen },
  { id: "community_ops", label: "内容运营", icon: Pin },
  { id: "ads", label: "广告与推广", icon: BadgeDollarSign },
  { id: "notifications", label: "公告", icon: Megaphone },
  { id: "policies", label: "社区规范", icon: BookOpenText },
  { id: "flags", label: "功能控制", icon: Flag },
  { id: "audit", label: "审计日志", icon: ScrollText },
  { id: "email_deliveries", label: "邮件投递", icon: MailCheck },
  { id: "system", label: "数据与系统", icon: Activity },
];

const groups: Array<{
  label: string;
  description: string;
  sections: AdminSection[];
}> = [
  {
    label: "治理中心",
    description: "举报、内容、申诉与认证待处理事项",
    sections: ["cases", "content", "activities", "appeals", "verifications"],
  },
  {
    label: "社区运营",
    description: "公告、反馈、圈子、徽章成长、内容运营与商业",
    sections: [
      "notifications",
      "community_ops",
      "feedback",
      "circles",
      "badges",
      "growth",
      "commerce",
      "ads",
    ],
  },
  {
    label: "用户与信任",
    description: "用户账号与社区规则策略",
    sections: ["users", "policies"],
  },
  {
    label: "平台与安全",
    description: "运行状态、邮件投递、功能开关与安全规则",
    sections: ["email_deliveries", "system", "flags"],
  },
  {
    label: "权限与审计",
    description: "治理人员账号、能力与操作留痕",
    sections: ["roles", "audit"],
  },
];

export function AdminNavigation({
  allowedSections,
  roleLabel,
}: {
  allowedSections: AdminSection[];
  roleLabel: string;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [navigationQuery, setNavigationQuery] = useState("");
  const [collapsedGroups, setCollapsedGroups] = useState(() => new Set(groups.slice(1).map(group => group.label)));
  const searchParams = useSearchParams();
  const section = searchParams.get("section") ?? "overview";
  const activePanel = searchParams.get("panel");
  const active = section === "reports" ? "cases" : section;
  useEffect(() => {
    const group = groups.find(item => item.sections.some(id => id === active));
    if (!group) return;
    setCollapsedGroups(current => { const next = new Set(current); next.delete(group.label); return next; });
  }, [active]);
  const visibleItemById = new Map(
    items
      .filter(
        (item) =>
          allowedSections.includes(item.id) &&
          (!navigationQuery.trim() ||
            item.label.includes(navigationQuery.trim()) ||
            item.id.includes(navigationQuery.trim().toLowerCase())),
      )
      .map((item) => [item.id, item]),
  );

  const links = (
    group: (typeof groups)[number],
    onNavigate?: () => void,
  ) =>
    group.sections.flatMap((sectionId) => {
      const item = visibleItemById.get(sectionId);
      if (!item) return [];
      const Icon = item.icon;
      return (
        <Link
          key={item.id}
          href={item.id === "overview" ? "/admin" : `/admin?section=${item.id}`}
          className={cn(
            "group flex min-h-11 shrink-0 items-center gap-3 rounded-[10px] px-3.5 text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
            active === item.id && !(item.id === "flags" && activePanel === "safety")
              ? "bg-primary/10 text-primary"
              : "text-muted-foreground hover:bg-secondary hover:text-foreground",
          )}
          aria-current={active === item.id && !(item.id === "flags" && activePanel === "safety") ? "page" : undefined}
          onClick={onNavigate}
        >
          <Icon className={cn(
            "size-4.5 transition-transform",
            active === item.id ? "scale-110" : "group-hover:scale-105",
          )} />
          {item.label}
        </Link>
      );
    });

  async function logout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await apiRequest("/api/admin/auth/logout", { method: "POST" });
    } finally {
      window.location.replace("/admin/login");
    }
  }

  const groupedLinks = (onNavigate?: () => void) =>
    groups.flatMap((group) => {
      const children = links(group, onNavigate);
      if (!children.length) return [];
      const expanded = Boolean(navigationQuery.trim()) || !collapsedGroups.has(group.label);
      const contentId = `admin-${onNavigate ? "mobile" : "desktop"}-${group.sections[0]}`;
      return [
        <section key={group.label} className="grid gap-1">
          <button type="button" aria-expanded={expanded} aria-controls={contentId} className="mt-2 flex min-h-11 w-full items-center gap-2 rounded-[10px] px-3.5 text-left text-xs font-semibold text-muted-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" onClick={() => setCollapsedGroups(current => { const next = new Set(current); if (next.has(group.label)) next.delete(group.label); else next.add(group.label); return next; })}>
            <span className="flex-1">{group.label}</span><span className="text-[11px] tabular-nums">{children.length}</span><ChevronDown className={cn("size-3.5", !expanded && "-rotate-90")} />
          </button>
          <div id={contentId} hidden={!expanded} className="space-y-1">{children}</div>
        </section>,
      ];
    });

  const safetyLink = (onNavigate?: () => void) => allowedSections.includes("flags") ? (
    <Link
      href="/admin?section=flags&panel=safety"
      className={cn(
        "group flex min-h-11 items-center gap-3 rounded-[12px] px-3.5 text-[13px] font-bold transition-all duration-200",
        active === "flags" && activePanel === "safety"
          ? "bg-primary/10 text-primary"
          : "text-muted-foreground hover:bg-secondary hover:text-foreground",
      )}
      onClick={onNavigate}
      aria-current={active === "flags" && activePanel === "safety" ? "page" : undefined}
    >
      <ShieldCheck className="size-4.5" />
      敏感词 / 安全规则
    </Link>
  ) : null;

  return (
    <>
      <AdminCommandPalette />
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-border bg-card lg:flex">
        <div className="border-b border-border px-5 py-5">
          <div className="flex items-center gap-2.5">
            <div className="flex size-10 items-center justify-center rounded-[14px] bg-gradient-to-br from-[var(--theme-gradient-from)] to-[var(--theme-gradient-to)] shadow-[0_4px_14px_rgba(14,165,233,0.25)]">
              <ShieldCheck className="size-5 text-white" />
            </div>
            <div>
              <p className="text-[10px] font-black uppercase tracking-wider text-primary/80">校园同学圈</p>
              <p className="mt-0.5 text-[15px] font-black text-foreground">平台治理后台</p>
            </div>
          </div>
          <div className="mt-4 flex items-center justify-between gap-2 rounded-[10px] bg-secondary/60 px-3 py-2">
            <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground/70">当前职责</p>
            <p className="mt-1 text-[13px] font-black text-foreground">
              {roleLabel}
            </p>
          </div>
          <button
            type="button"
            className="mt-4 flex min-h-11 w-full items-center gap-3 rounded-[12px] border border-border bg-secondary/40 px-3 text-left text-sm font-semibold text-muted-foreground hover:border-primary/30 hover:bg-primary/5 hover:text-foreground"
            onClick={openAdminCommandPalette}
          >
            <Search className="size-4" />
            <span className="min-w-0 flex-1">全局查找</span>
            <kbd className="rounded border border-border bg-card px-1.5 py-0.5 text-[10px] font-bold text-muted-foreground/70">
              Ctrl K
            </kbd>
          </button>
          <label className="relative mt-4 block">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground/70" />
            <Input
              value={navigationQuery}
              aria-label="查找后台功能"
              placeholder="查找后台功能"
              className="h-10 rounded-[12px] border-border bg-secondary/40 pl-9 text-sm"
              onChange={(event) => setNavigationQuery(event.target.value)}
            />
          </label>
        </div>
        <nav
          aria-label="平台后台导航"
          className="no-scrollbar grid flex-1 content-start overflow-y-auto px-4 py-3"
        >
          <section className="grid gap-1">
            <div className="px-3.5 pb-1 pt-3"><p className="text-[10px] font-black tracking-wide text-muted-foreground">总控台</p><p className="mt-0.5 text-[9px] leading-4 text-muted-foreground/70">当前状态与关键指标</p></div>
            {links({ label: "", description: "", sections: ["overview"] })}
            {safetyLink()}
          </section>
          {groupedLinks()}
        </nav>
        <div className="border-t border-border p-4">
          <Button asChild type="button" variant="ghost" className="mb-2 w-full justify-start h-11 rounded-[14px] text-muted-foreground">
            <Link href="/admin/security"><KeyRound className="size-4" />账号安全</Link>
          </Button>
          <Button
            type="button"
            variant="outline"
            className="w-full justify-start h-11 rounded-[14px] text-muted-foreground hover:bg-secondary hover:text-foreground border-border"
            disabled={loggingOut}
            onClick={() => void logout()}
          >
            <LogOut className="size-4" />
            {loggingOut ? "正在退出" : "退出后台"}
          </Button>
        </div>
      </aside>

      <header className="sticky top-0 z-30 flex min-h-14 items-center justify-between border-b border-border bg-card px-4 lg:hidden">
        <div className="flex items-center gap-2.5">
          <div className="flex size-9 items-center justify-center rounded-[12px] bg-gradient-to-br from-[var(--theme-gradient-from)] to-[var(--theme-gradient-to)] shadow-md">
            <ShieldCheck className="size-4.5 text-white" />
          </div>
          <div>
            <p className="text-[10px] font-black uppercase tracking-wider text-primary/80">校园同学圈</p>
            <p className="text-[14px] font-black text-foreground">平台治理后台</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="icon"
            variant="outline"
            className="rounded-[12px] border-border text-muted-foreground hover:bg-secondary"
            aria-label="打开后台全局搜索"
            onClick={openAdminCommandPalette}
          >
            <Search className="size-5" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="outline"
            className="rounded-[12px] border-border text-muted-foreground hover:bg-secondary"
            aria-label="打开后台菜单"
            onClick={() => setMobileOpen(true)}
          >
            <Menu className="size-5" />
          </Button>
        </div>
      </header>

      <MockSheet
        open={mobileOpen}
        title="后台模块"
        description="只显示当前管理身份具备权限的模块。"
        surface="solid"
        onClose={() => setMobileOpen(false)}
      >
        <div className="mb-3 rounded-[16px] border-2 border-primary/15 bg-gradient-to-br from-primary/5 to-transparent px-4 py-3.5">
          <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground/70">当前职责</p>
          <p className="mt-1 text-[14px] font-black text-foreground">{roleLabel}</p>
        </div>
        <label className="relative mb-2 block">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground/70" />
          <Input
            value={navigationQuery}
            aria-label="查找后台功能"
            placeholder="查找后台功能"
            className="h-11 rounded-[12px] border-border pl-9"
            onChange={(event) => setNavigationQuery(event.target.value)}
          />
        </label>
        <Button
          type="button"
          variant="outline"
          className="mb-3 min-h-11 justify-start rounded-[12px] border-border"
          onClick={() => {
            setMobileOpen(false);
            openAdminCommandPalette();
          }}
        >
          <Search className="size-4" />
          全局搜索用户、内容与案件
        </Button>
        <nav aria-label="平台后台移动导航" className="grid">
          <section className="grid gap-1">
            <div className="px-3.5 pb-1 pt-3"><p className="text-[10px] font-black tracking-wide text-muted-foreground">总控台</p><p className="mt-0.5 text-[9px] leading-4 text-muted-foreground/70">当前状态与关键指标</p></div>
            {links({ label: "", description: "", sections: ["overview"] }, () => setMobileOpen(false))}
            {safetyLink(() => setMobileOpen(false))}
          </section>
          {groupedLinks(() => setMobileOpen(false))}
          <Button asChild type="button" variant="ghost" className="mt-4 justify-start h-11 rounded-[14px] text-muted-foreground">
            <Link href="/admin/security" onClick={() => setMobileOpen(false)}><KeyRound className="size-4" />账号安全</Link>
          </Button>
          <Button
            type="button"
            variant="outline"
            className="mt-5 justify-start h-11 rounded-[14px] text-muted-foreground border-border"
            disabled={loggingOut}
            onClick={() => void logout()}
          >
            <LogOut className="size-4" />
            {loggingOut ? "正在退出" : "退出后台"}
          </Button>
        </nav>
      </MockSheet>
    </>
  );
}
