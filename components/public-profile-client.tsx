"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  Ban,
  Flag,
  Mail,
  MoreHorizontal,
} from "lucide-react";

import { MockDialog } from "@/components/mock-dialog";
import { MockSheet } from "@/components/mock-sheet";
import { IdentityMark } from "@/components/identity-mark";
import {
  ProfilePageView,
  type ProfilePrimaryTab,
} from "@/components/profile-page-view";
import { ProfileContentFeed } from "@/components/profile-content-feed";
import {
  ReportFlow,
  type ReportFlowTarget,
} from "@/components/report-flow";
import { Button } from "@/components/ui/button";
import { useMockStore } from "@/hooks/use-mock-store";
import { BADGE_DEFINITION_MAP, getBadgeProgress } from "@/lib/badges";
import { fromMockFeedItem } from "@/lib/community/normalizers";
import type { ContentViewModel } from "@/lib/community/types";
import {
  getAllUsers,
  postToFeedItem,
  type Circle,
  type FeedPost,
  type Profile,
} from "@/lib/mock-data";
import {
  applyPostInteractions,
  getFunctionPosts,
  getProfileById,
  isUserBlocked,
} from "@/lib/mock-store";
import {
  identityMarkFromVerificationRecords,
} from "@/lib/identity-recognition";
import {
  getRelationshipState,
  relationshipActionLabel,
} from "@/lib/relationships";
import { readMockGrowth } from "@/lib/mock-growth";
import {
  canViewProfileField,
  normalizeProfileFieldVisibility,
  type ProfileDisplayField,
  type ProfileFieldKey,
  type ProfileSummaryItem,
} from "@/lib/profile";
import { calculateAge } from "@/lib/utils";
import {
  canViewSocialGraphList,
  type SocialGraphListType,
} from "@/lib/social-graph";

type PublicProfileClientProps = {
  initialProfile: Profile;
  joinedCircles: Circle[];
  authorPosts: FeedPost[];
};

type ProfileContentFilter =
  | "all"
  | "daily"
  | "circle"
  | "market"
  | "services"
  | "lost";

const contentFilters: Array<{
  key: ProfileContentFilter;
  label: string;
}> = [
  { key: "all", label: "全部" },
  { key: "daily", label: "动态" },
  { key: "circle", label: "圈子" },
  { key: "market", label: "闲置" },
  { key: "services", label: "服务任务" },
  { key: "lost", label: "失物" },
];

function mergeStoredProfile(base: Profile, stored: Profile): Profile {
  return {
    ...base,
    ...stored,
    privacySettings: {
      ...base.privacySettings,
      ...stored.privacySettings,
      fieldVisibility: {
        ...base.privacySettings.fieldVisibility,
        ...stored.privacySettings.fieldVisibility,
      },
    },
  };
}

function matchesFilter(
  item: ContentViewModel,
  filter: ProfileContentFilter,
) {
  if (filter === "all") return true;
  if (filter === "daily")
    return item.kind === "post" && item.source.type === "hall";
  if (filter === "circle")
    return item.kind === "circle" || item.source.type === "circle";
  if (filter === "market") return item.featureType === "market";
  if (filter === "lost") return item.featureType === "lost";
  return ["errand", "skills", "buddy"].includes(item.featureType ?? "");
}

