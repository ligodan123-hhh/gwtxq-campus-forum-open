"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  BellOff,
  BookOpen,
  BriefcaseBusiness,
  CalendarCheck,
  Crown,
  EyeOff,
  Gamepad2,
  HeartHandshake,
  MessageCircle,
  PackageSearch,
  PenLine,
  Pin,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  UserMinus,
  Users,
  VolumeX,
} from "lucide-react";

import { FeedLayoutClient } from "@/components/feed-layout-client";
import { FunctionCircleModule } from "@/components/function-circle-modules";
import { MobileShell } from "@/components/mobile-shell";
import { MockDialog } from "@/components/mock-dialog";
import { MockSheet } from "@/components/mock-sheet";
import { ProfileAvatarLink } from "@/components/profile-avatar-link";
import { CircleAvatar } from "@/components/circle-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { EditorField, EditorSection } from "@/components/mobile-editor";
import { useMockStore } from "@/hooks/use-mock-store";
import {
  getAllUsers,
  profiles,
  type Circle,
  type CircleFeatureType,
  type HomeFeedItem,
} from "@/lib/mock-data";
import {
  canManageCircle,
  applyPostInteractions,
  getCircleFromStore,
  getCircleMemberIds,
  getRemovedCirclePostIds,
  filterBlockedContent,
  isCircleOwner,
  isOfficialCircle,
} from "@/lib/mock-store";
import { cn } from "@/lib/utils";
import {
  getCircleContributionSummary,
  getCircleCreationEligibility,
  getPendingOwnershipInvitations,
} from "@/lib/circle-governance";

const coverClass = {
  teal: "from-secondary/60 to-secondary/20",
  blue: "from-secondary/60 to-secondary/20",
  gold: "from-secondary/60 to-secondary/20",
  coral: "from-secondary/60 to-secondary/20",
  mint: "from-secondary/60 to-secondary/20",
};

const featureIcons: Record<CircleFeatureType, typeof Users> = {
  market: ShoppingBag,
  errand: BriefcaseBusiness,
  skills: HeartHandshake,
  buddy: Users,
  lost: PackageSearch,
  treehole: MessageCircle,
};

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function featurePublishHref(circle: Circle) {
  const map: Partial<Record<CircleFeatureType, string>> = {
    market: "market",
    errand: "errand",
    skills: "skills",
    buddy: "buddy",
    lost: "lost",
    treehole: "treehole",
  };
  const type = map[circle.featureType ?? "buddy"] ?? "daily";

  return `/post/new?type=${type}&from=${encodeURIComponent(`/circles/${circle.slug}`)}`;
}

function FeatureHeader({
  circle,
  onHide,
}: {
  circle: Circle;
  onHide: () => void;
}) {
  const Icon = featureIcons[circle.featureType ?? "buddy"];
  const iconAccent = "bg-primary/10 text-primary";

  return (
    <section className={cn("rounded-[14px] border border-border/40 bg-card shadow-cardA overflow-hidden p-0 bg-gradient-to-br", coverClass[circle.accent])}>
      <div className="p-5">
        <div className="flex items-start gap-3.5">
          <span className={cn("flex size-[56px] shrink-0 items-center justify-center rounded-[14px]", iconAccent)}>
            <Icon className="size-[26px]" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap gap-1.5">
              <Badge className={cn("text-[11px] font-bold", iconAccent)}>功能圈</Badge>
              <Badge variant="outline" className="text-[11px] font-bold border-border/45 bg-card/60">默认已加入</Badge>
            </div>
            <h1 className="mt-3 break-words text-[24px] font-black leading-9 text-foreground">{circle.name}</h1>
            <p className="mt-1.5 text-[13px] leading-6 text-foreground/70">{circle.description}</p>
          </div>
        </div>

        <div className="bg-secondary/40 mt-4 grid grid-cols-3 gap-2 rounded-[14px] p-2.5 text-center">
          <div>
            <p className="text-[17px] font-black text-primary">{circle.members.toLocaleString()}</p>
            <p className="text-[11px] text-foreground/60">默认成员</p>
          </div>
          <div>
            <p className="text-[17px] font-black text-primary">+{circle.activeToday}</p>
            <p className="text-[11px] text-foreground/60">今日新内容</p>
          </div>
          <div>
            <p className="truncate text-[17px] font-black text-primary">{circle.heat}</p>
            <p className="text-[11px] text-foreground/60">状态</p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <Button asChild className="h-12 rounded-[16px] shadow-cardA font-bold">
            <Link href={featurePublishHref(circle)}>
              <PenLine className="size-[18px]" />
              发布
            </Link>
          </Button>
          <Button type="button" variant="outline" className="h-12 rounded-[16px] border-border/45 bg-card/80 shadow-cardA font-bold" onClick={onHide}>
            <EyeOff className="size-[18px]" />
            隐藏此功能圈
          </Button>
        </div>
      </div>
    </section>
  );
}

