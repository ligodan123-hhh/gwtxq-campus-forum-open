import { and, eq, sql } from "drizzle-orm";

import { ApiError } from "@/lib/server/api-response";
import { getDatabase, withDatabaseReadRetry } from "@/lib/server/db/client";
import {
  blocks,
  circleMembers,
  comments,
  follows,
  mediaAssets,
  postLikes,
  posts,
  profiles,
  users,
} from "@/lib/server/db/schema";
import { requireProfileAccess } from "@/lib/server/profile-visibility";
import {
  getPublicBadgeShowcase,
  getPublicStaffBadges,
} from "@/lib/server/badge-engine";
import { batchActiveDesignations } from "@/lib/server/community-ops";
import { getPublicGrowthStages } from "@/lib/server/growth";
import { getPublicIdentitySummary } from "@/lib/server/identity";
import { getRelationshipState } from "@/lib/relationships";
import { canViewSocialGraphList } from "@/lib/social-graph";
import {
  canViewProfileField,
  normalizeProfileFieldVisibility,
  type ProfileFieldKey,
} from "@/lib/profile";
import { readPrivateProfileDetails } from "@/lib/server/private-profile-service";
import { isPlatformFeatureEnabled } from "@/lib/server/feature-flags";
import { getMembershipForUser } from "@/lib/server/membership";

