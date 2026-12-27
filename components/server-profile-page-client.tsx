"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Ban,
  Eye,
  Flag,
  LoaderCircle,
  Mail,
  MoreHorizontal,
  Pencil,
  Trash2,
} from "lucide-react";
import { useSearchParams } from "next/navigation";

import type { ContentViewModel, ServerFeedItem } from "@/lib/community/types";
import { MockDialog } from "@/components/mock-dialog";
import { MockSheet } from "@/components/mock-sheet";
import {
  ReportFlow,
  type ReportFlowReceipt,
  type ReportFlowTarget,
} from "@/components/report-flow";
import {
  ProfilePageView,
  type ProfilePrimaryTab,
} from "@/components/profile-page-view";
import { ProfileContentFeed } from "@/components/profile-content-feed";
import { Button } from "@/components/ui/button";
import { RelationshipButton } from "@/components/relationship-button";
import { RelationshipListSheet } from "@/components/relationship-list-sheet";
import { apiRequest } from "@/lib/api-client";
import { fromServerFeedItem } from "@/lib/community/server-feed-normalizer";
import type { GrowthStage, IdentityMarkViewModel } from "@/lib/identity-recognition";
import type { ManagementContextViewModel } from "@/lib/management";
import type {
  CampusAddress,
  PrivateProfileDetails,
  ProfileDisplayField,
  ProfileSummaryItem,
} from "@/lib/profile";
import type { RelationshipState } from "@/lib/relationships";
import { calculateAge } from "@/lib/utils";
import type { MembershipTier } from "@/lib/membership";
import type { AccountDesignationType } from "@/lib/community-ops";
import type { SocialGraphListType } from "@/lib/social-graph";
import { useMeaningfulUi } from "@/hooks/use-meaningful-ui";

type Profile = {
  userId: string;
  nickname: string;
  initials: string;
  bio: string;
  college: string;
  year: string;
  major: string | null;
  studyStage?: "undergraduate" | "graduate" | "other" | "unspecified";
  gender: string;
  age?: number | null;
  birthDate?: string | null;
  hometown: string | null;
  currentRegion?: string | null;
  campusLocation?: string | null;
  mbti: string | null;
  interests: string[];
  languages?: string[];
  canHelp: string[];
  currentStatus: string | null;
  socialGoal?: string | null;
  campusAddress?: CampusAddress | null;
  socialAccounts?: {
    douyin: string | null;
    wechat: string | null;
    qq: string | null;
  };
  handle?: string;
  campusVerified?: boolean;
  campusAccessStatus?: "unverified" | "pending" | "needs_changes" | "approved" | "rejected" | "revoked";
  identityMark?: IdentityMarkViewModel | null;
  membershipTier?: MembershipTier | null;
  growthStage?: GrowthStage;
  verifiedClaims?: { college: boolean; year: boolean };
  avatar: { publicUrl: string | null } | null;
  cover: { publicUrl: string | null } | null;
  showcase: Array<{
    slot: number;
    badge: {
      id: string;
      name: string;
      kind: string;
      category: string;
      motif: string;
    };
    record: { level: number };
  }>;
  designations?: AccountDesignationType[];
  staffBadges?: Array<{
    id: string;
    name: string;
    kind: string;
    category: string;
    motif: string;
    level: number;
  }>;
  stats: {
    posts: number;
    comments?: number;
    likesReceived?: number;
    circles?: number;
    saves?: number;
    tasks?: number;
    followers?: number;
    following?: number;
  };
  viewer?: {
    owner: boolean;
    following: boolean;
    followsYou: boolean;
    relationship: RelationshipState;
    blocked: boolean;
  };
  contentVisibility?: {
    posts: "visible" | "hidden";
  };
  relationshipLists?: {
    following: boolean;
    followers: boolean;
  };
};
type ProfileContentFilter =
  | "all"
  | "daily"
  | "circle"
  | "market"
  | "services"
  | "lost"
  | "treehole";

const contentFilters: Array<{ key: ProfileContentFilter; label: string }> = [
  { key: "all", label: "全部" },
  { key: "daily", label: "动态" },
  { key: "circle", label: "圈子" },
  { key: "market", label: "闲置" },
  { key: "services", label: "服务任务" },
  { key: "lost", label: "失物" },
  { key: "treehole", label: "树洞" },
];

function matches(item: ServerFeedItem, filter: ProfileContentFilter) {
  if (filter === "all") return true;
  if (filter === "daily") return item.type === "daily";
  if (filter === "circle") return item.type === "circle";
  if (filter === "market") return item.type === "market";
  if (filter === "lost") return item.type === "lost";
  if (filter === "treehole") return item.type === "treehole";
  return ["skills", "errand", "buddy"].includes(item.type);
}

