"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Eye,
  Pencil,
  Trash2,
} from "lucide-react";

import { useAutoDismissNotice } from "@/hooks/use-auto-dismiss-notice";

import { MockDialog } from "@/components/mock-dialog";
import { MockSheet } from "@/components/mock-sheet";
import {
  ProfilePageView,
  type ProfilePrimaryTab,
} from "@/components/profile-page-view";
import { ProfileContentFeed } from "@/components/profile-content-feed";
import { getProfileHref } from "@/components/profile-avatar-link";
import { Button } from "@/components/ui/button";
import { useMockStore } from "@/hooks/use-mock-store";
import {
  getAllCircles,
  getLikedFeedItems,
  getMyFeedItems,
  getSavedFeedItems,
  getTaskCenterItems,
  isCircleOwner,
  isOfficialCircle,
} from "@/lib/mock-store";
import {
  profiles,
  getAllUsers,
  getCurrentUserId,
  type BuddyPost,
  type Circle,
  type FeedPost,
  type MarketItem,
  type Profile,
} from "@/lib/mock-data";
import { calculateAge, formatBirthDate } from "@/lib/utils";
import { BADGE_DEFINITION_MAP, getBadgeProgress } from "@/lib/badges";
import { fromMockFeedItem } from "@/lib/community/normalizers";
import { identityMarkFromVerificationRecords } from "@/lib/identity-recognition";
import {
  normalizeProfileFieldVisibility,
  type ProfileDisplayField,
  type ProfileFieldKey,
  type ProfileSummaryItem,
} from "@/lib/profile";

type MeTab = ProfilePrimaryTab;
type MeContentFilter =
  | "all"
  | "daily"
  | "circle"
  | "market"
  | "services"
  | "lost"
  | "treehole";
type SheetType = "following" | "followers" | null;

type MeClientProps = {
  initialProfile: Profile;
  joinedCircles: Circle[];
  authorPosts: FeedPost[];
  buddyItems: BuddyPost[];
  marketItems: MarketItem[];
};

const contentFilters: Array<{ key: MeContentFilter; label: string }> = [
  { key: "all", label: "全部" },
  { key: "daily", label: "动态" },
  { key: "circle", label: "圈子" },
  { key: "market", label: "闲置" },
  { key: "services", label: "服务任务" },
  { key: "lost", label: "失物" },
  { key: "treehole", label: "树洞" },
];

function profileById(id: string) {
  return profiles.find((profile) => profile.id === id);
}