export function PublicProfileClient({
  initialProfile,
  joinedCircles: _joinedCircles,
  authorPosts,
}: PublicProfileClientProps) {
  const {
    state,
    addReportRecord,
    blockUser,
    toggleFollow,
  } = useMockStore();
  const [profile, setProfile] = useState(initialProfile);
  const [tab, setTab] = useState<ProfilePrimaryTab>("posts");
  const [contentFilter, setContentFilter] =
    useState<ProfileContentFilter>("all");
  const [notice, setNotice] = useState("");
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [blockConfirmOpen, setBlockConfirmOpen] = useState(false);
  const [reportTarget, setReportTarget] =
    useState<ReportFlowTarget | null>(null);
  const [relationshipList, setRelationshipList] =
    useState<SocialGraphListType | null>(null);

  useEffect(() => {
    const storedProfile = getProfileById(state, initialProfile.id);
    if (storedProfile) {
      setProfile(mergeStoredProfile(initialProfile, storedProfile));
    }
  }, [initialProfile, state]);

  const following = state.followingIds.includes(profile.id);
  const followsYou = state.followers.includes(profile.id);
  const relationship = getRelationshipState({ following, followsYou });
  const blocked = isUserBlocked(state, profile.id);
  const targetRelationships = state.viewerStateByUser[profile.id];
  const targetFollowingIds = targetRelationships?.followingIds ?? [];
  const targetFollowerIds = targetRelationships?.followers ?? [];
  const profileUser = getAllUsers().find((user) => user.id === profile.id);
  const identityMark = useMemo(
    () =>
      identityMarkFromVerificationRecords(
        profile.id,
        profileUser?.identityVerifications,
        profileUser?.campusAccessStatus,
      ),
    [profile.id, profileUser],
  );
  const growthStage = useMemo(
    () => readMockGrowth(state, profile.id).summary.stage,
    [profile.id, state],
  );

  const showcase = useMemo(() => {
    if (profile.privacySettings.showBadges === false) return [];
    const levels = new Map(
      getBadgeProgress(state, profile.id).map((item) => [
        item.definition.id,
        item.level,
      ]),
    );
    return state.userBadges
      .filter(
        (record) =>
          record.userId === profile.id &&
          record.status === "active" &&
          record.visible &&
          record.showcaseSlot,
      )
      .sort(
        (left, right) =>
          (left.showcaseSlot ?? 4) - (right.showcaseSlot ?? 4),
      )
      .slice(0, 3)
      .flatMap((record) => {
        const definition = BADGE_DEFINITION_MAP.get(record.badgeId);
        return definition
          ? [
              {
                id: definition.id,
                name: definition.name,
                kind: definition.kind,
                level: levels.get(record.badgeId) ?? 1,
                href: `/profile/${profile.id}/badges/${definition.id}`,
              },
            ]
          : [];
      });
  }, [profile.id, profile.privacySettings.showBadges, state]);

  const content = useMemo(() => {
    const staticItems = authorPosts
      .filter((post) => post.circleSlug !== "treehole")
      .map(postToFeedItem);
    const localItems = state.myPosts.filter(
      (post) =>
        post.authorId === profile.id &&
        post.kind !== "treehole" &&
        !post.anonymous &&
        !state.deletedPostIds.includes(post.detailId),
    );
    const functionItems = getFunctionPosts(state).filter(
      (post) =>
        post.authorId === profile.id &&
        post.featureType !== "treehole" &&
        !post.anonymous &&
        !state.deletedPostIds.includes(post.detailId),
    );
    const byId = new Map(
      [...localItems, ...functionItems, ...staticItems].map((item) => [
        item.detailId,
        item,
      ]),
    );
    return [...byId.values()]
      .map((item) => applyPostInteractions(state, item))
      .map((item) => fromMockFeedItem(state, item));
  }, [authorPosts, profile.id, state]);

  const canShowPosts =
    !blocked &&
    profile.privacySettings.showPosts &&
    profile.privacySettings.profileVisibility === "public";
  const visibleContent = canShowPosts
    ? content.filter((item) => matchesFilter(item, contentFilter))
    : [];
  const fieldVisibility = normalizeProfileFieldVisibility(
    profile.privacySettings as unknown as Record<string, unknown>,
  );
  const visibleField = (key: ProfileFieldKey) =>
    !blocked &&
    canViewProfileField({
      visibility: fieldVisibility[key],
      owner: false,
      following,
    });
  const canViewFollowingList = !blocked && canViewSocialGraphList({
    privacy: profile.privacySettings as unknown as Record<string, unknown>,
    type: "following",
    owner: false,
    following,
  });
  const canViewFollowerList = !blocked && canViewSocialGraphList({
    privacy: profile.privacySettings as unknown as Record<string, unknown>,
    type: "followers",
    owner: false,
    following,
  });
  const summary: ProfileSummaryItem[] = [
    [
      visibleField("college") ? profile.college : "",
      visibleField("major") ? profile.major : "",
      visibleField("year") ? profile.year : "",
    ].filter(Boolean).length
      ? {
          key: "campus",
          value: [
            visibleField("college") ? profile.college : "",
            visibleField("major") ? profile.major : "",
            visibleField("year") ? profile.year : "",
          ]
            .filter(Boolean)
            .join(" · "),
        }
      : null,
    visibleField("currentRegion") && profile.currentRegion
      ? { key: "currentRegion", value: `现居 ${profile.currentRegion}` }
      : null,
    visibleField("hometown") && profile.hometown
      ? { key: "hometown", value: `家乡 ${profile.hometown}` }
      : null,
  ].filter((item): item is ProfileSummaryItem => Boolean(item));
  const age = calculateAge(profile.birthDate) ?? profile.age;
  const details = ([
    visibleField("college") && profile.college
      ? { key: "college", section: "campus", label: "学院", value: profile.college }
      : null,
    visibleField("major") && profile.major
      ? { key: "major", section: "campus", label: "专业", value: profile.major }
      : null,
    visibleField("year") && profile.year
      ? { key: "year", section: "campus", label: "年级", value: profile.year }
      : null,
    visibleField("campusLocation") && profile.campusLocation
      ? {
          key: "campusLocation",
          section: "campus",
          label: "常用校区",
          value: profile.campusLocation,
        }
      : null,
    visibleField("gender") && profile.gender
      ? { key: "gender", section: "personal", label: "性别", value: profile.gender }
      : null,
    visibleField("age") && age
      ? { key: "age", section: "personal", label: "年龄", value: `${age} 岁` }
      : null,
    visibleField("mbti") && profile.mbti
      ? { key: "mbti", section: "personal", label: "MBTI", value: profile.mbti }
      : null,
    visibleField("interests") &&
    (profile.campusInterests?.length || profile.tags.length)
      ? {
          key: "interests",
          section: "personal",
          label: "兴趣",
          value: (profile.campusInterests ?? profile.tags).join("、"),
        }
      : null,
    visibleField("languages") && profile.languages?.length
      ? {
          key: "languages",
          section: "personal",
          label: "常用语言",
          value: profile.languages.join("、"),
        }
      : null,
    visibleField("currentStatus") && profile.currentStatus
      ? {
          key: "currentStatus",
          section: "personal",
          label: "当前状态",
          value: profile.currentStatus,
        }
      : null,
    visibleField("socialGoal") && profile.socialGoal
      ? {
          key: "socialGoal",
          section: "personal",
          label: "交友目的",
          value: profile.socialGoal,
        }
      : null,
    visibleField("canHelp") && profile.canHelp?.length
      ? {
          key: "canHelp",
          section: "personal",
          label: "可以帮忙",
          value: profile.canHelp.join("、"),
        }
      : null,
  ] as Array<ProfileDisplayField | null>).filter(
    (item): item is ProfileDisplayField => Boolean(item),
  );

  return (
    <>
      <ProfilePageView
        model={{
          owner: false,
          userId: profile.id,
          nickname: profile.nickname,
          initials: profile.initials,
          handle: profile.handle,
          bio: visibleField("bio") ? profile.bio : "",
          avatarMediaId: profile.avatarMediaId,
          coverMediaId: visibleField("cover") ? profile.coverMediaId : null,
          coverTheme: profile.coverTheme,
          campusAccessStatus: profileUser?.campusAccessStatus,
          identityMark,
          growthStage,
          summary,
          details,
          showcase,
          badgeBookHref: `/profile/${profile.id}/badges`,
          relationship,
          stats: [
            {
              key: "posts",
              label: "发布",
              value: canShowPosts ? content.length : "—",
            },
            {
              key: "following",
              label: "关注",
              value:
                profile.privacySettings.showFollowingCount !== false
                  ? targetFollowingIds.length
                  : "—",
              listAccessible: canViewFollowingList,
            },
            {
              key: "followers",
              label: "粉丝",
              value:
                profile.privacySettings.showFollowerCount !== false
                  ? targetFollowerIds.length
                  : "—",
              listAccessible: canViewFollowerList,
            },
          ],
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
            (key === "following" && canViewFollowingList) ||
            (key === "followers" && canViewFollowerList)
          )
            setRelationshipList(key as SocialGraphListType);
        }}
        profileActions={
          <div className="flex min-w-0 items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="更多主页操作"
              className="size-10 shrink-0 rounded-full"
              onClick={() => setProfileMenuOpen(true)}
            >
              <MoreHorizontal className="size-4" />
            </Button>
            {blocked ? (
              <Button
                type="button"
                size="icon"
                variant="outline"
                aria-label="无法私信"
                className="size-10 shrink-0 rounded-full"
                disabled
              >
                <Mail className="size-4" />
              </Button>
            ) : (
              <Button
                asChild
                size="icon"
                variant="outline"
                className="size-10 shrink-0 rounded-full"
              >
                <Link
                  href={`/messages?mode=chat&type=dm&user=${profile.id}`}
                  prefetch={false}
                  aria-label={`私信 ${profile.nickname}`}
                >
                  <Mail className="size-4" />
                </Link>
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant={following ? "secondary" : "default"}
              className="min-w-0 rounded-full px-4"
              disabled={blocked}
              onClick={() => toggleFollow(profile.id)}
            >
              {relationshipActionLabel(relationship)}
            </Button>
          </div>
        }
        notice={
          notice ? (
            <p
              role="status"
              className="rounded-[15px] bg-primary/9 px-3 py-2.5 text-sm text-primary"
            >
              {notice}
            </p>
          ) : blocked ? (
            <p className="rounded-[15px] bg-destructive/8 px-3 py-2.5 text-sm text-destructive">
              你已屏蔽该用户，解除屏蔽后可继续互动。
            </p>
          ) : null
        }
      >
        {visibleContent.length ? (
          <ProfileContentFeed items={visibleContent} />
        ) : (
          <div className="theme-card rounded-[20px] p-6 text-center text-sm text-muted-foreground">
            {blocked
              ? "已屏蔽该用户，公开内容暂不展示。"
              : canShowPosts
                ? "这个分类还没有公开内容。"
                : "该用户没有公开动态。"}
          </div>
        )}
      </ProfilePageView>

      <MockSheet
        open={Boolean(relationshipList)}
        title={relationshipList === "following" ? "关注的人" : "粉丝"}
        description={relationshipList === "following" ? "看看他正在关注哪些同学。" : "看看哪些同学关注了他。"}
        surface="solid"
        onClose={() => setRelationshipList(null)}
      >
        <div className="grid gap-2.5">
          {(relationshipList === "following" ? targetFollowingIds : targetFollowerIds)
            .map((id) => getAllUsers().find((candidate) => candidate.id === id))
            .filter((candidate): candidate is NonNullable<typeof candidate> => Boolean(candidate) && !isUserBlocked(state, candidate!.id))
            .map((candidate) => {
              const candidateFollowing = state.followingIds.includes(candidate.id);
              const candidateFollowsYou = state.followers.includes(candidate.id);
              const candidateRelationship = getRelationshipState({ following: candidateFollowing, followsYou: candidateFollowsYou });
              const candidateIdentity = identityMarkFromVerificationRecords(candidate.id, candidate.identityVerifications, candidate.campusAccessStatus);
              const dmPermission = candidate.profile.privacySettings.dmPermission;
              const sharesCircle = candidate.profile.joinedCircleSlugs.some((slug) => state.profile.joinedCircleSlugs.includes(slug));
              const canMessage = dmPermission === "everyone" || (dmPermission === "following" && candidateFollowsYou) || (dmPermission === "sameCircle" && sharesCircle);
              return (
                <article key={candidate.id} className="flex min-h-[68px] items-center gap-3 rounded-[16px] border border-border/55 bg-card px-3 py-2.5">
                  <Link href={`/profile/${candidate.id}`} className="flex min-w-0 flex-1 items-center gap-3" onClick={() => setRelationshipList(null)}>
                    <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary/12 text-sm font-bold text-primary">{candidate.profile.initials}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex min-w-0 items-center gap-1"><strong className="truncate text-sm">{candidate.profile.nickname}</strong><IdentityMark identity={candidateIdentity} variant="icon" interactive={false} /></span>
                      <span className="mt-0.5 block truncate text-xs text-muted-foreground">@{candidate.profile.handle}{candidateRelationship === "mutual" ? " · 互相关注" : candidateFollowsYou ? " · 关注了你" : ""}</span>
                    </span>
                  </Link>
                  {canMessage ? <Button asChild variant="ghost" size="icon" className="size-10 shrink-0 rounded-full"><Link href={`/messages?mode=chat&type=dm&user=${candidate.id}`} aria-label={`私信 ${candidate.profile.nickname}`} onClick={() => setRelationshipList(null)}><Mail className="size-4" /></Link></Button> : null}
                  <Button type="button" size="sm" variant={candidateFollowing ? "secondary" : "default"} className="min-w-[72px] rounded-full" onClick={() => toggleFollow(candidate.id)}>{relationshipActionLabel(candidateRelationship)}</Button>
                </article>
              );
            })}
          {relationshipList && (relationshipList === "following" ? targetFollowingIds : targetFollowerIds).length === 0 ? <p className="rounded-[14px] bg-secondary/45 px-3 py-8 text-center text-sm text-muted-foreground">这里暂时还没有可展示的同学。</p> : null}
        </div>
      </MockSheet>

      <MockSheet
        open={profileMenuOpen}
        title="主页操作"
        description={`针对 ${profile.nickname} 的安全与关系操作`}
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
                id: profile.id,
                title: profile.nickname,
                summary: profile.bio,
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
              if (blocked) {
                blockUser(profile.id);
                setProfileMenuOpen(false);
                setNotice("已解除屏蔽。");
                return;
              }
              setBlockConfirmOpen(true);
              setProfileMenuOpen(false);
            }}
          >
            <Ban className="size-4" />
            {blocked ? "解除屏蔽" : "屏蔽用户"}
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
              size="sm"
              variant="ghost"
              onClick={() => setBlockConfirmOpen(false)}
            >
              取消
            </Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={() => {
                blockUser(profile.id);
                setBlockConfirmOpen(false);
                setNotice("已屏蔽该用户，可在设置中解除。");
              }}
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
        onSubmit={(input) => {
          if (!reportTarget) throw new Error("举报对象不存在。");
          const record = addReportRecord({
            targetType: "user",
            targetId: profile.id,
            targetTitle: profile.nickname,
            reason: input.reason,
            detail: input.detail,
          });
          return { id: record.id, caseId: null };
        }}
      />
    </>
  );
}