export function ServerProfilePageClient({
  owner,
  profileUserId,
  initialProfile,
  initialPosts,
}: {
  owner: boolean;
  profileUserId?: string;
  initialProfile?: Profile;
  initialPosts?: ServerFeedItem[];
}) {
  const search = useSearchParams();
  const queryClient = useQueryClient();
  const userId = owner ? "me" : (profileUserId ?? search.get("userId") ?? "");
  const [tab, setTab] = useState<ProfilePrimaryTab>("posts");
  const [contentFilter, setContentFilter] =
    useState<ProfileContentFilter>("all");
  const [manageTarget, setManageTarget] = useState<ContentViewModel | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ContentViewModel | null>(null);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [blockConfirmOpen, setBlockConfirmOpen] = useState(false);
  const [relationshipList, setRelationshipList] =
    useState<SocialGraphListType | null>(null);
  const [reportTarget, setReportTarget] = useState<ReportFlowTarget | null>(null);
  const profile = useQuery({
    queryKey: [owner ? "me" : "profile", userId],
    queryFn: () =>
      apiRequest<Profile>(
        owner ? "/api/me/profile" : `/api/profiles/${userId}`,
    ),
    enabled: owner || Boolean(userId),
    initialData: owner ? undefined : initialProfile,
    staleTime: !owner && initialProfile ? 30_000 : 0,
  });
  const management = useQuery({
    queryKey: ["me", "management"],
    queryFn: () =>
      apiRequest<ManagementContextViewModel>("/api/me/management"),
    enabled: owner,
  });
  const privateProfile = useQuery({
    queryKey: ["me", "profile", "private"],
    queryFn: () =>
      apiRequest<PrivateProfileDetails>("/api/me/profile/private"),
    enabled: owner,
  });
  const block = useMutation({
    mutationFn: () =>
      apiRequest<{ blocked: boolean }>(`/api/profiles/${userId}/block`, {
        method: "POST",
      }),
    onSuccess: () => {
      setBlockConfirmOpen(false);
      setProfileMenuOpen(false);
      void profile.refetch();
      void queryClient.invalidateQueries({ queryKey: ["feed"] });
    },
  });
  const removePost = useMutation({
    mutationFn: (id: string) => apiRequest(`/api/posts/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      setDeleteTarget(null);
      void queryClient.invalidateQueries({ queryKey: ["profile", userId, "posts"] });
      void queryClient.invalidateQueries({ queryKey: ["me", "posts"] });
      void queryClient.invalidateQueries({ queryKey: ["feed"] });
    },
  });
  const posts = useQuery({
    queryKey: ["profile", userId, "posts"],
    queryFn: () =>
      apiRequest<ServerFeedItem[]>(
        owner ? "/api/me/posts" : `/api/profiles/${userId}/posts`,
    ),
    enabled: owner || Boolean(userId),
    initialData: owner ? undefined : initialPosts,
    staleTime: !owner && initialPosts ? 30_000 : 0,
  });
  useMeaningfulUi(
    !profile.isLoading && !posts.isLoading,
    owner ? "/me" : "/profile/:id",
  );
  const saved = useQuery({
    queryKey: ["me", "saved"],
    queryFn: () => apiRequest<ServerFeedItem[]>("/api/me/saved"),
    enabled: owner && tab === "collections",
  });
  const liked = useQuery({
    queryKey: ["me", "liked"],
    queryFn: () => apiRequest<ServerFeedItem[]>("/api/me/liked"),
    enabled: owner && tab === "liked",
  });
  const visible = useMemo(
    () =>
      tab === "collections"
        ? (saved.data ?? [])
        : tab === "liked"
          ? (liked.data ?? [])
          : (posts.data ?? []).filter((item) =>
              matches(item, contentFilter),
            ),
    [contentFilter, liked.data, posts.data, saved.data, tab],
  );
  const visibleContent = useMemo(() => visible.map(fromServerFeedItem), [visible]);
  if (profile.isLoading)
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <LoaderCircle className="size-6 animate-spin text-primary" />
      </div>
    );
  if (!profile.data)
    return <div className="p-6 text-center">无法读取该主页。</div>;
  const value = profile.data;
  const visibleCampusAddress = owner
    ? privateProfile.data?.campusAddress
    : value.campusAddress;
  const visibleSocialAccounts: {
    douyin?: string | null;
    wechat?: string | null;
    qq?: string | null;
  } = owner
    ? (privateProfile.data?.socialAccounts ?? {})
    : (value.socialAccounts ?? {});
  const campusAddressText = visibleCampusAddress
    ? [
        visibleCampusAddress.campus,
        visibleCampusAddress.dormitoryOrBuilding,
        visibleCampusAddress.room,
        visibleCampusAddress.detail,
      ]
        .filter(Boolean)
        .join(" · ")
    : "";
  const age = value.age ?? calculateAge(value.birthDate ?? undefined);
  const genderLabel =
    value.gender === "male"
      ? "男"
      : value.gender === "female"
        ? "女"
        : value.gender === "other"
          ? "其他"
          : "";
  const studyStageLabel =
    value.studyStage === "undergraduate"
      ? "本科"
      : value.studyStage === "graduate"
        ? "研究生"
        : value.studyStage === "other"
          ? "其他学段"
          : "";
  const summary: ProfileSummaryItem[] = [
    [value.college, value.major, value.year].filter(Boolean).length
      ? {
          key: "campus",
          value: [value.college, value.major, value.year]
            .filter(Boolean)
            .join(" · "),
        }
      : null,
    value.currentRegion
      ? { key: "currentRegion", value: `现居 ${value.currentRegion}` }
      : null,
    value.hometown
      ? { key: "hometown", value: `家乡 ${value.hometown}` }
      : null,
  ].filter((item): item is ProfileSummaryItem => Boolean(item));
  const details = ([
    value.college
      ? { key: "college", section: "campus", label: "学院", value: value.college }
      : null,
    value.major
      ? { key: "major", section: "campus", label: "专业", value: value.major }
      : null,
    value.year
      ? { key: "year", section: "campus", label: "年级", value: value.year }
      : null,
    studyStageLabel
      ? { key: "studyStage", section: "campus", label: "学段", value: studyStageLabel }
      : null,
    value.campusLocation
      ? {
          key: "campusLocation",
          section: "campus",
          label: "常用校区",
          value: value.campusLocation,
        }
      : null,
    genderLabel
      ? { key: "gender", section: "personal", label: "性别", value: genderLabel }
      : null,
    age ? { key: "age", section: "personal", label: "年龄", value: `${age} 岁` } : null,
    value.mbti ? { key: "mbti", section: "personal", label: "MBTI", value: value.mbti } : null,
    value.interests.length
      ? { key: "interests", section: "personal", label: "兴趣", value: value.interests.join("、") }
      : null,
    value.languages?.length
      ? { key: "languages", section: "personal", label: "常用语言", value: value.languages.join("、") }
      : null,
    value.currentStatus
      ? { key: "currentStatus", section: "personal", label: "当前状态", value: value.currentStatus }
      : null,
    value.socialGoal
      ? { key: "socialGoal", section: "personal", label: "交友目的", value: value.socialGoal }
      : null,
    value.canHelp.length
      ? { key: "canHelp", section: "personal", label: "可以帮忙", value: value.canHelp.join("、") }
      : null,
    campusAddressText
      ? { key: "campusAddress", section: "contact", label: "校园地址", value: campusAddressText }
      : null,
    visibleSocialAccounts.douyin
      ? {
          key: "douyin",
          section: "contact",
          label: "抖音号",
          value: visibleSocialAccounts.douyin,
          copyable: true,
          hint: "复制后前往抖音搜索",
        }
      : null,
    visibleSocialAccounts.wechat
      ? {
          key: "wechat",
          section: "contact",
          label: "微信号",
          value: visibleSocialAccounts.wechat,
          copyable: true,
          hint: "复制后前往微信搜索",
        }
      : null,
    visibleSocialAccounts.qq
      ? {
          key: "qq",
          section: "contact",
          label: "QQ 号",
          value: visibleSocialAccounts.qq,
          copyable: true,
          hint: "复制后前往 QQ 搜索",
        }
      : null,
  ] as Array<ProfileDisplayField | null>).filter(
    (item): item is ProfileDisplayField => Boolean(item),
  );
  return (
    <div className="min-h-dvh">
      <ProfilePageView
        model={{
          owner,
          userId: value.userId,
          nickname: value.nickname,
          initials: value.initials,
          handle: value.handle,
          bio: value.bio,
          avatarUrl: value.avatar?.publicUrl,
          coverUrl: value.cover?.publicUrl,
          campusAccessStatus: value.campusAccessStatus,
          identityMark: value.identityMark,
          membershipTier: value.membershipTier,
          growthStage: value.growthStage,
          summary,
          details,
          showcase: value.showcase.map((item) => ({
            id: item.badge.id,
            name: item.badge.name,
            kind: item.badge.kind,
            level: item.record.level,
            href: owner
              ? `/me/badges/${item.badge.id}`
              : `/profile/${value.userId}/badges/${item.badge.id}`,
          })),
          designations: value.designations ?? [],
          staffBadges: (value.staffBadges ?? []).map((item) => ({
            id: item.id,
            name: item.name,
            kind: item.kind,
            level: item.level,
            href: owner
              ? `/me/badges/${item.id}`
              : `/profile/${value.userId}/badges/${item.id}`,
          })),
          badgeBookHref: owner
            ? "/me/badges"
            : `/profile/${value.userId}/badges`,
          relationship: value.viewer?.relationship,
          stats: [
            {
              key: "posts",
              label: "发布",
              value:
                !owner && value.contentVisibility?.posts === "hidden"
                  ? "—"
                  : value.stats.posts,
            },
            {
              key: "following",
              label: "关注",
              value: value.stats.following ?? "—",
              listAccessible:
                owner || value.relationshipLists?.following === true,
            },
            {
              key: "followers",
              label: "粉丝",
              value: value.stats.followers ?? "—",
              listAccessible:
                owner || value.relationshipLists?.followers === true,
            },
            ...(!owner && value.stats.likesReceived !== undefined
              ? [
                  {
                    key: "likesReceived",
                    label: "获赞",
                    value: value.stats.likesReceived,
                  },
                ]
              : []),
          ],
          ownerMetrics: owner
            ? [
                {
                  key: "posts",
                  label: "发布",
                  value: value.stats.posts,
                },
                {
                  key: "likes",
                  label: "获赞",
                  value: value.stats.likesReceived ?? 0,
                },
                {
                  key: "comments",
                  label: "评论",
                  value: value.stats.comments ?? 0,
                },
                {
                  key: "saves",
                  label: "收藏",
                  value: value.stats.saves ?? 0,
                },
                {
                  key: "tasks",
                  label: "任务",
                  value: value.stats.tasks ?? 0,
                },
              ]
            : undefined,
          taskCount: value.stats.tasks,
          management: management.data?.hasManagementAccess
            ? {
              label: "管理我的账号与圈子",
                description: `${management.data.primaryRoleLabel} · ${management.data.scopes.length} 个可管理范围`,
              }
            : null,
          contentVisibility: value.contentVisibility,
        }}
        activeTab={tab}
        onTabChange={setTab}
        filters={contentFilters}
        activeFilter={contentFilter}
        onFilterChange={(key) =>
          setContentFilter(key as ProfileContentFilter)
        }
        onStatClick={(key) => {
          if (
            owner ||
            (key === "following" && value.relationshipLists?.following) ||
            (key === "followers" && value.relationshipLists?.followers)
          ) {
            setRelationshipList(key as SocialGraphListType);
          }
        }}
        profileActions={
          <div className="flex min-w-0 items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="更多主页操作"
              className="size-10 shrink-0 rounded-full bg-background/90"
              onClick={() => setProfileMenuOpen(true)}
            >
              <MoreHorizontal className="size-4" />
            </Button>
            {value.viewer?.blocked ? (
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="无法私信"
                className="size-10 shrink-0 rounded-full"
                disabled
                title="你已屏蔽该用户，解除屏蔽后可继续聊天"
              >
                <Mail className="size-4" />
              </Button>
            ) : (
              <Button
                asChild
                variant="outline"
                size="icon"
                className="size-10 shrink-0 rounded-full bg-background/90"
              >
                <Link
                  href={`/messages?mode=chat&type=dm&user=${value.userId}`}
                  prefetch={false}
                  aria-label={`私信 ${value.nickname}`}
                >
                  <Mail className="size-4" />
                </Link>
              </Button>
            )}
            <RelationshipButton
              userId={value.userId}
              initialFollowing={value.viewer?.following ?? false}
              followsYou={value.viewer?.followsYou ?? false}
              blocked={value.viewer?.blocked}
              onCanonicalChange={() => {
                void profile.refetch();
                void queryClient.invalidateQueries({ queryKey: ["feed"] });
                void queryClient.invalidateQueries({ queryKey: ["profile", value.userId, "relationships"] });
              }}
            />
          </div>
        }
      >
        {posts.isLoading ||
        (tab === "collections" && saved.isLoading) ||
        (tab === "liked" && liked.isLoading) ? (
          <LoaderCircle className="mx-auto mt-8 size-6 animate-spin text-primary" />
        ) : visibleContent.length ? (
          <ProfileContentFeed
            items={visibleContent}
            onMore={owner && tab === "posts" ? setManageTarget : undefined}
          />
        ) : (
          <div className="theme-card rounded-[20px] p-6 text-center text-sm text-muted-foreground">
            {!owner && value.contentVisibility?.posts === "hidden"
              ? "对方没有公开发布内容。"
              : tab === "collections"
                ? "你还没有收藏内容。收藏列表仅自己可见。"
                : tab === "liked"
                  ? "你还没有赞过内容。赞过列表仅自己可见。"
                  : owner
                    ? "你还没有发布内容。"
                    : "TA 暂时还没有发布内容。"}
          </div>
        )}
      </ProfilePageView>
      <RelationshipListSheet
        ownerUserId={value.userId}
        type={relationshipList ?? "followers"}
        open={Boolean(relationshipList)}
        onClose={() => setRelationshipList(null)}
      />
      <MockSheet
        open={Boolean(manageTarget)}
        title="内容操作"
        description="复杂编辑会进入完整内容编辑页。"
        surface="solid"
        onClose={() => setManageTarget(null)}
      >
        {manageTarget ? (
          <div className="grid gap-2">
            <Button asChild variant="outline" className="min-h-12 justify-start rounded-[14px]">
              <Link href={manageTarget.detailHref}><Eye className="size-4" />查看公开页</Link>
            </Button>
            <Button asChild variant="outline" className="min-h-12 justify-start rounded-[14px]">
              <Link href={`/creator-center/content/${encodeURIComponent(manageTarget.contentId)}/edit?from=${encodeURIComponent("/me?tab=posts")}`}><Pencil className="size-4" />编辑内容</Link>
            </Button>
            <Button type="button" variant="ghost" className="min-h-12 justify-start rounded-[14px] bg-destructive/8 text-destructive hover:bg-destructive/12 hover:text-destructive" onClick={() => { setDeleteTarget(manageTarget); setManageTarget(null); }}>
              <Trash2 className="size-4" />删除内容
            </Button>
          </div>
        ) : null}
      </MockSheet>
      <MockDialog
        open={Boolean(deleteTarget)}
        title="删除这条内容"
        description="删除后会从首页、圈子、个人主页和搜索结果中移除，暂时无法恢复。"
        variant="confirm"
        onClose={() => setDeleteTarget(null)}
        actions={
          <>
            <Button type="button" variant="ghost" size="sm" onClick={() => setDeleteTarget(null)}>取消</Button>
            <Button type="button" variant="destructive" size="sm" disabled={removePost.isPending} onClick={() => deleteTarget && removePost.mutate(deleteTarget.contentId)}>
              {removePost.isPending ? <LoaderCircle className="size-4 animate-spin" /> : null}
              确认删除
            </Button>
          </>
        }
      />
      <MockSheet
        open={profileMenuOpen}
        title="主页操作"
        description={`针对 ${value.nickname} 的安全与关系操作`}
        surface="solid"
        onClose={() => setProfileMenuOpen(false)}
      >
        <div className="grid gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-12 justify-start rounded-[14px]"
            onClick={() => {
              setReportTarget({
                type: "user",
                id: value.userId,
                title: value.nickname,
                summary: value.bio,
              });
              setProfileMenuOpen(false);
            }}
          >
            <Flag className="size-4" />
            举报用户
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="min-h-12 justify-start rounded-[14px] text-destructive"
            onClick={() => {
              if (value.viewer?.blocked) {
                block.mutate();
                return;
              }
              setBlockConfirmOpen(true);
              setProfileMenuOpen(false);
            }}
          >
            <Ban className="size-4" />
            {value.viewer?.blocked ? "解除屏蔽" : "屏蔽用户"}
          </Button>
        </div>
      </MockSheet>
      <MockDialog
        open={blockConfirmOpen}
        title="屏蔽该用户"
        description="屏蔽后将不再看到对方的内容和私信，可在设置中解除。"
        variant="confirm"
        onClose={() => setBlockConfirmOpen(false)}
        actions={
          <>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setBlockConfirmOpen(false)}
            >
              取消
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={block.isPending}
              onClick={() => block.mutate()}
            >
              确认屏蔽
            </Button>
          </>
        }
      />
      <ReportFlow
        open={Boolean(reportTarget)}
        target={reportTarget}
        onClose={() => setReportTarget(null)}
        onSubmit={(input) =>
          apiRequest<ReportFlowReceipt>("/api/reports", {
            method: "POST",
            body: JSON.stringify({
              targetType: "user",
              targetId: value.userId,
              ...input,
            }),
          })
        }
      />
    </div>
  );
}