export function MeClient({
  buddyItems,
  marketItems,
}: MeClientProps) {
  const searchParams = useSearchParams();
  const {
    state,
    toggleSavePost,
    toggleFollow,
    deletePost,
  } = useMockStore();
  const [activeTab, setActiveTab] = useState<MeTab>("posts");
  const [contentFilter, setContentFilter] =
    useState<MeContentFilter>("all");
  const [sheetType, setSheetType] = useState<SheetType>(null);
  const [notice, setNotice] = useAutoDismissNotice();
  const [dialog, setDialog] = useState<{
    title: string;
    description: string;
    action?: () => void;
  } | null>(null);
  const [ownerMenuTarget, setOwnerMenuTarget] = useState<string | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  const profile = state.profile;
  const currentUser = getAllUsers().find((user) => user.id === getCurrentUserId());
  const age = calculateAge(profile.birthDate) ?? profile.age;
  const birthDateDisplay = formatBirthDate(profile.birthDate);
  const fieldVisibility = normalizeProfileFieldVisibility(
    profile.privacySettings as unknown as Record<string, unknown>,
  );
  const visibilityHint = (field: ProfileFieldKey) =>
    fieldVisibility[field] === "public"
      ? "所有人可见"
      : fieldVisibility[field] === "followers"
        ? "关注者可见"
        : "仅自己可见";
  const campusAddressText = [
    state.privateProfile.campusAddress.campus,
    state.privateProfile.campusAddress.dormitoryOrBuilding,
    state.privateProfile.campusAddress.room,
    state.privateProfile.campusAddress.detail,
  ]
    .filter(Boolean)
    .join(" · ");
  const profileSummary: ProfileSummaryItem[] = [
    [profile.college, profile.major, profile.year].filter(Boolean).length
      ? {
          key: "campus",
          value: [profile.college, profile.major, profile.year]
            .filter(Boolean)
            .join(" · "),
        }
      : null,
    profile.currentRegion
      ? { key: "currentRegion", value: `现居 ${profile.currentRegion}` }
      : null,
    profile.hometown
      ? { key: "hometown", value: `家乡 ${profile.hometown}` }
      : null,
  ].filter((item): item is ProfileSummaryItem => Boolean(item));
  const profileDetails = ([
    profile.college
      ? {
          key: "college",
          section: "campus",
          label: "学院",
          value: profile.college,
          hint: visibilityHint("college"),
        }
      : null,
    profile.major
      ? {
          key: "major",
          section: "campus",
          label: "专业",
          value: profile.major,
          hint: visibilityHint("major"),
        }
      : null,
    profile.year
      ? {
          key: "year",
          section: "campus",
          label: "年级",
          value: profile.year,
          hint: visibilityHint("year"),
        }
      : null,
    profile.campusLocation
      ? {
          key: "campusLocation",
          section: "campus",
          label: "常用校区",
          value: profile.campusLocation,
          hint: visibilityHint("campusLocation"),
        }
      : null,
    profile.gender
      ? {
          key: "gender",
          section: "personal",
          label: "性别",
          value: profile.gender,
          hint: visibilityHint("gender"),
        }
      : null,
    age
      ? {
          key: "age",
          section: "personal",
          label: "年龄",
          value: `${age} 岁${birthDateDisplay ? ` · ${birthDateDisplay}` : ""}`,
          hint: `${visibilityHint("age")}；精确生日仅自己可见`,
        }
      : null,
    profile.mbti
      ? {
          key: "mbti",
          section: "personal",
          label: "MBTI",
          value: profile.mbti,
          hint: visibilityHint("mbti"),
        }
      : null,
    (profile.campusInterests ?? profile.hobbies ?? []).length
      ? {
          key: "interests",
          section: "personal",
          label: "兴趣",
          value: (profile.campusInterests ?? profile.hobbies ?? []).join("、"),
          hint: visibilityHint("interests"),
        }
      : null,
    profile.languages?.length
      ? {
          key: "languages",
          section: "personal",
          label: "常用语言",
          value: profile.languages.join("、"),
          hint: visibilityHint("languages"),
        }
      : null,
    profile.currentStatus
      ? {
          key: "currentStatus",
          section: "personal",
          label: "当前状态",
          value: profile.currentStatus,
          hint: visibilityHint("currentStatus"),
        }
      : null,
    profile.socialGoal
      ? {
          key: "socialGoal",
          section: "personal",
          label: "交友目的",
          value: profile.socialGoal,
          hint: visibilityHint("socialGoal"),
        }
      : null,
    profile.canHelp?.length
      ? {
          key: "canHelp",
          section: "personal",
          label: "可以帮忙",
          value: profile.canHelp.join("、"),
          hint: visibilityHint("canHelp"),
        }
      : null,
    campusAddressText
      ? {
          key: "campusAddress",
          section: "contact",
          label: "校园地址",
          value: campusAddressText,
          hint: visibilityHint("campusAddress"),
        }
      : null,
    state.privateProfile.socialAccounts.douyin
      ? {
          key: "douyin",
          section: "contact",
          label: "抖音号",
          value: state.privateProfile.socialAccounts.douyin,
          copyable: true,
          hint: `${visibilityHint("douyin")}；复制后前往抖音搜索`,
        }
      : null,
    state.privateProfile.socialAccounts.wechat
      ? {
          key: "wechat",
          section: "contact",
          label: "微信号",
          value: state.privateProfile.socialAccounts.wechat,
          copyable: true,
          hint: `${visibilityHint("wechat")}；复制后前往微信搜索`,
        }
      : null,
    state.privateProfile.socialAccounts.qq
      ? {
          key: "qq",
          section: "contact",
          label: "QQ 号",
          value: state.privateProfile.socialAccounts.qq,
          copyable: true,
          hint: `${visibilityHint("qq")}；复制后前往 QQ 搜索`,
        }
      : null,
  ] as Array<ProfileDisplayField | null>).filter(
    (item): item is ProfileDisplayField => Boolean(item),
  );
  const myItems = useMemo(() =>
    getMyFeedItems(state).map((item) => {
      if (item.kind === "treehole") {
        return {
          ...item,
          title: "树洞：匿名内容",
          excerpt: "",
          authorName: "匿名同学",
          authorInitials: "匿",
        };
      }
      return item;
    }),
    [state],
  );
  const savedItems = useMemo(() => getSavedFeedItems(state), [state]);
  const likedItems = useMemo(() => getLikedFeedItems(state), [state]);
  const myContent = useMemo(
    () => myItems.map((item) => fromMockFeedItem(state, item)),
    [myItems, state],
  );
  const savedContent = useMemo(
    () => savedItems.map((item) => fromMockFeedItem(state, item)),
    [savedItems, state],
  );
  const likedContent = useMemo(
    () => likedItems.map((item) => fromMockFeedItem(state, item)),
    [likedItems, state],
  );
  const filteredMyContent = useMemo(() => {
    if (contentFilter === "all") return myContent;
    if (contentFilter === "daily")
      return myContent.filter(
        (item) => item.kind === "post" && item.source.type === "hall",
      );
    if (contentFilter === "circle")
      return myContent.filter((item) => item.source.type === "circle");
    if (contentFilter === "market")
      return myContent.filter((item) => item.featureType === "market");
    if (contentFilter === "services")
      return myContent.filter((item) =>
        ["errand", "skills", "buddy"].includes(item.featureType ?? ""),
      );
    if (contentFilter === "lost")
      return myContent.filter((item) => item.featureType === "lost");
    return myContent.filter((item) => item.kind === "treehole");
  }, [contentFilter, myContent]);
  const visibleContent =
    activeTab === "posts"
      ? filteredMyContent
      : activeTab === "collections"
        ? savedContent
        : likedContent;
  const feedLayout = state.layout === "compact" ? "compact" : "comfortable";
  const taskCount = Object.values(getTaskCenterItems(state)).reduce(
    (total, items) => total + items.length,
    0,
  );
  const showcase = useMemo(() => {
    const levels = new Map(
      getBadgeProgress(state, profile.id).map((item) => [item.definition.id, item.level]),
    );
    return state.userBadges
      .filter(
        (record) =>
          record.userId === profile.id &&
          record.status === "active" &&
          record.visible &&
          record.showcaseSlot,
      )
      .sort((left, right) => (left.showcaseSlot ?? 4) - (right.showcaseSlot ?? 4))
      .slice(0, 3)
      .flatMap((record) => {
        const definition = BADGE_DEFINITION_MAP.get(record.badgeId);
        return definition
          ? [{ definition, level: levels.get(record.badgeId) ?? 1 }]
          : [];
      });
  }, [profile.id, state]);
  const joinedCircles = useMemo(
    () =>
      getAllCircles(state).filter((circle) => {
        if (isOfficialCircle(circle)) {
          return !circle.hidden;
        }

        return state.joinedCircleSlugs.includes(circle.slug) || isCircleOwner(circle);
      }),
    [state],
  );

  useEffect(() => {
    const tab = searchParams.get("tab");
    if (tab === "posts" || tab === "collections" || tab === "liked") {
      setActiveTab(tab);
      setTimeout(() => {
        contentRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 100);
    }
  }, [searchParams]);

  function confirmDanger(title: string, description: string, action: () => void) {
    setDialog({ title, description, action });
  }

  function renderManagementSheet() {
    if (sheetType === "following" || sheetType === "followers") {
      const ids = sheetType === "following" ? state.followingIds : state.followers;
      return (
        <div className="grid gap-3">
          {ids.map((id) => {
            const person = profileById(id);
            if (!person) return null;

            const isFollowing = state.followingIds.includes(id);
            return (
              <article key={id} className="flex items-center gap-3 rounded-[18px] bg-secondary/35 p-3">
                <Link href={getProfileHref(id)} className="flex min-w-0 flex-1 items-center gap-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-card text-sm font-bold text-primary">{person.initials}</span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-bold">{person.nickname}</span>
                    <span className="block truncate text-xs text-muted-foreground">{person.bio}</span>
                  </span>
                </Link>
                <Button type="button" size="sm" variant={isFollowing ? "secondary" : "default"} onClick={() => toggleFollow(id)}>
                  {isFollowing ? "已关注" : "回关"}
                </Button>
              </article>
            );
          })}
        </div>
      );
    }

    return null;
  }

  return (
    <>
      <div ref={contentRef}>
        <ProfilePageView
          model={{
            owner: true,
            userId: profile.id,
            nickname: profile.nickname,
            initials: profile.initials,
            handle: profile.handle,
            bio: profile.bio,
            avatarMediaId: profile.avatarMediaId,
            coverMediaId: profile.coverMediaId,
            coverTheme: profile.coverTheme,
            campusAccessStatus: currentUser?.campusAccessStatus,
            identityMark: identityMarkFromVerificationRecords(
              profile.id,
              currentUser?.identityVerifications,
              currentUser?.campusAccessStatus,
            ),
            growthStage: undefined,
            summary: profileSummary,
            details: profileDetails,
            showcase: showcase.map(({ definition, level }) => ({
              id: definition.id,
              name: definition.name,
              kind: definition.kind,
              level,
              href: `/me/badges/${definition.id}`,
            })),
            badgeBookHref: "/me/badges",
            stats: [
              { key: "posts", label: "发布", value: myContent.length },
              {
                key: "following",
                label: "关注",
                value:
                  profile.privacySettings.showFollowingCount !== false
                    ? state.followingIds.length
                    : "—",
                listAccessible: true,
              },
              {
                key: "followers",
                label: "粉丝",
                value:
                  profile.privacySettings.showFollowerCount !== false
                    ? state.followers.length
                    : "—",
                listAccessible: true,
              },
            ],
            ownerMetrics: [
              { key: "likes", label: "获赞", value: profile.likesReceived },
              {
                key: "saves",
                label: "收藏",
                value: savedContent.length,
              },
              {
                key: "circles",
                label: "圈子",
                value: joinedCircles.length,
              },
              { key: "tasks", label: "任务", value: taskCount },
            ],
            taskCount,
          }}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          filters={contentFilters}
          activeFilter={contentFilter}
          onFilterChange={(key) =>
            setContentFilter(key as MeContentFilter)
          }
          onStatClick={(key) => {
            if (key === "following" || key === "followers") {
              setSheetType(key);
            }
          }}
          notice={
            notice ? (
              <p className="rounded-[16px] bg-primary/10 px-3 py-2.5 text-[13px] font-medium text-primary">
                {notice}
              </p>
            ) : null
          }
        >
          {visibleContent.length ? (
            <ProfileContentFeed
              items={visibleContent}
              layout={feedLayout}
              onMore={(content) => setOwnerMenuTarget(content.contentId)}
            />
          ) : (
            <div className="theme-card rounded-[22px] p-4 text-sm text-muted-foreground">
              这里暂时没有内容。
            </div>
          )}
        </ProfilePageView>
      </div>

      <MockSheet
        open={Boolean(sheetType)}
        title={sheetType === "following" ? "关注的人" : "粉丝"}
        description="查看并管理你的关注关系。"
        onClose={() => setSheetType(null)}
      >
        {renderManagementSheet()}
      </MockSheet>

      <MockDialog
        open={Boolean(dialog)}
        title={dialog?.title ?? ""}
        description={dialog?.description}
        onClose={() => setDialog(null)}
        actions={dialog?.action ? (
          <>
            <Button type="button" variant="ghost" size="sm" onClick={() => setDialog(null)}>
              取消
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => {
                dialog.action?.();
                setDialog(null);
              }}
            >
              确认删除
            </Button>
          </>
        ) : undefined}
      />

      <MockSheet
        open={Boolean(ownerMenuTarget)}
        title={activeTab === "collections" ? "收藏操作" : "内容操作"}
        description={activeTab === "collections" ? "管理你的收藏。" : "管理你发布的这条内容。"}
        onClose={() => setOwnerMenuTarget(null)}
      >
        <div className="grid gap-2">
          {activeTab === "collections" ? (
            <button
              type="button"
              className="tap-feedback flex w-full items-center gap-3 rounded-[18px] bg-destructive/10 px-4 py-3 text-left text-sm font-semibold text-destructive"
              onClick={() => {
                if (ownerMenuTarget) toggleSavePost(ownerMenuTarget);
                setOwnerMenuTarget(null);
                setNotice("已取消收藏。");
              }}
            >
              <Trash2 className="size-4" />
              <span className="min-w-0 flex-1">取消收藏</span>
            </button>
          ) : (
            <>
              {myItems.find((item) => item.detailId === ownerMenuTarget) ? (
                <>
                  <Button asChild variant="outline" className="min-h-12 justify-start rounded-[14px]">
                    <Link href={myItems.find((item) => item.detailId === ownerMenuTarget)!.detailHref}>
                      <Eye className="size-4" />
                      查看公开页
                    </Link>
                  </Button>
                  <Button asChild variant="outline" className="min-h-12 justify-start rounded-[14px]">
                    <Link href={`/creator-center/content/${encodeURIComponent(ownerMenuTarget ?? "")}/edit?from=${encodeURIComponent("/me?tab=posts")}`}>
                      <Pencil className="size-4 text-primary" />
                      编辑内容
                    </Link>
                  </Button>
                </>
              ) : null}
              <button
                type="button"
                className="tap-feedback flex w-full items-center gap-3 rounded-[18px] bg-destructive/10 px-4 py-3 text-left text-sm font-semibold text-destructive"
                onClick={() => {
                  const targetId = ownerMenuTarget;
                  setOwnerMenuTarget(null);
                  confirmDanger("删除内容", "删除后会从首页、圈子和个人主页移除，暂时无法恢复。", () => {
                    if (targetId) deletePost(targetId);
                    setNotice("内容已删除。");
                  });
                }}
              >
                <Trash2 className="size-4" />
                <span className="min-w-0 flex-1">删除内容</span>
              </button>
            </>
          )}
        </div>
      </MockSheet>

    </>
  );
}