function MiniTabs({
  items,
  value,
  onChange,
}: {
  items: string[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="relative max-w-full overflow-hidden">
      <div className="no-scrollbar -mx-4 overflow-x-auto px-4 pr-8 sm:-mx-5 sm:px-5">
        <div className="flex w-max gap-2">
          {items.map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={value === item}
              className={cn(
                "chip-a shrink-0",
                value === item ? "chip-a-active" : "border border-border/45 bg-card/80",
              )}
              onClick={() => onChange(item)}
            >
              {item}
            </button>
          ))}
        </div>
      </div>
      <span className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-background to-transparent" />
    </div>
  );
}

export function CircleDetailClient({
  slug,
  initialCircle,
  initialItems,
  returnHref,
}: {
  slug: string;
  initialCircle: Circle | null;
  initialItems: HomeFeedItem[];
  returnHref?: string | null;
}) {
  const {
    ready,
    state,
    joinCircle,
    leaveCircle,
    checkInCircle,
    updateCircleProfile,
    updateCircleAnnouncement,
    removeCirclePost,
    pinCirclePost,
    kickCircleMember,
    muteCircleMember,
    setCircleAdmin,
    muteOfficialCircle,
    hideOfficialCircle,
    inviteCircleOwnerCandidates,
    respondCircleOwnershipInvitation,
    archiveCircle,
  } = useMockStore();
  const [manageOpen, setManageOpen] = useState(false);
  const [manageTab, setManageTab] = useState<"profile" | "content" | "members" | "notice">("profile");
  const [notice, setNotice] = useState("");
  const [transferCandidateIds, setTransferCandidateIds] = useState<string[]>([]);
  const [confirm, setConfirm] = useState<{ title: string; description: string; action: () => void } | null>(null);
  const [draft, setDraft] = useState({
    name: "",
    description: "",
    rules: "",
    announcement: "",
    tags: "",
    access: "public" as const,
  });

  const circle = useMemo(() => getCircleFromStore(state, slug) ?? initialCircle, [initialCircle, slug, state]);
  const owner = isCircleOwner(circle ?? undefined, state.profile.id);
  const active = circle?.lifecycleStatus !== "archived";
  const canManage = active && canManageCircle(circle ?? undefined, state.profile.id);
  const currentUserIsAdmin = Boolean(circle?.adminIds?.includes(state.profile.id));
  const joined = Boolean(
    active && circle &&
      (isOfficialCircle(circle) ||
        owner ||
        state.joinedCircleSlugs.includes(circle.slug) ||
        getCircleMemberIds(circle).includes(state.profile.id)),
  );
  const checkedIn = state.circleCheckIns[slug] === todayKey();
  const removedIds = getRemovedCirclePostIds(state, slug);
  const pinnedIds = circle?.pinnedPostIds ?? [];
  const localCircleItems = state.myPosts.filter(
    (item) => item.sourceType === "circle" && item.sourceSlug === slug,
  );
  const visibleItems = [...localCircleItems, ...initialItems]
    .filter((item, index, list) => list.findIndex((candidate) => candidate.detailId === item.detailId) === index)
    .filter((item) => !state.deletedPostIds.includes(item.detailId))
    .filter((item) => !removedIds.includes(item.detailId))
    .filter((item) => filterBlockedContent(state, [item]).length > 0)
    .map((item) => {
      const edit = state.postEdits[item.detailId];

      return edit
        ? {
            ...item,
            title: edit.title,
            excerpt: edit.excerpt,
            tags: edit.tags ?? item.tags,
          }
        : item;
    })
    .map((item) => applyPostInteractions(state, item))
    .sort(
      (a, b) =>
        Number(pinnedIds.includes(b.detailId)) - Number(pinnedIds.includes(a.detailId)) ||
        Date.parse(b.createdAtIso ?? "") - Date.parse(a.createdAtIso ?? ""),
    );
  const memberIds = getCircleMemberIds(circle ?? undefined);
  const members = profiles.filter((profile) => memberIds.includes(profile.id));
  const visibleMembers = members.length > 0 ? members : profiles.slice(0, 3);
  const pendingOwnershipInvitation = getPendingOwnershipInvitations(state, state.profile.id)
    .find((invitation) => invitation.circleSlug === slug);

  useEffect(() => {
    if (!circle) return;
    setDraft({
      name: circle.name,
      description: circle.description,
      rules: circle.rules ?? "",
      announcement: circle.announcement ?? circle.customNotice ?? "",
      tags: circle.tags.join("、"),
      access: "public",
    });
  }, [circle]);

  if (!circle) {
    return (
      <MobileShell mainClassName="space-y-4">
        <Button asChild variant="ghost" className="w-fit rounded-full px-3">
          <Link href={returnHref ?? "/circles"}><ArrowLeft className="size-4" />返回圈子</Link>
        </Button>
        <Card className="theme-card rounded-[22px]">
          <CardContent className="p-5 text-sm leading-6 text-muted-foreground">
          {ready ? "没有找到这个圈子，它可能已被删除或暂不可见。" : "正在读取圈子信息..."}
          </CardContent>
        </Card>
      </MobileShell>
    );
  }

  if (isOfficialCircle(circle)) {
    return (
      <MobileShell mainClassName="space-y-5">
        <Button asChild variant="ghost" className="w-fit rounded-full px-3">
          <Link href={returnHref ?? "/circles?tab=features"}><ArrowLeft className="size-4" />返回功能圈</Link>
        </Button>
        <FeatureHeader
          circle={circle}
          onHide={() => {
            hideOfficialCircle(circle.slug, true);
            setNotice("已隐藏该功能圈，可在设置里的已隐藏功能圈管理中恢复。");
          }}
        />
        {notice ? <p className="rounded-[18px] bg-primary/10 p-3 text-sm font-semibold text-primary">{notice}</p> : null}
        <FunctionCircleModule circle={circle} />
      </MobileShell>
    );
  }

  const userCircle = circle;

  function saveCircleProfile() {
    updateCircleProfile(userCircle.slug, {
      name: draft.name.trim() || userCircle.name,
      description: draft.description.trim() || userCircle.description,
      coverNote: draft.description.trim() || userCircle.coverNote,
      rules: draft.rules.trim(),
      tags: draft.tags
        .split(/[、,#\s]+/)
        .map((tag) => tag.trim())
        .filter(Boolean)
        .slice(0, 8),
      access: draft.access,
    });
    setNotice("圈子资料已保存。");
  }

  function saveAnnouncement() {
    updateCircleAnnouncement(userCircle.slug, draft.announcement.trim());
    setNotice("圈子公告已更新。");
  }

  function confirmDanger(title: string, description: string, action: () => void) {
    setConfirm({ title, description, action });
  }

  function renderManageSheet() {
    const tabs = [
      ...(owner ? [{ key: "profile", label: "资料" } as const] : []),
      { key: "content", label: "内容" },
      { key: "members", label: "成员" },
      { key: "notice", label: "公告" },
    ] as const;

    return (
      <div className="grid gap-4">
        <div className={cn("grid gap-2", owner ? "grid-cols-4" : "grid-cols-3")}>
          {tabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              className={cn(
                "tap-feedback h-10 rounded-full text-sm font-bold",
                manageTab === tab.key ? "bg-primary text-primary-foreground" : "bg-secondary/60 text-muted-foreground",
              )}
              onClick={() => setManageTab(tab.key)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {manageTab === "profile" && owner ? (
          <div className="pb-2">
            <div className="grid grid-cols-2 gap-2">
              <div className="flex aspect-[4/3] items-center justify-center rounded-[18px] bg-secondary/55 text-sm text-muted-foreground">
                头像占位
              </div>
              <div className="flex aspect-[4/3] items-center justify-center rounded-[18px] bg-secondary/55 text-sm text-muted-foreground">
                封面占位
              </div>
            </div>
            <EditorSection title="基本资料" description="名称与简介会显示在圈子入口和详情页。">
              <EditorField label="圈子名称" hint={`${draft.name.length}/24`}><Input value={draft.name} maxLength={24} placeholder="给圈子一个清楚的名字" className="h-12 rounded-[14px] bg-secondary/35" onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} /></EditorField>
              <EditorField label="圈子简介"><Textarea value={draft.description} placeholder="一句话说明大家会在这里做什么" className="min-h-[104px] rounded-[14px] bg-secondary/35 leading-6" onChange={(event) => setDraft((current) => ({ ...current, description: event.target.value }))} /></EditorField>
              <EditorField label="圈子标签" hint="用顿号分隔"><Input value={draft.tags} placeholder="自习、摄影、英语" className="h-12 rounded-[14px] bg-secondary/35" onChange={(event) => setDraft((current) => ({ ...current, tags: event.target.value }))} /></EditorField>
            </EditorSection>
            <EditorSection title="社区规则" description="普通圈子统一公开加入，平台仍会治理违规内容。">
              <EditorField label="圈子规则"><Textarea value={draft.rules} placeholder="例如：不发广告，不公开个人隐私" className="min-h-[104px] rounded-[14px] bg-secondary/35 leading-6" onChange={(event) => setDraft((current) => ({ ...current, rules: event.target.value }))} /></EditorField>
              <div className="rounded-[14px] bg-primary/8 p-3 text-sm font-semibold text-primary">公开加入 · 无成员审核</div>
            </EditorSection>
            <Button type="button" className="mt-5 h-12 w-full rounded-[16px]" disabled={!draft.name.trim()} onClick={saveCircleProfile}>保存圈子资料</Button>
            <Button
              type="button"
              variant="destructive"
              className="mt-3 min-h-11 w-full rounded-[16px]"
              onClick={() => confirmDanger(
                "删除圈子",
                "圈子会从列表和搜索中消失，并停止加入、发帖和群聊新消息；历史内容和消息仍会保留。",
                () => {
                  if (archiveCircle(userCircle.slug)) {
                    setManageOpen(false);
                    setNotice("圈子已关闭，你现在可以重新创建符合规则的新圈子。");
                  }
                },
              )}
            >
              <Trash2 className="size-4" />
              删除这个圈子
            </Button>
          </div>
        ) : null}

        {manageTab === "content" ? (
          <div className="grid gap-3">
            {visibleItems.length > 0 ? visibleItems.map((item) => {
              const pinned = pinnedIds.includes(item.detailId);
              return (
                <article key={item.detailId} className="rounded-[18px] bg-secondary/35 p-3">
                  <p className="line-clamp-2 text-sm font-bold">{item.title}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{item.authorName} · {item.createdAt}</p>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <Button type="button" size="sm" variant="outline" className="rounded-full" onClick={() => pinCirclePost(userCircle.slug, item.detailId, !pinned)}>
                      <Pin className="size-4" />
                      {pinned ? "取消置顶" : "置顶"}
                    </Button>
                    <Button type="button" size="sm" variant="destructive" className="rounded-full" onClick={() => confirmDanger("移除内容", "确认从圈内内容流隐藏这条内容？", () => removeCirclePost(userCircle.slug, item.detailId))}>
                      <Trash2 className="size-4" />
                      删除/隐藏
                    </Button>
                  </div>
                </article>
              );
            }) : (
              <p className="rounded-[18px] bg-secondary/35 p-4 text-sm text-muted-foreground">暂无可管理的圈内内容。</p>
            )}
          </div>
        ) : null}

        {manageTab === "members" ? (
          <div className="grid gap-3">
            {visibleMembers.map((member) => {
              const isOwner = member.id === userCircle.ownerId;
              const isAdmin = userCircle.adminIds?.includes(member.id) ?? false;
              const canManage = getAllUsers().find((user) => user.id === member.id)?.campusAccessStatus === "approved";
              return (
                <article key={member.id} className="flex min-w-0 items-center gap-3 rounded-[18px] bg-secondary/35 p-3">
                  <ProfileAvatarLink profileId={member.id} initials={member.initials} name={member.nickname} className="size-10 bg-card text-xs" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold">{member.nickname}</p>
                    <p className="truncate text-xs text-muted-foreground">{isOwner ? "圈主" : isAdmin ? "管理员" : member.badges[0]}</p>
                  </div>
                  {!isOwner && (owner || (currentUserIsAdmin && !isAdmin)) ? (
                    <div className="flex shrink-0 gap-1">
                      {owner ? <Button type="button" size="sm" variant={isAdmin ? "secondary" : "outline"} className="rounded-full px-2" disabled={!isAdmin && !canManage} title={!isAdmin && !canManage ? "完成校园身份认证后才能担任管理员" : undefined} onClick={() => setCircleAdmin(userCircle.slug, member.id, !isAdmin)}>
                        {isAdmin ? "管理员" : "设管"}
                      </Button> : null}
                      <Button type="button" size="sm" variant="destructive" className="rounded-full px-2" onClick={() => confirmDanger("移除成员", `确认将 ${member.nickname} 移出圈子？`, () => kickCircleMember(userCircle.slug, member.id))}>
                        <UserMinus className="size-4" />
                      </Button>
                    </div>
                  ) : null}
                </article>
              );
            })}
            {owner ? (
              <section className="mt-2 rounded-[14px] border border-amber-500/25 bg-amber-500/8 p-4">
                <div className="flex items-start gap-3">
                  <Crown className="mt-0.5 size-5 shrink-0 text-amber-700 dark:text-amber-300" />
                  <div className="min-w-0">
                    <h3 className="font-black">交接圈主并退出</h3>
                    <p className="mt-1 text-xs leading-5 text-muted-foreground">可同时邀请多位现有成员，第一位接受者成为新圈主；在有人接受前，你仍是圈主且不能退出。</p>
                  </div>
                </div>
                <div className="mt-3 grid gap-2">
                  {visibleMembers.filter((member) => member.id !== userCircle.ownerId).map((member) => {
                    const eligibility = getCircleCreationEligibility(state, member.id);
                    const selected = transferCandidateIds.includes(member.id);
                    const contribution = getCircleContributionSummary(state, member.id);
                    return (
                      <button
                        key={`transfer-${member.id}`}
                        type="button"
                        disabled={!eligibility.canCreate}
                        className={cn(
                          "tap-feedback flex min-h-12 min-w-0 items-center gap-3 rounded-[16px] border px-3 py-2 text-left",
                          selected ? "border-primary bg-primary/8" : "border-border/70 bg-card",
                          !eligibility.canCreate && "opacity-55",
                        )}
                        onClick={() => setTransferCandidateIds((items) => selected ? items.filter((id) => id !== member.id) : [...items, member.id])}
                      >
                        <span className={cn("flex size-5 shrink-0 items-center justify-center rounded-full border", selected && "border-primary bg-primary text-primary-foreground")}>
                          {selected ? <ShieldCheck className="size-3.5" /> : null}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-bold">{member.nickname}</span>
                          <span className="block truncate text-xs text-muted-foreground">有效贡献 {contribution.count} 次 · {eligibility.canCreate ? "可接任圈主" : eligibility.reason}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className="mt-3 w-full rounded-full"
                  disabled={!transferCandidateIds.length}
                  onClick={() => confirmDanger(
                    "发送圈主交接邀请",
                    `将向 ${transferCandidateIds.length} 位成员发送邀请；第一位接受者会成为新圈主，你将同步退出圈子。`,
                    () => {
                      inviteCircleOwnerCandidates(userCircle.slug, transferCandidateIds);
                      setTransferCandidateIds([]);
                      setNotice("圈主交接邀请已发送。有人接受前，你仍保留圈主身份。");
                    },
                  )}
                >
                  发送交接邀请
                </Button>
              </section>
            ) : null}
          </div>
        ) : null}

        {manageTab === "notice" ? (
          <div className="grid gap-3">
            <EditorSection title="圈子公告" description="成员进入圈子时会优先看到这段内容。">
              <Textarea value={draft.announcement} placeholder="写下近期活动、重要提醒或共同约定" className="min-h-[140px] rounded-[14px] bg-secondary/35 leading-6" onChange={(event) => setDraft((current) => ({ ...current, announcement: event.target.value }))} />
            </EditorSection>
            <Button type="button" className="rounded-full" onClick={saveAnnouncement}>发布/更新公告</Button>
            <Button type="button" variant="destructive" className="rounded-full" onClick={() => confirmDanger("删除公告", "确认清空当前圈子公告？", () => updateCircleAnnouncement(userCircle.slug, ""))}>删除公告</Button>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <MobileShell mainClassName="space-y-5">
      <Button asChild variant="ghost" className="w-fit rounded-full px-3">
        <Link href={returnHref ?? "/circles?tab=mine"}><ArrowLeft className="size-4" />返回圈子</Link>
      </Button>
      {pendingOwnershipInvitation ? (
        <section className="theme-card rounded-[22px] border-primary/25 p-4">
          <div className="flex items-start gap-3">
            <Crown className="mt-0.5 size-5 shrink-0 text-primary" />
            <div className="min-w-0 flex-1">
              <h2 className="font-black">圈主交接邀请</h2>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">现圈主邀请你接任「{circle.name}」。接受后你将占用一个圈子名额。</p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Button type="button" variant="secondary" className="rounded-full" onClick={() => {
                  respondCircleOwnershipInvitation(pendingOwnershipInvitation.id, false);
                  setNotice("已婉拒本次圈主交接邀请。");
                }}>婉拒</Button>
                <Button type="button" className="rounded-full" onClick={() => confirmDanger(
                  "接受圈主交接",
                  "接受后你会成为新圈主，原圈主将退出；该操作会取消其他候选人的邀请。",
                  () => {
                    const accepted = respondCircleOwnershipInvitation(pendingOwnershipInvitation.id, true);
                    setNotice(accepted ? "交接完成，你现在是新圈主。" : "暂时无法接任，请检查自己的圈子名额。");
                  },
                )}>接受</Button>
              </div>
            </div>
          </div>
        </section>
      ) : null}
      <section className={cn("rounded-[14px] border border-border/40 bg-card shadow-cardA overflow-hidden p-0 bg-gradient-to-br", coverClass[circle.accent])}>
        <div className="p-5">
          <div className="flex flex-wrap gap-1.5">
            <Badge className="text-[11px] font-bold bg-primary/10 text-primary border border-border/40">用户自建圈</Badge>
            <Badge variant="outline" className="text-[11px] font-bold border-border/45 bg-card/60">公开加入</Badge>
            {owner ? <Badge className="text-[11px] font-bold bg-primary/10 text-primary border border-border/40">你是圈主</Badge> : null}
          </div>
          <div className="mt-4 flex items-start gap-3">
            <CircleAvatar
              name={circle.name}
              avatarMediaId={circle.avatarMediaId}
              avatarUrl={circle.avatarUrl}
              className="size-14 rounded-[18px] text-base"
            />
            <div className="min-w-0 flex-1">
              <h1 className="break-words text-[24px] font-black leading-9 text-foreground">{circle.name}</h1>
              <p className="mt-1.5 text-[13px] leading-6 text-foreground/70">{circle.description}</p>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {circle.tags.map((tag) => (
              <Badge key={tag} className="text-[11px] font-bold chip-a border border-border/45 bg-card/70">#{tag}</Badge>
            ))}
          </div>

          <div className="bg-secondary/40 mt-4 grid grid-cols-3 gap-2 rounded-[14px] p-2.5 text-center">
            <div>
              <p className="text-[17px] font-black text-primary">{circle.members.toLocaleString()}</p>
              <p className="text-[11px] text-foreground/60">成员</p>
            </div>
            <div>
              <p className="text-[17px] font-black text-primary">+{circle.activeToday}</p>
              <p className="text-[11px] text-foreground/60">今日热度</p>
            </div>
            <div>
              <p className="truncate text-[17px] font-black text-primary">{circle.ownerName}</p>
              <p className="text-[11px] text-foreground/60">圈主</p>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2.5">
            {!active ? (
              <div className="col-span-2 rounded-[14px] border border-amber-300/70 bg-amber-50 p-3 text-sm leading-6 text-amber-900 dark:border-amber-800 dark:bg-amber-950/35 dark:text-amber-200">
                <strong className="block">这个圈子已关闭</strong>
                历史内容仍可查看，但不能加入、发布、签到或继续群聊。
              </div>
            ) : null}
            {active ? (
              <>
            {canManage ? (
              <Button type="button" variant="secondary" className="h-12 rounded-[16px] shadow-cardA font-bold" onClick={() => {
                setManageTab(owner ? "profile" : "content");
                setManageOpen(true);
              }}>
                <Crown className="size-[18px]" />
                {owner ? "圈主管理" : "管理员工具"}
              </Button>
            ) : joined ? (
              <Button
                type="button"
                variant="outline"
                className="h-12 rounded-[16px] border-border/45 bg-card/80 shadow-cardA font-bold"
                onClick={() =>
                  confirmDanger("退出圈子", `确认退出「${circle.name}」？对应圈子群聊也会隐藏。`, () => {
                    leaveCircle(circle.slug);
                    setNotice("已退出圈子，对应圈子群聊也会从消息列表移除。");
                  })
                }
              >
                <Users className="size-[18px]" />
                退出圈子
              </Button>
            ) : (
              <Button
                type="button"
                className="h-12 rounded-[16px] shadow-cardA font-bold"
                onClick={() => {
                  joinCircle(circle.slug);
                  setNotice("已加入圈子，对应圈子群聊已同步加入。");
                }}
              >
                <Users className="size-[18px]" />
                加入圈子
              </Button>
            )}

            <Button
              type="button"
              variant={checkedIn ? "secondary" : "default"}
              className="h-12 rounded-[16px] shadow-cardA font-bold"
              disabled={!joined || checkedIn}
              onClick={() => checkInCircle(circle.slug)}
            >
              <CalendarCheck className="size-[18px]" />
              {checkedIn ? "今日已签到" : "签到加热度"}
            </Button>

            {joined ? (
              <Button asChild className="h-12 rounded-[16px] shadow-cardA font-bold">
                <Link href={{ pathname: "/post/new", query: { type: "circle", circle: circle.slug, from: `/circles/${circle.slug}` } }}>
                  <PenLine className="size-[18px]" />
                  发圈内内容
                </Link>
              </Button>
            ) : (
              <Button type="button" variant="secondary" className="h-12 rounded-[16px] shadow-cardA font-bold" disabled>
                <PenLine className="size-[18px]" />
                加入后发布
              </Button>
            )}
            {joined ? (
              <Button asChild variant="outline" className="h-12 rounded-[16px] border-border/45 bg-card/80 shadow-cardA font-bold">
                <Link href={{ pathname: "/messages", query: { type: "group", circle: circle.slug } }}>
                  <MessageCircle className="size-[18px]" />
                  进入群聊
                </Link>
              </Button>
            ) : (
              <Button type="button" variant="outline" className="h-12 rounded-[16px] border-border/45 bg-card/80 shadow-cardA font-bold" disabled>
                <MessageCircle className="size-[18px]" />
                加入后进群
              </Button>
            )}
              </>
            ) : null}
          </div>
        </div>
      </section>

      {notice ? <p className="rounded-[14px] bg-primary/10 border border-border/40 px-4 py-3 text-[13px] font-bold text-primary">{notice}</p> : null}

      <section className="grid gap-3">
        <Card className="theme-card rounded-[22px]">
          <CardContent className="space-y-2 p-4">
            <div className="flex items-center gap-2 font-semibold">
              <MessageCircle className="size-4 text-primary" />
              圈子公告
            </div>
            <p className="text-sm leading-6 text-muted-foreground">
              {circle.announcement || circle.customNotice || "请发布与该圈子主题相关的内容，偏离主题可能被圈主或管理员移除。"}
            </p>
          </CardContent>
        </Card>
        <Card className="theme-card rounded-[22px]">
          <CardContent className="space-y-2 p-4">
            <div className="flex items-center gap-2 font-semibold">
              <BookOpen className="size-4 text-primary" />
              圈子规则
            </div>
            <p className="text-sm leading-6 text-muted-foreground">{circle.rules || "不公开敏感个人信息，内容需与圈子主题相关。"}</p>
          </CardContent>
        </Card>
      </section>

      <Card className="theme-card rounded-[22px]">
        <CardContent className="space-y-3 p-4">
          <div className="flex items-center gap-2 font-semibold">
            <Users className="size-4 text-primary" />
            成员榜
          </div>
          <div className="grid gap-2">
            {visibleMembers.slice(0, 4).map((member, index) => (
              <div key={member.id} className="theme-panel flex min-w-0 items-center gap-3 rounded-[14px] p-3">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold">{index + 1}</span>
                <ProfileAvatarLink profileId={member.id} initials={member.initials} name={member.nickname} className="size-8 bg-primary/12 text-xs text-primary shadow-none" />
                <span className="min-w-0 flex-1 text-sm">
                  <span className="block truncate">{member.nickname}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {member.id === circle.ownerId ? "圈主" : circle.adminIds?.includes(member.id) ? "管理员" : member.badges[0]}
                  </span>
                </span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {visibleItems.length > 0 ? (
        <FeedLayoutClient items={visibleItems} />
      ) : (
        <Card className="theme-card rounded-[22px]">
          <CardContent className="p-5 text-sm text-muted-foreground">这个圈子暂时没有公开内容。</CardContent>
        </Card>
      )}

      <MockSheet
        open={manageOpen && canManage}
        title={owner ? "圈主管理" : "管理员工具"}
        description={owner ? "管理资料、成员与圈主交接。" : "管理员可维护内容、公告与普通成员。"}
        onClose={() => setManageOpen(false)}
      >
        {renderManageSheet()}
      </MockSheet>

      <MockDialog
        open={Boolean(confirm)}
        title={confirm?.title ?? ""}
        description={confirm?.description}
        variant="confirm"
        onClose={() => setConfirm(null)}
        actions={(
          <>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setConfirm(null)}
          >
            取消
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            onClick={() => {
              confirm?.action();
              setConfirm(null);
            }}
          >
            确认
          </Button>
          </>
        )}
      />
    </MobileShell>
  );
}
