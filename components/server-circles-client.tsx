"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRightLeft,
  Camera,
  ChevronDown,
  Eye,
  EyeOff,
  FilePenLine,
  Flag,
  Info,
  LayoutDashboard,
  ListChecks,
  LoaderCircle,
  Megaphone,
  MessageCircleMore,
  PackageOpen,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserMinus,
  Users,
  UsersRound,
  WandSparkles,
} from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";

import type { ServerFeedItem } from "@/lib/community/types";
import {
  CircleHubView,
} from "@/components/circle-hub-view";
import { CampusRealLifeDiscoveryFilters } from "@/components/campus-real-life-discovery-filters";
import { ProfileContentFeed } from "@/components/profile-content-feed";
import { CircleAvatar } from "@/components/circle-avatar";
import { ServerCircleMembers, ServerCirclePosts, type CircleStreamMember } from "@/components/server-circle-streams";
import { canReadCircleMembers, circleMemberAccessGuard } from "@/components/server-circle-pagination";
import { MarketPricing } from "@/components/market-pricing";
import { UserAvatarLink } from "@/components/user-avatar-link";
import { MockDialog } from "@/components/mock-dialog";
import { MockSheet } from "@/components/mock-sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import { fromServerFeedItem } from "@/lib/community/server-feed-normalizer";
import { compressImageForUpload, uploadServerImage, type UploadedServerMedia } from "@/lib/server-media-client";
import { cn } from "@/lib/utils";
import {
  FEATURE_CIRCLE_DEFINITIONS,
  FEATURE_CIRCLE_META,
  type CircleHubItemViewModel,
  type CircleHubTab,
} from "@/lib/circle-hub";
import type { CircleFeatureType } from "@/lib/mock-data";
import type { CircleDiscoverSort } from "@/components/circle-hub-view";
import type { CircleRoleSummaryViewModel } from "@/lib/circle-governance";
import {
  matchesCampusRealLifeDiscovery,
  type CampusRealLifeDiscoveryFilter,
} from "@/lib/campus-real-life";
import { useAppBootstrap } from "@/hooks/use-app-bootstrap";
import { isPublishTypePublic } from "@/lib/platform-features";
import { useMeaningfulUi } from "@/hooks/use-meaningful-ui";
import { invalidateCommunityContentQueries } from "@/hooks/community/query-invalidation";

type CircleAvatarAsset = {
  id: string;
  publicUrl: string | null;
  width: number | null;
  height: number | null;
};

type ServerCircle = {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: string;
  official: boolean;
  auditStatus: string;
  visibility: string;
  lifecycleStatus: "active" | "archived";
  archivedAt?: string | null;
  archiveReason?: string;
  createdAt: string;
  avatarMediaId?: string | null;
  avatarUrl?: string | null;
  avatar?: CircleAvatarAsset | null;
  stats: { members: number; posts: number };
  viewer: { joined: boolean; role: string | null; owner: boolean };
};

type RelatedCircle = {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: string;
  stats: { members: number; posts: number };
  avatarMediaId?: string | null;
  avatarUrl?: string | null;
};

type CircleDetailMember = CircleStreamMember;

type CircleDetail = Omit<ServerCircle, "stats"> & {
  items: ServerFeedItem[];
  pinnedPostIds?: string[];
  stats: { members: number; posts: number };
  members: CircleDetailMember[];
  relatedCircles?: RelatedCircle[];
};
type CircleManagement = {
  circle: {
    id: string;
    slug: string;
    name: string;
    description: string;
    category: string;
    avatarMediaId?: string | null;
    avatar?: CircleAvatarAsset | null;
  };
  roleSummary: CircleRoleSummaryViewModel;
  members: Array<{
    userId: string;
    role: "owner" | "admin" | "member";
    joinedAt: string;
    nickname: string;
    initials: string;
  }>;
  content: Array<{
    id: string;
    title: string;
    auditStatus: "pending" | "approved" | "rejected" | "hidden";
    createdAt: string;
    authorId: string;
    authorName: string;
  }>;
  pendingCases: Array<{
    id: string;
    targetType: string;
    targetTitle: string;
    status: string;
    updatedAt: string;
  }>;
};
type ServerFeedPage = {
  items: ServerFeedItem[];
  nextCursor: string | null;
  sessionId: string | null;
};

const circleAuditStatusLabel = {
  pending: "待平台审核",
  approved: "正常展示",
  rejected: "未通过审核",
  hidden: "圈内隐藏",
} as const;

