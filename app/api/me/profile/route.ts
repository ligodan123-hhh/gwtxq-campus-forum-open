import { and, count, eq, inArray, isNull, ne, or } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import {
  enqueueAutomatedReviewCase,
} from "@/lib/server/automated-moderation";
import { contentRiskUserMessage } from "@/lib/content-risk";
import { evaluateContentRiskWithActiveRules } from "@/lib/server/content-risk";
import {
  requireCommunityMutation,
  requireViewer,
} from "@/lib/server/auth/session";
import {
  getPublicBadgeShowcase,
  getPublicStaffBadges,
} from "@/lib/server/badge-engine";
import { batchActiveDesignations } from "@/lib/server/community-ops";
import { getPublicGrowthStages } from "@/lib/server/growth";
import { getPublicIdentitySummary } from "@/lib/server/identity";
import {
  getDatabase,
  withDatabaseReadRetry,
} from "@/lib/server/db/client";
import {
  circleMembers,
  comments,
  follows,
  mediaAssets,
  postLikes,
  posts,
  profiles,
  savedPosts,
  workflowRecords,
  users,
} from "@/lib/server/db/schema";
import {
  assertMediaOwnedAndReady,
  cleanupUnreferencedMedia,
} from "@/lib/server/media-lifecycle";
import { recordProfileCompletionGrowth } from "@/lib/server/growth";
import {
  PROFILE_FIELD_KEYS,
  normalizeProfileFieldVisibility,
} from "@/lib/profile";
import { userPreferences } from "@/lib/server/db/schema";

const fieldVisibilitySchema = z
  .record(z.string(), z.enum(["public", "followers", "private"]))
  .superRefine((value, context) => {
    for (const key of Object.keys(value)) {
      if (!PROFILE_FIELD_KEYS.includes(key as (typeof PROFILE_FIELD_KEYS)[number]))
        context.addIssue({
          code: "custom",
          message: `不支持的资料可见性字段：${key}`,
          path: [key],
        });
    }
  });

const birthDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "生日格式不正确。")
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`);
    return (
      !Number.isNaN(date.getTime()) &&
      date.toISOString().slice(0, 10) === value &&
      date.getUTCFullYear() >= 1900 &&
      date.getTime() <= Date.now()
    );
  }, "生日日期不正确。");

const patchSchema = z.object({
  handle: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9_-]{2,23}$/).optional(),
  nickname: z.string().trim().min(1).max(30).optional(),
  bio: z.string().trim().max(300).optional(),
  college: z.string().trim().max(80).optional(),
  year: z.string().trim().max(30).optional(),
  major: z.string().trim().max(80).nullable().optional(),
  studyStage: z.enum(["undergraduate", "graduate", "other", "unspecified"]).optional(),
  gender: z.enum(["male", "female", "other", "unspecified"]).optional(),
  birthDate: birthDateSchema.nullable().optional(),
  hometown: z.string().trim().max(80).nullable().optional(),
  currentRegion: z.string().trim().max(100).nullable().optional(),
  campusLocation: z
    .enum(["白云山校区", "大学城校区", "其他/校外"])
    .nullable()
    .optional(),
  mbti: z.string().trim().max(8).nullable().optional(),
  interests: z.array(z.string().trim().min(1).max(30)).max(12).optional(),
  languages: z.array(z.string().trim().min(1).max(30)).max(12).optional(),
  canHelp: z.array(z.string().trim().min(1).max(30)).max(12).optional(),
  currentStatus: z.string().trim().max(80).nullable().optional(),
  socialGoal: z.string().trim().max(120).nullable().optional(),
  avatarMediaId: z.string().uuid().nullable().optional(),
  coverMediaId: z.string().uuid().nullable().optional(),
  fieldVisibility: fieldVisibilitySchema.optional(),
});

async function readProfileOnce(userId: string) {
  const db = getDatabase();
  const [row] = await db
    .select({ profile: profiles, user: users })
    .from(profiles)
    .innerJoin(users, eq(users.id, profiles.userId))
    .where(eq(profiles.userId, userId))
    .limit(1);
  const profile = row?.profile;
  const mediaIds = [profile?.avatarMediaId, profile?.coverMediaId].filter(
    (id): id is string => Boolean(id),
  );
  const [
    mediaRows,
    [postCount],
    [commentCount],
    [likeCount],
    [circleCount],
    [saveCount],
    [taskCount],
    [followingCount],
    [followerCount],
    showcase,
    identityMap,
    growthMap,
    preferenceRows,
    designationMap,
    staffBadges,
  ] = await Promise.all([
    mediaIds.length
      ? db.select().from(mediaAssets).where(inArray(mediaAssets.id, mediaIds))
      : Promise.resolve([]),
    db
      .select({ value: count() })
      .from(posts)
      .where(andOwner(posts.authorId, userId, posts.deletedAt)),
    db
      .select({ value: count() })
      .from(comments)
      .where(andOwner(comments.authorId, userId, comments.deletedAt)),
    db
      .select({ value: count() })
      .from(postLikes)
      .innerJoin(posts, eq(posts.id, postLikes.postId))
      .where(eq(posts.authorId, userId)),
    db
      .select({ value: count() })
      .from(circleMembers)
      .where(eq(circleMembers.userId, userId)),
    db
      .select({ value: count() })
      .from(savedPosts)
      .where(eq(savedPosts.userId, userId)),
    db
      .select({ value: count() })
      .from(workflowRecords)
      .where(
        or(
          eq(workflowRecords.ownerId, userId),
          eq(workflowRecords.participantId, userId),
        ),
      ),
    db
      .select({ value: count() })
      .from(follows)
      .where(eq(follows.followerId, userId)),
    db
      .select({ value: count() })
      .from(follows)
      .where(eq(follows.followedId, userId)),
    getPublicBadgeShowcase(userId),
    getPublicIdentitySummary([userId]),
    getPublicGrowthStages([userId]),
    db
      .select({ privacy: userPreferences.privacy })
      .from(userPreferences)
      .where(eq(userPreferences.userId, userId))
      .limit(1),
    batchActiveDesignations([userId]),
    getPublicStaffBadges(userId),
  ]);
  const mediaById = new Map(mediaRows.map((asset) => [asset.id, asset]));
  const avatar = profile?.avatarMediaId
    ? mediaById.get(profile.avatarMediaId) ?? null
    : null;
  const cover = profile?.coverMediaId
    ? mediaById.get(profile.coverMediaId) ?? null
    : null;
  return {
    ...profile,
    handle: row?.user.handle ?? "",
    avatar,
    // 与公开主页一致：同时给出 URL，App「我的」页直接用 avatarUrl 渲染，
    // 避免只有 avatar 对象时退回首字母。
    avatarUrl: avatar?.publicUrl ?? null,
    cover,
    showcase,
    staffBadges,
    designations: designationMap.get(userId) ?? [],
    identityMark: identityMap.get(userId) ?? null,
    growthStage: growthMap.get(userId)?.stage ?? "初识",
    fieldVisibility: normalizeProfileFieldVisibility(
      preferenceRows[0]?.privacy as Record<string, unknown> | undefined,
    ),
    stats: {
      posts: Number(postCount?.value ?? 0),
      comments: Number(commentCount?.value ?? 0),
      likesReceived: Number(likeCount?.value ?? 0),
      circles: Number(circleCount?.value ?? 0),
      saves: Number(saveCount?.value ?? 0),
      tasks: Number(taskCount?.value ?? 0),
      following: Number(followingCount?.value ?? 0),
      followers: Number(followerCount?.value ?? 0),
    },
  };
}

function readProfile(userId: string) {
  return withDatabaseReadRetry(() => readProfileOnce(userId), 3);
}

function andOwner(
  column: typeof posts.authorId | typeof comments.authorId,
  userId: string,
  deletedColumn: typeof posts.deletedAt | typeof comments.deletedAt,
) {
  return and(eq(column, userId), isNull(deletedColumn));
}

export async function GET() {
  return withApi(async (timing) => {
    const viewer = await requireViewer();
    return timing.measure("profile", () => readProfile(viewer.user.id));
  });
}

export async function PATCH(request: Request) {
  return withApi(async () => {
    const viewer = await requireCommunityMutation("profile.public_update");
    const input = patchSchema.parse(await request.json());
    const { handle, fieldVisibility, ...profileInput } = input;
    const [current] = await getDatabase()
      .select()
      .from(profiles)
      .where(eq(profiles.userId, viewer.user.id))
      .limit(1);
    if (input.avatarMediaId)
      await assertMediaOwnedAndReady(input.avatarMediaId, viewer.user.id, [
        "avatar",
      ]);
    if (input.coverMediaId)
      await assertMediaOwnedAndReady(input.coverMediaId, viewer.user.id, [
        "cover",
      ]);
    // C1: 昵称与简介同样是公开可见的 UGC，先过风险规则再落库。
    if (profileInput.nickname !== undefined || profileInput.bio !== undefined) {
      const risk = await evaluateContentRiskWithActiveRules(
        {
          scope: "profile",
          title: profileInput.nickname,
          body: profileInput.bio,
        },
        { authorId: viewer.user.id, targetType: "profile" },
      );
      if (risk.riskLevel === "HIGH") {
        throw new ApiError(422, "content_blocked", contentRiskUserMessage("profile"));
      }
      if (risk.riskLevel === "MEDIUM") {
        await getDatabase().transaction(async (tx) => {
          await enqueueAutomatedReviewCase(tx, {
            targetType: "user",
            targetId: viewer.user.id,
            ownerId: viewer.user.id,
            title: `资料：${profileInput.nickname ?? current?.nickname ?? ""}`.trim(),
            risk,
          });
        });
      }
    }
    if (handle) {
      const [existing] = await getDatabase()
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.handle, handle), ne(users.id, viewer.user.id)))
        .limit(1);
      if (existing) throw new ApiError(409, "handle_taken", "这个用户名已经被使用了。");
      await getDatabase().update(users).set({ handle, updatedAt: new Date() }).where(eq(users.id, viewer.user.id));
    }
    const nickname = profileInput.nickname;
    await getDatabase()
      .update(profiles)
      .set({
        ...profileInput,
        ...(nickname ? { initials: nickname.slice(0, 1) } : {}),
        updatedAt: new Date(),
      })
      .where(eq(profiles.userId, viewer.user.id));
    if (fieldVisibility) {
      const [preferences] = await getDatabase()
        .select({ privacy: userPreferences.privacy })
        .from(userPreferences)
        .where(eq(userPreferences.userId, viewer.user.id))
        .limit(1);
      const privacy = {
        ...(preferences?.privacy ?? {}),
        fieldVisibility: {
          ...normalizeProfileFieldVisibility(
            preferences?.privacy as Record<string, unknown> | undefined,
          ),
          ...fieldVisibility,
        },
      };
      await getDatabase()
        .insert(userPreferences)
        .values({ userId: viewer.user.id, privacy })
        .onConflictDoUpdate({
          target: userPreferences.userId,
          set: { privacy, updatedAt: new Date() },
        });
    }
    const replaced = [
      profileInput.avatarMediaId !== undefined &&
      current?.avatarMediaId !== profileInput.avatarMediaId
        ? current?.avatarMediaId
        : null,
      profileInput.coverMediaId !== undefined &&
      current?.coverMediaId !== profileInput.coverMediaId
        ? current?.coverMediaId
        : null,
    ].filter((id): id is string => Boolean(id));
    if (replaced.length) await cleanupUnreferencedMedia(replaced);
    await recordProfileCompletionGrowth(viewer.user.id);
    return readProfile(viewer.user.id);
  });
}