function ageFromBirthDate(value: string | null) {
  if (!value) return null;
  const birthDate = new Date(`${value}T00:00:00`);
  if (Number.isNaN(birthDate.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - birthDate.getFullYear();
  const beforeBirthday =
    today.getMonth() < birthDate.getMonth() ||
    (today.getMonth() === birthDate.getMonth() &&
      today.getDate() < birthDate.getDate());
  if (beforeBirthday) age -= 1;
  return age >= 0 && age <= 120 ? age : null;
}

export async function getPublicProfileForViewer(
  profileUserId: string,
  viewerId: string,
) {
  const db = getDatabase();
  const [row] = await withDatabaseReadRetry(() =>
    db
      .select({ profile: profiles, user: users })
      .from(profiles)
      .innerJoin(users, eq(users.id, profiles.userId))
      .where(eq(profiles.userId, profileUserId))
      .limit(1),
  );
  if (!row) throw new ApiError(404, "not_found", "用户不存在。");
  const access = await withDatabaseReadRetry(() =>
    requireProfileAccess(profileUserId, viewerId),
  );
  const [
    avatar,
    cover,
    [profileMetrics],
    blockRow,
    showcase,
    identityMap,
    growthMap,
    followsViewerRow,
    privateProfile,
    membershipMarksEnabled,
    membership,
    designationMap,
    staffBadges,
  ] = await withDatabaseReadRetry(async () =>
    Promise.all([
      row.profile.avatarMediaId
        ? db
            .select()
            .from(mediaAssets)
            .where(eq(mediaAssets.id, row.profile.avatarMediaId))
            .limit(1)
            .then((items) => items[0] ?? null)
        : null,
      row.profile.coverMediaId
        ? db
            .select()
            .from(mediaAssets)
            .where(eq(mediaAssets.id, row.profile.coverMediaId))
            .limit(1)
            .then((items) => items[0] ?? null)
        : null,
      db
        .select({
          posts: sql<number>`(
            select count(*) from ${posts}
            where ${posts.authorId} = ${profileUserId}
              and ${posts.publicationState} = 'published'
              and ${posts.auditStatus} = 'approved'
              and ${posts.moderationVisibility} = 'public'
              and ${posts.visibility} = 'public'
              and ${posts.deletedAt} is null
              ${access.owner ? sql`` : sql`and ${posts.anonymous} = false and ${posts.type} <> 'treehole'`}
          )`,
          comments: sql<number>`(
            select count(*) from ${comments}
            where ${comments.authorId} = ${profileUserId}
              and ${comments.auditStatus} = 'approved'
              and ${comments.moderationVisibility} = 'public'
              and ${comments.deletedAt} is null
              and exists (
                select 1 from ${posts}
                where ${posts.id} = ${comments.postId}
                  and ${posts.publicationState} = 'published'
                  and ${posts.auditStatus} = 'approved'
                  and ${posts.moderationVisibility} = 'public'
                  and ${posts.visibility} = 'public'
                  and ${posts.deletedAt} is null
              )
          )`,
          likesReceived: sql<number>`(
            select count(*) from ${postLikes}
            inner join ${posts} on ${posts.id} = ${postLikes.postId}
            where ${posts.authorId} = ${profileUserId}
              and ${posts.publicationState} = 'published'
              and ${posts.auditStatus} = 'approved'
              and ${posts.moderationVisibility} = 'public'
              and ${posts.visibility} = 'public'
              and ${posts.deletedAt} is null
          )`,
          circles: sql<number>`(
            select count(*) from ${circleMembers}
            where ${circleMembers.userId} = ${profileUserId}
          )`,
          followers: sql<number>`(
            select count(*) from ${follows}
            where ${follows.followedId} = ${profileUserId}
          )`,
          following: sql<number>`(
            select count(*) from ${follows}
            where ${follows.followerId} = ${profileUserId}
          )`,
        })
        .from(sql`(select 1) as profile_metrics_source`),
      viewerId !== profileUserId
        ? db
            .select({ id: blocks.blockedId })
            .from(blocks)
            .where(
              and(
                eq(blocks.blockerId, viewerId),
                eq(blocks.blockedId, profileUserId),
              ),
            )
            .limit(1)
            .then((items) => items[0] ?? null)
        : null,
      access.privacy.showBadges === false && !access.owner
        ? []
        : getPublicBadgeShowcase(profileUserId),
      getPublicIdentitySummary([profileUserId]),
      getPublicGrowthStages([profileUserId]),
      viewerId !== profileUserId
        ? db
            .select({ followerId: follows.followerId })
            .from(follows)
            .where(
              and(
                eq(follows.followerId, profileUserId),
                eq(follows.followedId, viewerId),
              ),
            )
            .limit(1)
            .then((items) => items[0] ?? null)
        : null,
      readPrivateProfileDetails(profileUserId),
      isPlatformFeatureEnabled("subscriptionMarks"),
      getMembershipForUser(profileUserId),
      batchActiveDesignations([profileUserId]),
      access.privacy.showBadges === false && !access.owner
        ? []
        : getPublicStaffBadges(profileUserId),
    ]),
  );
  const privacy = access.privacy;
  const isPlatformOfficial = (
    designationMap.get(profileUserId) ?? []
  ).includes("platform_official");
  const fieldVisibility = normalizeProfileFieldVisibility(
    privacy as Record<string, unknown>,
  );
  const visible = (key: ProfileFieldKey) =>
    canViewProfileField({
      visibility: fieldVisibility[key],
      owner: access.owner,
      following: access.following,
    });
  return {
    userId: row.profile.userId,
    nickname: row.profile.nickname,
    initials: row.profile.initials,
    bio: visible("bio") ? row.profile.bio : "",
    college: visible("college") ? row.profile.college : "",
    year: visible("year") ? row.profile.year : "",
    major: visible("major") ? row.profile.major : null,
    studyStage: visible("studyStage")
      ? row.profile.studyStage
      : "unspecified",
    gender: visible("gender") ? row.profile.gender : "unspecified",
    age: visible("age") ? ageFromBirthDate(row.profile.birthDate) : null,
    hometown: visible("hometown") ? row.profile.hometown : null,
    currentRegion: visible("currentRegion")
      ? row.profile.currentRegion
      : null,
    campusLocation: visible("campusLocation")
      ? row.profile.campusLocation
      : null,
    mbti: visible("mbti") ? row.profile.mbti : null,
    interests: visible("interests") ? row.profile.interests : [],
    languages: visible("languages") ? row.profile.languages : [],
    canHelp: visible("canHelp") ? row.profile.canHelp : [],
    currentStatus: visible("currentStatus")
      ? row.profile.currentStatus
      : null,
    socialGoal: visible("socialGoal") ? row.profile.socialGoal : null,
    campusAddress:
      visible("campusAddress") &&
      Object.values(privateProfile.campusAddress).some(Boolean)
        ? privateProfile.campusAddress
        : null,
    socialAccounts: {
      douyin: visible("douyin")
        ? privateProfile.socialAccounts.douyin || null
        : null,
      wechat: visible("wechat")
        ? privateProfile.socialAccounts.wechat || null
        : null,
      qq: visible("qq") ? privateProfile.socialAccounts.qq || null : null,
    },
    handle: row.user.handle,
    // 头像的两种表示都返回：Web 个人页读 avatarUrl（与信息流卡片同一张图），
    // App 也读 avatarUrl——只回 avatar 对象时 App 会退回首字母，出现「列表有头像、
    // 点进主页变成字母」的不一致。
    avatarUrl: avatar?.publicUrl ?? null,
    avatarMediaId: row.profile.avatarMediaId ?? null,
    campusVerified: Boolean(identityMap.get(profileUserId)),
    campusAccessStatus: isPlatformOfficial
      ? "approved"
      : access.owner
        ? row.user.campusAccessStatus
        : identityMap.get(profileUserId)
          ? "approved"
          : "unverified",
    officialAccount: isPlatformOfficial,
    identityMark: identityMap.get(profileUserId) ?? null,
    membershipTier:
      membershipMarksEnabled && membership.active ? membership.tier : null,
    growthStage: growthMap.get(profileUserId)?.stage ?? "初识",
    avatar: avatar
      ? {
          id: avatar.id,
          publicUrl: avatar.publicUrl,
          mimeType: avatar.mimeType,
          width: avatar.width,
          height: avatar.height,
        }
      : null,
    cover:
      cover && visible("cover")
        ? {
            id: cover.id,
            publicUrl: cover.publicUrl,
            mimeType: cover.mimeType,
            width: cover.width,
            height: cover.height,
          }
        : null,
    showcase,
    staffBadges,
    designations: designationMap.get(profileUserId) ?? [],
    stats: {
      posts:
        access.owner || privacy.showPosts !== false
          ? Number(profileMetrics?.posts ?? 0)
          : 0,
      comments: Number(profileMetrics?.comments ?? 0),
      likesReceived:
        access.owner || privacy.showLikes !== false
          ? Number(profileMetrics?.likesReceived ?? 0)
          : undefined,
      circles:
        access.owner || privacy.showCircles !== false
          ? Number(profileMetrics?.circles ?? 0)
          : undefined,
      followers:
        access.owner || privacy.showFollowerCount !== false
          ? Number(profileMetrics?.followers ?? 0)
          : undefined,
      following:
        access.owner || privacy.showFollowingCount !== false
          ? Number(profileMetrics?.following ?? 0)
          : undefined,
    },
    contentVisibility: {
      posts: access.owner || privacy.showPosts !== false ? "visible" : "hidden",
    } as const,
    relationshipLists: {
      following: canViewSocialGraphList({
        privacy,
        type: "following",
        owner: access.owner,
        following: access.following,
      }),
      followers: canViewSocialGraphList({
        privacy,
        type: "followers",
        owner: access.owner,
        following: access.following,
      }),
    },
    // 已注销账号保留匿名化后的主页（昵称「已注销用户」），但前台显示墓碑页。
    accountDeleted: row.user.lifecycleStatus === "deleted",
    viewer: {
      owner: access.owner,
      following: access.following,
      followsYou: Boolean(followsViewerRow),
      relationship: getRelationshipState({
        following: access.following,
        followsYou: Boolean(followsViewerRow),
      }),
      blocked: Boolean(blockRow),
    },
  };
}

export type PublicProfileViewModel = Awaited<
  ReturnType<typeof getPublicProfileForViewer>
>;