export function ServerCirclesClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedTab = searchParams.get("tab");
  const [activeTab, setActiveTab] = useState<CircleHubTab>(
    requestedTab === "features" ||
      requestedTab === "mine" ||
      requestedTab === "discover"
      ? requestedTab
      : "mine",
  );
  const [query, setQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState<string>("all");
  const [sortBy, setSortBy] = useState<CircleDiscoverSort>("activity");
  const [leaveTarget, setLeaveTarget] =
    useState<CircleHubItemViewModel | null>(null);
  const queryClient = useQueryClient();
  const circles = useQuery({ queryKey: ["circles"], queryFn: () => apiRequest<ServerCircle[]>("/api/circles") });
  const featureStats = useQuery({
    queryKey: ["circles", "feature-stats"],
    queryFn: () =>
      apiRequest<Record<string, number>>("/api/circles/hub"),
  });
  useMeaningfulUi(!circles.isLoading && !featureStats.isLoading, "/circles");
  const membership = useMutation({
    mutationFn: ({
      circle,
      leave,
    }: {
      circle: CircleHubItemViewModel;
      leave: boolean;
    }) =>
      apiRequest(`/api/circles/${circle.slug}`, {
        method: leave ? "DELETE" : "POST",
      }),
    onSuccess: async (_result, { circle: target, leave }) => {
      setLeaveTarget(null);
      if (!leave) circleMemberAccessGuard(queryClient, target.slug).verifySummary({ lifecycleStatus: "active", viewer: { joined: true } });
      queryClient.setQueryData<CircleDetail>(["circle", target.slug], current => current ? {
        ...current,
        viewer: { ...current.viewer, joined: !leave, role: leave ? null : "member" },
      } : current);
      await queryClient.cancelQueries({ queryKey: ["circle", target.slug, "members"] });
      queryClient.removeQueries({ queryKey: ["circle", target.slug, "members"] });
      if (leave) {
        await queryClient.cancelQueries({ queryKey: ["circle", target.slug, "management"] });
        queryClient.removeQueries({ queryKey: ["circle", target.slug, "management"] });
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["circles"] }),
        queryClient.invalidateQueries({ queryKey: ["circle", target.slug] }),
        queryClient.invalidateQueries({ queryKey: ["conversations"] }),
      ]);
    },
  });
  const ordinary = useMemo<CircleHubItemViewModel[]>(
    () =>
      (circles.data ?? []).map((circle, index) => ({
        id: circle.id,
        slug: circle.slug,
        name: circle.name,
        description: circle.description,
        category: circle.category,
        official: false,
        joined: circle.viewer.joined,
        owner: circle.viewer.owner,
        role: circle.viewer.role,
        memberCount: circle.stats.members,
        postCount: circle.stats.posts,
        activityLabel: `${circle.stats.members} 位成员 · ${circle.stats.posts} 条内容`,
        accent: (["teal", "blue", "gold", "mint"] as const)[index % 4],
        avatarMediaId: circle.avatarMediaId ?? null,
        avatarUrl: circle.avatarUrl ?? circle.avatar?.publicUrl ?? null,
      })),
    [circles.data],
  );
  const features = useMemo<CircleHubItemViewModel[]>(
    () =>
      FEATURE_CIRCLE_DEFINITIONS.map((definition) => {
        const total = featureStats.data?.[definition.featureType ?? ""] ?? 0;
        return {
          ...definition,
          joined: true,
          owner: false,
          role: null,
          memberCount: 0,
          postCount: total,
          activityLabel: featureStats.isError ? "动态数量暂不可用" : total ? `${total} 条内容` : "等待同学发布第一条内容",
        };
      }),
    [featureStats.data, featureStats.isError],
  );
  const owned = ordinary.filter((circle) => circle.owner);
  const joined = ordinary.filter(
    (circle) => circle.joined && !circle.owner,
  );
  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const circle of ordinary) {
      if (circle.category) set.add(circle.category);
    }
    return Array.from(set);
  }, [ordinary]);
  const discover = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered = ordinary.filter((circle) => {
      const matchQuery =
        !needle ||
        circle.name.toLowerCase().includes(needle) ||
        circle.category.toLowerCase().includes(needle) ||
        circle.description.toLowerCase().includes(needle);
      const matchCategory =
        activeCategory === "all" || circle.category === activeCategory;
      return matchQuery && matchCategory;
    });
    const sorted = [...filtered];
    if (sortBy === "members") {
      sorted.sort((a, b) => b.memberCount - a.memberCount);
    } else if (sortBy === "posts") {
      sorted.sort((a, b) => b.postCount - a.postCount);
    } else {
      // activity: 综合 = 成员数 + 帖子数 * 2
      sorted.sort(
        (a, b) =>
          b.memberCount + b.postCount * 2 - (a.memberCount + a.postCount * 2),
      );
    }
    return sorted;
  }, [ordinary, query, activeCategory, sortBy]);
  function selectTab(tab: CircleHubTab) {
    setActiveTab(tab);
    router.replace(`/circles?tab=${tab}`, { scroll: false });
  }
  return (
    <>
      <CircleHubView
        activeTab={activeTab}
        onTabChange={selectTab}
        features={features}
        owned={owned}
        joined={joined}
        discover={discover}
        query={query}
        onQueryChange={setQuery}
        categories={categories}
        activeCategory={activeCategory}
        onCategoryChange={setActiveCategory}
        sortBy={sortBy}
        onSortChange={setSortBy}
        loading={circles.isLoading || featureStats.isLoading}
        pendingSlug={membership.isPending ? membership.variables?.circle.slug : undefined}
        errorMessage={membership.isError ? membership.error.message : circles.isError || featureStats.isError ? "部分圈子信息加载失败，已加载内容仍保留。" : undefined}
        onRetry={() => {membership.reset(); void circles.refetch(); void featureStats.refetch();}}
        onJoin={(circle) => membership.mutate({ circle, leave: false })}
        onLeave={setLeaveTarget}
      />
      <MockDialog
        open={Boolean(leaveTarget)}
        title="退出圈子"
        description={
          leaveTarget
            ? `确认退出「${leaveTarget.name}」？对应圈子群聊也会同步退出。`
            : undefined
        }
        variant="confirm"
        onClose={() => setLeaveTarget(null)}
        actions={
          <>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setLeaveTarget(null)}
            >
              取消
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={membership.isPending}
              onClick={() => {
                if (leaveTarget)
                  membership.mutate({ circle: leaveTarget, leave: true });
              }}
            >
              确认退出
            </Button>
          </>
        }
      />
    </>
  );
}

export { ServerFeatureCircleClient } from "@/components/server-feature-circle-client";

export function ServerCircleDetailClient({
  slug,
  returnHref,
  manage = false,
}: {
  slug: string;
  returnHref?: string | null;
  manage?: boolean;
}) {
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [detailTab, setDetailTab] = useState<"feed" | "members" | "about">("feed");
  const [manageOpen, setManageOpen] = useState(manage);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [archiveConfirmation, setArchiveConfirmation] = useState("");
  const [manageSection, setManageSection] = useState<
    "overview" | "profile" | "members" | "content" | "reports"
  >("overview");
  const [profileName, setProfileName] = useState("");
  const [profileDescription, setProfileDescription] = useState("");
  const [avatar, setAvatar] = useState<UploadedServerMedia | null>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const pendingUploadIds = useRef<Set<string>>(new Set());
  const [notice, setNotice] = useState("");
  const [pendingMember, setPendingMember] = useState<{
    userId: string;
    nickname: string;
  } | null>(null);
  const [pendingContent, setPendingContent] = useState<{
    id: string;
    title: string;
    action: "hide" | "restore";
  } | null>(null);
  const [contentReason, setContentReason] = useState("");
  const [pendingTransfer, setPendingTransfer] = useState<{
    userId: string;
    nickname: string;
  } | null>(null);
  const queryClient = useQueryClient();
  const circle = useQuery({
    queryKey: ["circle", slug],
    queryFn: ({ signal }) => apiRequest<CircleDetail>(`/api/circles/${encodeURIComponent(slug)}?view=summary`, { signal }),
    retry: 1,
  });
  const canManage = Boolean(
    circle.data?.lifecycleStatus === "active" &&
      (circle.data?.viewer.role === "owner" ||
        circle.data?.viewer.role === "admin"),
  );
  const management = useQuery({
    queryKey: ["circle", slug, "management"],
    queryFn: () =>
      apiRequest<CircleManagement>(`/api/circles/${slug}/management`),
    enabled: canManage && manageOpen,
  });
  useEffect(() => {
    if (!management.data) return;
    setProfileName(management.data.circle.name);
    setProfileDescription(management.data.circle.description);
    // 已持久化的头像不再是 pending 上传，清出追踪集合。
    if (management.data.circle.avatarMediaId) {
      pendingUploadIds.current.delete(management.data.circle.avatarMediaId);
    }
    setAvatar(
      management.data.circle.avatar
        ? {
            id: management.data.circle.avatar.id,
            publicUrl: management.data.circle.avatar.publicUrl,
            width: management.data.circle.avatar.width,
            height: management.data.circle.avatar.height,
          }
        : null,
    );
  }, [management.data]);

  // 组件卸载时清理未保存的 pending 头像，避免产生孤儿 media。
  useEffect(() => {
    const pending = pendingUploadIds.current;
    return () => {
      for (const mediaId of pending) {
        void apiRequest("/api/media/delete", {
          method: "POST",
          body: JSON.stringify({ mediaId }),
        }).catch(() => undefined);
      }
    };
  }, []);

  async function uploadCircleAvatar(file: File) {
    if (!file.type.startsWith("image/")) {
      setNotice("请选择图片文件。");
      return;
    }
    setAvatarUploading(true);
    try {
      const uploaded = await uploadServerImage(await compressImageForUpload(file), "circle-avatar");
      // 上一次未持久化的 pending 上传直接作废。
      if (avatar?.id && pendingUploadIds.current.has(avatar.id)) {
        pendingUploadIds.current.delete(avatar.id);
        void apiRequest("/api/media/delete", {
          method: "POST",
          body: JSON.stringify({ mediaId: avatar.id }),
        }).catch(() => undefined);
      }
      pendingUploadIds.current.add(uploaded.id);
      setAvatar(uploaded);
    } catch (error) {
      setNotice(
        error instanceof ApiClientError
          ? error.message
          : "头像上传失败，请重试。",
      );
    } finally {
      setAvatarUploading(false);
    }
  }
  const membership = useMutation({
    mutationFn: (joined: boolean) =>
      apiRequest(`/api/circles/${slug}`, {
        method: joined ? "DELETE" : "POST",
      }),
    onMutate: () => setNotice(""),
    onSuccess: async (_result, wasJoined) => {
      if (!wasJoined) circleMemberAccessGuard(queryClient, slug).verifySummary({ lifecycleStatus: "active", viewer: { joined: true } });
      queryClient.setQueryData<CircleDetail>(["circle", slug], current => current ? {
        ...current,
        viewer: { ...current.viewer, joined: !wasJoined, role: wasJoined ? null : "member" },
      } : current);
      if (wasJoined) setManageOpen(false);
      await queryClient.cancelQueries({ queryKey: ["circle", slug, "members"] });
      queryClient.removeQueries({ queryKey: ["circle", slug, "members"] });
      if (wasJoined) {
        await queryClient.cancelQueries({ queryKey: ["circle", slug, "management"] });
        queryClient.removeQueries({ queryKey: ["circle", slug, "management"] });
      }
      setNotice(wasJoined ? "已退出圈子，对应圈子群聊也已退出。" : "已加入圈子，可以发布内容并查看完整成员。");
      await Promise.all([
        circle.refetch(),
        queryClient.invalidateQueries({ queryKey: ["circle", slug, "posts"] }),
        queryClient.invalidateQueries({ queryKey: ["circle", slug, "management"] }),
        queryClient.invalidateQueries({ queryKey: ["circles"] }),
        queryClient.invalidateQueries({ queryKey: ["conversations"] }),
      ]);
    },
    onError: error => setNotice(error instanceof ApiClientError ? error.message : "圈子成员关系更新失败，请重试。"),
  });
  const interaction = useMutation({
    mutationFn: ({
      id,
      action,
    }: {
      id: string;
      action: "like" | "save";
    }) => apiRequest(`/api/posts/${id}/${action}`, { method: "POST" }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["circle", slug, "posts"] }),
    onError: error => setNotice(error instanceof ApiClientError ? error.message : "互动保存失败，请重试。"),
  });
  const updateProfile = useMutation({
    mutationFn: () =>
      apiRequest(`/api/circles/${slug}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: profileName,
          description: profileDescription,
          avatarMediaId: avatar?.id ?? null,
        }),
      }),
    onSuccess: async () => {
      setNotice("圈子资料已更新。");
      await Promise.all([
        circle.refetch(),
        management.refetch(),
        queryClient.invalidateQueries({ queryKey: ["circles"] }),
        queryClient.invalidateQueries({ queryKey: ["search"] }),
        queryClient.invalidateQueries({ queryKey: ["conversations"] }),
        queryClient.invalidateQueries({ queryKey: ["me", "management"] }),
        invalidateCommunityContentQueries(queryClient),
      ]);
    },
    onError: () => setNotice("圈子资料保存失败，请检查内容后重试。"),
  });
  const updateMember = useMutation({
    mutationFn: (input: {
      action: "set_admin" | "remove";
      userId: string;
      enabled?: boolean;
    }) =>
      apiRequest(`/api/circles/${slug}/members`, {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
    onSuccess: async () => {
      setPendingMember(null);
      setNotice("成员角色已更新。");
      await Promise.all([
        management.refetch(),
        circle.refetch(),
        queryClient.invalidateQueries({ queryKey: ["circle", slug, "members"] }),
      ]);
    },
    onError: () => setNotice("成员操作失败，请刷新后重试。"),
  });
  const moderateContent = useMutation({
    mutationFn: () =>
      apiRequest(`/api/circles/${slug}/management`, {
        method: "PATCH",
        body: JSON.stringify({
          postId: pendingContent?.id,
          action: pendingContent?.action,
          reason: contentReason,
        }),
      }),
    onSuccess: async () => {
      setNotice(
        pendingContent?.action === "hide"
          ? "圈内内容已隐藏。"
          : "圈内内容已恢复。",
      );
      setPendingContent(null);
      setContentReason("");
      await Promise.all([management.refetch(), circle.refetch(), queryClient.invalidateQueries({ queryKey: ["circle", slug, "posts"] })]);
    },
    onError: () => setNotice("内容状态更新失败，请稍后重试。"),
  });
  const transferOwnership = useMutation({
    mutationFn: () =>
      apiRequest(`/api/circles/${slug}/ownership`, {
        method: "POST",
        body: JSON.stringify({
          candidateUserIds: pendingTransfer
            ? [pendingTransfer.userId]
            : [],
        }),
      }),
    onSuccess: () => {
      setNotice(
        `已向 ${pendingTransfer?.nickname ?? "所选成员"} 发送圈主交接邀请。对方接受前，你仍是圈主。`,
      );
      setPendingTransfer(null);
    },
    onError: () =>
      setNotice("交接邀请发送失败，请确认对方仍是成员且有可用圈子名额。"),
  });
  const archiveCircle = useMutation({
    mutationFn: () =>
      apiRequest(`/api/circles/${slug}/lifecycle`, {
        method: "POST",
        body: JSON.stringify({
          action: "archive",
          reason: `圈主主动删除圈子：${circle.data?.name ?? slug}`,
          idempotencyKey: `circle-archive:${crypto.randomUUID()}`,
        }),
      }),
    onSuccess: async () => {
      setArchiveOpen(false);
      setArchiveConfirmation("");
      setManageOpen(false);
      queryClient.setQueryData<CircleDetail>(["circle", slug], current => current ? { ...current, lifecycleStatus: "archived" } : current);
      await queryClient.cancelQueries({ queryKey: ["circle", slug, "members"] });
      queryClient.removeQueries({ queryKey: ["circle", slug, "members"] });
      await queryClient.cancelQueries({ queryKey: ["circle", slug, "management"] });
      queryClient.removeQueries({ queryKey: ["circle", slug, "management"] });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["circle", slug, "posts"] }),
        queryClient.invalidateQueries({ queryKey: ["circles"] }),
        queryClient.invalidateQueries({ queryKey: ["search"] }),
        queryClient.invalidateQueries({ queryKey: ["conversations"] }),
        queryClient.invalidateQueries({ queryKey: ["me", "management"] }),
        invalidateCommunityContentQueries(queryClient),
      ]);
      await circle.refetch();
    },
    onError: (error) => setNotice(
      error instanceof ApiClientError
        ? error.message
        : "圈子删除失败，请稍后重试。",
    ),
  });

  if (circle.isLoading)
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <LoaderCircle className="size-6 animate-spin text-primary" />
      </div>
    );
  if (!circle.data)
    return <div className="mx-auto max-w-[720px] space-y-4 px-4 py-12 text-center">
      <p role="alert">{circle.error instanceof ApiClientError && [403, 404].includes(circle.error.status) ? "圈子不存在或暂不可见。" : "圈子信息加载失败，请重试。"}</p>
      <Button type="button" className="min-h-11" disabled={circle.isFetching} onClick={() => void circle.refetch()}>重新加载圈子</Button>
      <Button asChild variant="outline" className="min-h-11"><Link href={returnHref ?? "/circles?tab=mine"}>返回圈子</Link></Button>
    </div>;
  const value = circle.data;
  const featurePublishType: Record<string, string> = {
    market: "market",
    errand: "errand",
    skills: "skills",
    buddy: "buddy",
    "lost-found": "lost",
    treehole: "treehole",
  };
  const active = value.lifecycleStatus === "active";
  const canPublish = active && (value.official || value.viewer.joined || value.viewer.owner);
  const publishHref =
    value.official && featurePublishType[value.slug]
      ? `/post/new?type=${featurePublishType[value.slug]}&from=${encodeURIComponent(`/circles/${slug}`)}`
      : `/post/new?type=circle&circle=${encodeURIComponent(slug)}&from=${encodeURIComponent(`/circles/${slug}`)}`;
  return (
    <div className="mx-auto min-h-dvh w-full max-w-[720px]">
      <header className="border-b border-border/60 bg-secondary/25 px-4 pb-4 pt-2">
        <Button asChild variant="ghost" size="sm" className="-ml-2 min-h-11 rounded-[11px]">
          <Link href={returnHref ?? (value.official ? "/circles?tab=features" : "/circles?tab=mine")}>
            <ArrowLeft className="size-4" />
            返回圈子
          </Link>
        </Button>
        <div className="mt-2 flex items-start gap-3">
          <CircleAvatar
            name={value.name}
            avatarMediaId={value.avatarMediaId}
            avatarUrl={value.avatarUrl ?? value.avatar?.publicUrl}
            className="size-14 rounded-[18px] text-base"
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="min-w-0 break-words text-xl font-bold leading-7">{value.name}</h1>
              {value.official ? (
                <span className="rounded-[7px] bg-primary/10 px-2 py-1 text-[10px] font-semibold text-primary">
                  公共圈
                </span>
              ) : null}
            </div>
            <p className="mt-1 line-clamp-2 break-words text-sm leading-6 text-muted-foreground">
              {value.description}
            </p>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">{value.stats.members} 位成员 · {value.stats.posts} 条公开内容 · {active ? value.viewer.role === "owner" ? "圈主" : value.viewer.role === "admin" ? "管理员" : value.viewer.joined ? "已加入" : "未加入" : "已关闭"}</p>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2">
          {!active ? (
            <div className="col-span-2 rounded-[13px] border border-border/70 bg-secondary/70 px-4 py-3 text-sm leading-6 text-muted-foreground">
              <strong className="block">这个圈子已关闭</strong>
              历史内容仍可查看，但不能加入、发布、签到或继续群聊。旧链接会永久保留此关闭状态。
            </div>
          ) : null}
          {active ? (
          <Button
            type="button"
            variant={value.viewer.joined ? "outline" : "default"}
            className="min-h-11 rounded-[13px]"
            disabled={membership.isPending || value.viewer.owner || value.official}
            onClick={() =>
              value.viewer.joined
                ? setLeaveOpen(true)
                : membership.mutate(false)
            }
          >
            {membership.isPending ? "正在更新…" : value.official
              ? "默认功能圈"
              : value.viewer.owner
                ? "我是圈主"
                : value.viewer.joined
                  ? "退出圈子"
                  : "加入圈子"}
          </Button>
          ) : null}
          {active ? (
            canPublish ? (
              <Button asChild variant="outline" className="min-h-11 rounded-[13px]">
                <Link href={publishHref}>
                  <Plus className="size-4" />
                  发布内容
                </Link>
              </Button>
            ) : (
              <Button type="button" variant="outline" className="min-h-11 rounded-[13px]" disabled>
                <Plus className="size-4" />
                加入后发布
              </Button>
            )
          ) : null}
          {canManage ? (
            <Button
              type="button"
              className="col-span-2 min-h-11 rounded-[13px]"
              onClick={() => setManageOpen(true)}
            >
              <Settings2 className="size-4" />
              管理圈子
            </Button>
          ) : null}
        </div>
      </header>
      {notice && (!manageOpen || !canManage) ? <p role="status" className="mx-4 mt-3 rounded-xl bg-secondary/60 px-3 py-2 text-sm leading-6">{notice}</p> : null}
      {circle.isError ? <div role="alert" className="mx-4 mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-destructive/25 bg-destructive/5 p-3"><p className="min-w-0 flex-1 text-sm leading-6">圈子信息刷新失败，已加载内容仍保留。</p><Button type="button" variant="outline" className="min-h-11" disabled={circle.isFetching} onClick={() => void circle.refetch()}>重试刷新</Button></div> : null}
      {value.official ? (
        <>
          <div className="pt-4">
            <ServerCirclePosts
              slug={slug}
              active={active}
              canPublish={canPublish}
              onLike={id => interaction.mutate({ id, action: "like" })}
              onSave={id => interaction.mutate({ id, action: "save" })}
            />
          </div>
          {value.relatedCircles && value.relatedCircles.length > 0 ? (
            <section className="px-4 pt-2">
              <div className="flex items-baseline justify-between px-1">
                <h2 className="text-[15px] font-extrabold tracking-tight text-foreground">
                  相似圈子
                </h2>
                <Link
                  href="/circles?tab=discover"
                  className="text-[12px] font-semibold text-primary"
                >
                  更多
                </Link>
              </div>
              <div className="no-scrollbar mt-2.5 flex gap-2.5 overflow-x-auto pb-1">
                {value.relatedCircles.map((related) => (
                  <Link
                    key={related.id}
                    href={`/circles/${related.slug}?from=${encodeURIComponent(`/circles/${slug}`)}`}
                    className="accent-card tap-feedback flex min-w-[160px] max-w-[180px] flex-1 flex-col p-3 active:scale-[0.98]"
                  >
                    <CircleAvatar
                      name={related.name}
                      avatarMediaId={related.avatarMediaId}
                      avatarUrl={related.avatarUrl}
                      className="size-10 rounded-[12px]"
                    />
                    <strong className="mt-2 block truncate text-[13px] font-bold">
                      {related.name}
                    </strong>
                    <span className="mt-1 line-clamp-2 block min-h-[32px] text-[11px] leading-4 text-muted-foreground">
                      {related.description}
                    </span>
                    <span className="mt-2 block text-[10px] font-semibold text-muted-foreground">
                      {related.stats.members} 位成员 · {related.stats.posts} 条内容
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          ) : null}
        </>
      ) : (
        <div className="space-y-4">
          <nav
            className="frosted-chipbar sticky top-0 z-10 grid grid-cols-3 rounded-[18px] p-1.5 shadow-navA"
            aria-label="圈子内容分区"
          >
            {([
              { key: "feed" as const, label: "动态" },
              { key: "members" as const, label: `成员${value.stats?.members ? ` ${value.stats.members}` : ""}` },
              { key: "about" as const, label: "介绍" },
            ]).map((tab) => (
              <button
                key={tab.key}
                type="button"
                aria-current={detailTab === tab.key ? "page" : undefined}
                className={cn(
                  "tap-feedback min-h-11 min-w-0 rounded-[13px] text-[13px] font-bold transition",
                  detailTab === tab.key
                    ? "bg-primary/12 text-primary shadow-cardA"
                    : "text-muted-foreground hover:text-foreground/80",
                )}
                onClick={() => setDetailTab(tab.key)}
              >
                {tab.label}
              </button>
            ))}
          </nav>

          {detailTab === "feed" ? (
            <>
              <ServerCirclePosts
                slug={slug}
                active={active}
                canPublish={canPublish}
                onLike={id => interaction.mutate({ id, action: "like" })}
                onSave={id => interaction.mutate({ id, action: "save" })}
              />
              {value.relatedCircles && value.relatedCircles.length > 0 ? (
                <section className="px-4">
                  <div className="flex items-baseline justify-between px-1">
                    <h2 className="text-[15px] font-extrabold tracking-tight text-foreground">
                      相似圈子
                    </h2>
                    <Link
                      href="/circles?tab=discover"
                      className="text-[12px] font-semibold text-primary"
                    >
                      更多
                    </Link>
                  </div>
                  <div className="no-scrollbar mt-2.5 flex gap-2.5 overflow-x-auto pb-1">
                    {value.relatedCircles.map((related) => (
                      <Link
                        key={related.id}
                        href={`/circles/${related.slug}?from=${encodeURIComponent(`/circles/${slug}`)}`}
                        className="accent-card tap-feedback flex min-w-[160px] max-w-[180px] flex-1 flex-col p-3 active:scale-[0.98]"
                      >
                        <CircleAvatar
                          name={related.name}
                          avatarMediaId={related.avatarMediaId}
                          avatarUrl={related.avatarUrl}
                          className="size-10 rounded-[12px]"
                        />
                        <strong className="mt-2 block truncate text-[13px] font-bold">
                          {related.name}
                        </strong>
                        <span className="mt-1 line-clamp-2 block min-h-[32px] text-[11px] leading-4 text-muted-foreground">
                          {related.description}
                        </span>
                        <span className="mt-2 block text-[10px] font-semibold text-muted-foreground">
                          {related.stats.members} 位成员 · {related.stats.posts} 条内容
                        </span>
                      </Link>
                    ))}
                  </div>
                </section>
              ) : null}
            </>
          ) : detailTab === "members" ? (
            <ServerCircleMembers
              slug={slug}
              preview={value.members}
              total={value.stats.members}
              canRead={canReadCircleMembers(value)}
              active={active}
              onManage={canManage ? () => { setManageSection("members"); setManageOpen(true); } : undefined}
            />
          ) : (
            <section className="grid gap-3 px-4">
              <div className="accent-card p-4">
                <h2 className="text-[13px] font-bold text-muted-foreground">
                  圈子介绍
                </h2>
                <p className="mt-2 text-[14px] leading-6 text-foreground">
                  {value.description || "圈主还没有填写介绍。"}
                </p>
              </div>
              <div className="accent-card grid grid-cols-2 divide-x divide-border/40 py-3 text-center">
                <div>
                  <strong className="block text-xl tabular-nums">
                    {value.stats?.members ?? 0}
                  </strong>
                  <span className="text-[11px] text-muted-foreground">成员</span>
                </div>
                <div>
                  <strong className="block text-xl tabular-nums">
                    {value.stats?.posts ?? 0}
                  </strong>
                  <span className="text-[11px] text-muted-foreground">内容</span>
                </div>
              </div>
              <dl className="accent-card grid gap-3 p-4 text-[13px]">
                <div className="flex items-center justify-between">
                  <dt className="text-muted-foreground">分类</dt>
                  <dd className="font-semibold">{value.category || "未分类"}</dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-muted-foreground">创建时间</dt>
                  <dd className="font-semibold">
                    {value.createdAt
                      ? new Date(value.createdAt).toLocaleDateString("zh-CN")
                      : "—"}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-muted-foreground">可见性</dt>
                  <dd className="font-semibold">
                    {value.visibility === "public" ? "公开圈子" : "私密圈子"}
                  </dd>
                </div>
              </dl>
              {canManage ? (
                <Button
                  type="button"
                  variant="outline"
                  className="rounded-[13px]"
                  onClick={() => setManageOpen(true)}
                >
                  <Settings2 className="size-4" />
                  管理圈子资料
                </Button>
              ) : null}
            </section>
          )}
        </div>
      )}
      <MockSheet
        open={manageOpen && canManage}
        title="管理圈子"
        description="只管理当前圈子的资料、成员、内容和举报。"
        surface="solid"
        size="full"
        onClose={() => setManageOpen(false)}
      >
        {management.isLoading ? (
          <LoaderCircle className="mx-auto my-16 size-6 animate-spin text-primary" />
        ) : management.data ? (
          <div className="space-y-5">
            {notice ? (
              <p role="status" className="rounded-[11px] bg-primary/10 p-3 text-sm text-primary">
                {notice}
              </p>
            ) : null}
            <nav
              aria-label="圈子管理分区"
              className="no-scrollbar -mx-5 flex gap-1 overflow-x-auto border-y border-border/60 bg-background px-5 py-2"
            >
              {[
                {
                  id: "overview" as const,
                  label: "概览",
                  icon: LayoutDashboard,
                },
                {
                  id: "profile" as const,
                  label: "资料与规则",
                  icon: FilePenLine,
                },
                {
                  id: "members" as const,
                  label: "成员",
                  icon: Users,
                },
                {
                  id: "content" as const,
                  label: "内容",
                  icon: ListChecks,
                },
                {
                  id: "reports" as const,
                  label: "举报",
                  icon: Flag,
                },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={manageSection === item.id}
                    className={`flex min-h-10 shrink-0 items-center gap-1.5 rounded-[10px] px-3 text-xs font-semibold ${
                      manageSection === item.id
                        ? "bg-foreground text-background"
                        : "text-muted-foreground hover:bg-secondary"
                    }`}
                    onClick={() => setManageSection(item.id)}
                  >
                    <Icon className="size-3.5" />
                    {item.label}
                  </button>
                );
              })}
            </nav>

            {manageSection === "overview" ? (
              <div className="space-y-5">
                <section className="rounded-[14px] border border-cyan-200/70 bg-cyan-50/70 p-4 dark:border-cyan-900/60 dark:bg-cyan-950/20">
                  <p className="text-xs font-semibold text-cyan-700 dark:text-cyan-300">
                    你的圈内职责
                  </p>
                  <h3 className="mt-1 text-lg font-bold">
                    {management.data.roleSummary.label}
                  </h3>
                  <p className="mt-1 text-sm leading-6 text-muted-foreground">
                    {management.data.roleSummary.description}
                  </p>
                </section>
                <section className="grid grid-cols-3 divide-x divide-border/60 rounded-[14px] border border-border/70 bg-card py-4 text-center">
                  <div>
                    <strong className="block text-xl tabular-nums">
                      {management.data.members.length}
                    </strong>
                    <span className="text-[11px] text-muted-foreground">
                      成员
                    </span>
                  </div>
                  <div>
                    <strong className="block text-xl tabular-nums">
                      {management.data.content.length}
                    </strong>
                    <span className="text-[11px] text-muted-foreground">
                      内容
                    </span>
                  </div>
                  <div>
                    <strong className="block text-xl tabular-nums">
                      {management.data.pendingCases.length}
                    </strong>
                    <span className="text-[11px] text-muted-foreground">
                      待处理
                    </span>
                  </div>
                </section>
                <section>
                  <h3 className="text-sm font-semibold">可以做什么</h3>
                  <div className="mt-2 divide-y divide-border/60 border-y border-border/60">
                    {management.data.roleSummary.permissions.map(
                      (permission) => (
                        <p
                          key={permission}
                          className="flex min-h-11 items-center gap-2 text-sm"
                        >
                          <ShieldCheck className="size-4 text-primary" />
                          {permission}
                        </p>
                      ),
                    )}
                  </div>
                  <div className="mt-3 space-y-1 text-xs leading-5 text-muted-foreground">
                    {management.data.roleSummary.restrictions.map(
                      (restriction) => (
                        <p key={restriction}>· {restriction}</p>
                      ),
                    )}
                  </div>
                </section>
                <section className="grid grid-cols-2 gap-2">
                  <Button asChild>
                    <Link href={publishHref}>
                      <Plus className="size-4" />
                      发布内容
                    </Link>
                  </Button>
                  <Button asChild variant="outline">
                    <Link href={`${publishHref}&announcement=1`}>
                      <Megaphone className="size-4" />
                      发布公告
                    </Link>
                  </Button>
                </section>
                {value.viewer.role === "owner" ? (
                  <section className="rounded-[14px] border border-destructive/25 bg-destructive/[0.035] p-4">
                    <h3 className="text-sm font-semibold text-destructive">删除圈子</h3>
                    <p className="mt-1 text-xs leading-5 text-muted-foreground">
                      删除后圈子会关闭并从列表、搜索和首页分发中消失；历史帖子、评论、媒体和群聊消息会保留。
                    </p>
                    <Button
                      type="button"
                      variant="destructive"
                      className="mt-3 min-h-11"
                      onClick={() => {
                        setArchiveConfirmation("");
                        setArchiveOpen(true);
                      }}
                    >
                      <Trash2 className="size-4" />
                      删除这个圈子
                    </Button>
                  </section>
                ) : null}
                <p className="rounded-[11px] bg-secondary/55 p-3 text-xs leading-5 text-muted-foreground">
                  普通圈子成员直接加入，因此这里没有“入圈申请”审批队列。
                </p>
              </div>
            ) : null}

            {manageSection === "profile" ? (
              <section>
                <h3 className="text-sm font-semibold">圈子资料</h3>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">
                  简介说明圈子方向；具体规则和长期公告使用圈内公告发布，仍须遵守平台社区规范。
                </p>
                <div className="mt-4 grid gap-3">
                  <div className="flex items-center gap-4">
                    <div className="relative size-20 shrink-0">
                      <CircleAvatar
                        name={profileName || value.name}
                        avatarMediaId={avatar?.id}
                        avatarUrl={avatar?.publicUrl}
                        className="size-20 rounded-[18px] text-xl"
                      />
                      {avatarUploading ? (
                        <div className="absolute inset-0 flex items-center justify-center rounded-[18px] bg-foreground/30 backdrop-blur-[2px]">
                          <LoaderCircle className="size-5 animate-spin text-background" />
                        </div>
                      ) : null}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold">圈子头像</p>
                      <p className="mt-1 text-[11px] leading-4 text-muted-foreground">
                        建议正方形，≤ 5MB；用于圈子列表和详情页展示。
                      </p>
                      <label className="mt-2 inline-flex">
                        <span className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[11px] border border-border/60 bg-card px-3 text-xs font-semibold tap-feedback transition hover:bg-secondary">
                          <Camera className="size-3.5" />
                          {avatar?.publicUrl ? "更换头像" : "上传头像"}
                        </span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/gif"
                          className="hidden"
                          disabled={avatarUploading}
                          onChange={(event) => {
                            const file = event.target.files?.[0];
                            if (file) void uploadCircleAvatar(file);
                            event.target.value = "";
                          }}
                        />
                      </label>
                    </div>
                  </div>
                  <label className="grid gap-1.5 text-xs font-semibold">
                    圈子名称
                    <Input
                      value={profileName}
                      onChange={(event) =>
                        setProfileName(event.target.value)
                      }
                    />
                  </label>
                  <label className="grid gap-1.5 text-xs font-semibold">
                    圈子介绍
                    <Textarea
                      value={profileDescription}
                      className="min-h-32 leading-6"
                      onChange={(event) =>
                        setProfileDescription(event.target.value)
                      }
                    />
                  </label>
                  <Button
                    type="button"
                    disabled={
                      profileName.trim().length < 2 ||
                      updateProfile.isPending
                    }
                    onClick={() => updateProfile.mutate()}
                  >
                    {updateProfile.isPending ? "保存中" : "保存资料"}
                  </Button>
                  <Button asChild variant="outline">
                    <Link href={`${publishHref}&announcement=1`}>
                      <Megaphone className="size-4" />
                      发布规则或公告
                    </Link>
                  </Button>
                </div>
              </section>
            ) : null}

            {manageSection === "members" ? (
              <section>
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold">成员与角色</h3>
                    <p className="mt-1 text-xs text-muted-foreground">
                      管理员只能管理普通成员，角色边界由服务端再次校验。
                    </p>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {management.data.members.length} 人
                  </span>
                </div>
                <div className="mt-3 divide-y divide-border/60 border-y border-border/60">
                  {management.data.members.map((member) => (
                    <div
                      key={member.userId}
                      className="flex min-h-16 items-center gap-3 py-2"
                    >
                      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-secondary text-xs font-bold">
                        {member.initials}
                      </span>
                      <span className="min-w-0 flex-1">
                        <strong className="block truncate text-sm">
                          {member.nickname}
                        </strong>
                        <span className="text-xs text-muted-foreground">
                          {member.role === "owner"
                            ? "圈主 · 负责方向与管理团队"
                            : member.role === "admin"
                              ? "管理员 · 维护成员与内容"
                              : "普通成员"}
                        </span>
                      </span>
                      {value.viewer.role === "owner" &&
                      member.role !== "owner" ? (
                        <div className="flex shrink-0 items-center">
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            aria-label={
                              member.role === "admin"
                                ? `取消 ${member.nickname} 的管理员`
                                : `任命 ${member.nickname} 为管理员`
                            }
                            onClick={() =>
                              updateMember.mutate({
                                action: "set_admin",
                                userId: member.userId,
                                enabled: member.role !== "admin",
                              })
                            }
                          >
                            <ShieldCheck className="size-4" />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            aria-label={`邀请 ${member.nickname} 接任圈主`}
                            onClick={() =>
                              setPendingTransfer({
                                userId: member.userId,
                                nickname: member.nickname,
                              })
                            }
                          >
                            <ArrowRightLeft className="size-4" />
                          </Button>
                        </div>
                      ) : null}
                      {member.role === "member" ? (
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          aria-label={`移除成员 ${member.nickname}`}
                          className="shrink-0 text-destructive"
                          onClick={() =>
                            setPendingMember({
                              userId: member.userId,
                              nickname: member.nickname,
                            })
                          }
                        >
                          <UserMinus className="size-4" />
                        </Button>
                      ) : null}
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            {manageSection === "content" ? (
              <section>
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold">圈内内容</h3>
                    <p className="mt-1 text-xs text-muted-foreground">
                      隐藏和恢复都会保留原因与圈子作用域审计。
                    </p>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {management.data.content.length} 条
                  </span>
                </div>
                <div className="mt-3 divide-y divide-border/60 border-y border-border/60">
                  {management.data.content.map((item) => (
                    <div
                      key={item.id}
                      className="flex min-h-16 items-center gap-3 py-2"
                    >
                      <span className="min-w-0 flex-1">
                        <strong className="block truncate text-sm">
                          {item.title}
                        </strong>
                        <span className="text-xs text-muted-foreground">
                          {item.authorName} ·{" "}
                          {circleAuditStatusLabel[item.auditStatus]}
                        </span>
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setPendingContent({
                            id: item.id,
                            title: item.title,
                            action:
                              item.auditStatus === "hidden"
                                ? "restore"
                                : "hide",
                          })
                        }
                      >
                        {item.auditStatus === "hidden" ? (
                          <Eye className="size-4" />
                        ) : (
                          <EyeOff className="size-4" />
                        )}
                        {item.auditStatus === "hidden" ? "恢复" : "隐藏"}
                      </Button>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            {manageSection === "reports" ? (
              <section>
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold">圈内举报</h3>
                    <p className="mt-1 text-xs text-muted-foreground">
                      只处理当前圈子及圈内内容，跨圈处罚由平台后台负责。
                    </p>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {management.data.pendingCases.length} 项
                  </span>
                </div>
                {management.data.pendingCases.length ? (
                  <div className="mt-3 divide-y divide-border/60 border-y border-border/60">
                    {management.data.pendingCases.map((item) => (
                      <div key={item.id} className="py-3">
                        <p className="text-sm font-semibold">
                          {item.targetTitle}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {item.targetType === "post"
                            ? "圈内内容"
                            : "圈子"}{" "}
                          · 待处理
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="mt-5 rounded-[12px] bg-secondary/45 px-4 py-8 text-center">
                    <Flag className="mx-auto size-5 text-muted-foreground" />
                    <p className="mt-2 text-sm font-semibold">
                      当前没有待处理举报
                    </p>
                  </div>
                )}
              </section>
            ) : null}
          </div>
        ) : (
          <p className="py-12 text-center text-sm text-muted-foreground">
            管理数据加载失败，请关闭后重试。
          </p>
        )}
      </MockSheet>
      <MockDialog
        open={archiveOpen}
        title="删除圈子"
        description={`这不会物理删除历史数据。请输入圈子名称“${value.name}”确认关闭圈子。`}
        variant="confirm"
        onClose={() => !archiveCircle.isPending && setArchiveOpen(false)}
        actions={
          <>
            <Button type="button" variant="outline" disabled={archiveCircle.isPending} onClick={() => setArchiveOpen(false)}>
              取消
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={archiveCircle.isPending || archiveConfirmation.trim() !== value.name}
              onClick={() => archiveCircle.mutate()}
            >
              {archiveCircle.isPending ? "正在删除…" : "确认删除圈子"}
            </Button>
          </>
        }
      >
        <Input
          value={archiveConfirmation}
          aria-label="输入圈子名称确认删除"
          placeholder={value.name}
          onChange={(event) => setArchiveConfirmation(event.target.value)}
        />
      </MockDialog>
      <MockDialog
        open={leaveOpen}
        title="退出圈子"
        description={`确认退出「${value.name}」？对应圈子群聊也会同步退出。`}
        variant="confirm"
        onClose={() => setLeaveOpen(false)}
        actions={
          <>
            <Button type="button" variant="ghost" size="sm" onClick={() => setLeaveOpen(false)}>
              取消
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => {
                setLeaveOpen(false);
                membership.mutate(true);
              }}
            >
              确认退出
            </Button>
          </>
        }
      />
      <MockDialog
        open={Boolean(pendingMember)}
        title="移出圈子成员"
        description={`确认将“${pendingMember?.nickname ?? ""}”移出圈子？对应圈子群聊也会同步退出。`}
        variant="confirm"
        onClose={() => setPendingMember(null)}
        actions={
          <>
            <Button type="button" variant="outline" onClick={() => setPendingMember(null)}>
              取消
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={!pendingMember || updateMember.isPending}
              onClick={() =>
                pendingMember &&
                updateMember.mutate({
                  action: "remove",
                  userId: pendingMember.userId,
                })
              }
            >
              确认移除
            </Button>
          </>
        }
      />
      <MockDialog
        open={Boolean(pendingTransfer)}
        title="邀请接任圈主"
        description={`确认邀请“${pendingTransfer?.nickname ?? ""}”接任圈主？对方接受前，你仍是圈主；服务端会再次检查其成员身份和可用圈子名额。`}
        variant="confirm"
        onClose={() => setPendingTransfer(null)}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => setPendingTransfer(null)}
            >
              取消
            </Button>
            <Button
              type="button"
              disabled={!pendingTransfer || transferOwnership.isPending}
              onClick={() => transferOwnership.mutate()}
            >
              {transferOwnership.isPending ? "发送中" : "发送邀请"}
            </Button>
          </>
        }
      />
      <MockDialog
        open={Boolean(pendingContent)}
        title={pendingContent?.action === "hide" ? "隐藏圈内内容" : "恢复圈内内容"}
        description={
          pendingContent?.action === "hide"
            ? "内容会从圈子公开列表移除，但不会删除，之后可以恢复。"
            : "确认内容符合圈子规则后恢复公开展示。"
        }
        variant="confirm"
        onClose={() => {
          setPendingContent(null);
          setContentReason("");
        }}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setPendingContent(null);
                setContentReason("");
              }}
            >
              取消
            </Button>
            <Button
              type="button"
              disabled={contentReason.trim().length < 4 || moderateContent.isPending}
              onClick={() => moderateContent.mutate()}
            >
              确认
            </Button>
          </>
        }
      >
        <Textarea
          value={contentReason}
          className="min-h-20"
          placeholder="填写操作原因，至少 4 个字"
          onChange={(event) => setContentReason(event.target.value)}
        />
      </MockDialog>
    </div>
  );
}
