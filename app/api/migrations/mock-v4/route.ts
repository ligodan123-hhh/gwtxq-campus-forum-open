import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

import { and, eq, or } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import { isProductionRuntime } from "@/lib/runtime-config";
import { hashPassword } from "@/lib/server/auth/password";
import { getDatabase } from "@/lib/server/db/client";
import {
  activityMinuteBuckets,
  badgeShowcaseSlots,
  blocks,
  circleMembers,
  circles,
  commentMedia,
  comments,
  conversationMembers,
  conversations,
  drafts,
  follows,
  mediaAssets,
  messageMedia,
  messageMentions,
  messages,
  migrationJobs,
  notifications,
  postLikes,
  postMedia,
  posts,
  profiles,
  reviews,
  savedPosts,
  userBadges,
  userPreferences,
  users,
  workflowRecords,
} from "@/lib/server/db/schema";
import {
  assertImage,
  confirmObject,
  createUploadUrl,
  publicMediaUrl,
} from "@/lib/server/r2";
import { BADGE_DEFINITIONS } from "@/lib/badges";
import { syncBadgeDefinitions } from "@/lib/server/badge-engine";
import { ensureDirectConversation } from "@/lib/server/direct-conversation-service";

type AnyRecord = Record<string, unknown>;
const stateSchema = z.object({
  action: z.literal("state"),
  fingerprint: z.string().min(16),
  users: z.array(z.record(z.string(), z.unknown())).default([]),
  state: z.record(z.string(), z.unknown()),
});
const prepareMediaSchema = z.object({
  action: z.literal("prepareMedia"),
  legacyId: z.string(),
  ownerLegacyId: z.string(),
  mimeType: z.enum(["image/jpeg", "image/png", "image/webp", "image/gif"]),
  byteSize: z.number().int().positive(),
  purpose: z.enum(["post", "comment", "message", "avatar", "cover"]),
  extension: z.enum(["jpg", "jpeg", "png", "webp", "gif"]),
  postRefs: z
    .array(
      z.object({
        legacyId: z.string(),
        position: z.number().int().min(0).max(8),
      }),
    )
    .default([]),
  refs: z
    .array(
      z.object({
        kind: z.enum(["post", "comment", "message"]),
        legacyId: z.string(),
        position: z.number().int().min(0).max(8).default(0),
      }),
    )
    .default([]),
});
const completeMediaSchema = z.object({
  action: z.literal("completeMedia"),
  legacyId: z.string(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
});
const schema = z.discriminatedUnion("action", [
  stateSchema,
  prepareMediaSchema,
  completeMediaSchema,
]);

function record(value: unknown): AnyRecord {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as AnyRecord)
    : {};
}
function array(value: unknown): AnyRecord[] {
  return Array.isArray(value)
    ? value.filter((item): item is AnyRecord =>
        Boolean(item && typeof item === "object"),
      )
    : [];
}
function stringArray(value: unknown) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}
function text(value: unknown, fallback = "") {
  return typeof value === "string" ? value : fallback;
}
function bool(value: unknown) {
  return value === true;
}
function gender(value: unknown): "male" | "female" | "other" | "unspecified" {
  return value === "男" || value === "male"
    ? "male"
    : value === "女" || value === "female"
      ? "female"
      : value === "其他" || value === "other"
        ? "other"
        : "unspecified";
}
function date(value: unknown, fallback = new Date()) {
  const parsed = typeof value === "string" ? new Date(value) : fallback;
  return Number.isNaN(parsed.getTime()) ? fallback : parsed;
}
function workflowStatus(
  value: unknown,
): typeof workflowRecords.$inferInsert.status {
  const status = text(value);
  if (["completed", "已完成", "已归还", "已找回"].includes(status))
    return "completed";
  if (
    ["awaiting_confirmation", "handoff_pending", "seller_confirmed"].includes(
      status,
    )
  )
    return "awaiting_confirmation";
  if (["active", "in_progress", "accepted", "reserved"].includes(status))
    return "active";
  if (["cancelled", "rejected", "已取消", "已关闭"].includes(status))
    return "cancelled";
  return "pending";
}
function postType(item: AnyRecord): typeof posts.$inferInsert.type {
  const feature = text(item.featureType);
  if (
    ["market", "errand", "skills", "buddy", "lost", "treehole"].includes(
      feature,
    )
  )
    return feature as typeof posts.$inferInsert.type;
  if (text(item.kind) === "market") return "market";
  if (text(item.kind) === "treehole") return "treehole";
  return item.sourceType === "circle" ? "circle" : "daily";
}

function requireMigrationSecret(request: Request) {
  const expected = process.env.MIGRATION_SECRET;
  const actual = request.headers.get("x-migration-secret") ?? "";
  if (!expected || expected.length < 32)
    throw new ApiError(503, "migration_unavailable", "迁移密钥尚未安全配置。");
  const a = Buffer.from(expected);
  const b = Buffer.from(actual);
  if (a.length !== b.length || !timingSafeEqual(a, b))
    throw new ApiError(403, "forbidden", "迁移密钥不正确。");
}

async function findUserId(legacyId: string) {
  const [row] = await getDatabase()
    .select({ id: users.id })
    .from(users)
    .where(eq(users.legacyId, legacyId))
    .limit(1);
  return row?.id ?? null;
}

async function importState(input: z.infer<typeof stateSchema>) {
  const db = getDatabase();
  const [existingJob] = await db
    .select()
    .from(migrationJobs)
    .where(eq(migrationJobs.sourceFingerprint, input.fingerprint))
    .limit(1);
  if (existingJob?.status === "completed")
    return { ...record(existingJob.summary), repeated: true };
  const [job] = existingJob
    ? [existingJob]
    : await db
        .insert(migrationJobs)
        .values({
          source: "browser-mock-v4",
          sourceFingerprint: input.fingerprint,
          status: "running",
        })
        .returning();
  const report = {
    users: 0,
    posts: 0,
    comments: 0,
    likes: 0,
    saves: 0,
    circles: 0,
    conversations: 0,
    messages: 0,
    workflows: 0,
    notifications: 0,
    badges: 0,
    preferences: 0,
    drafts: 0,
    relationships: 0,
    reviews: 0,
    activity: 0,
    mediaPending: 0,
    skipped: [] as string[],
  };
  const state = record(input.state);
  const viewerStates = record(state.viewerStateByUser);
  const userCandidates = new Map<string, AnyRecord>();
  input.users.forEach((item) => {
    const id = text(item.id);
    if (id) userCandidates.set(id, item);
  });
  Object.entries(viewerStates).forEach(([id, value]) => {
    if (!userCandidates.has(id))
      userCandidates.set(id, { id, profile: record(value).profile });
  });

  const userMap = new Map<string, string>();
  for (const [legacyId, localUser] of userCandidates) {
    const localProfile = record(localUser.profile);
    const handle =
      text(localUser.handle, text(localProfile.handle, legacyId))
        .replace(/^@/, "")
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, "-")
        .slice(0, 24) || `legacy-${legacyId.slice(-8)}`;
    const email = text(
      localUser.email,
      `${handle}@imported.local`,
    ).toLowerCase();
    let [existing] = await db
      .select()
      .from(users)
      .where(
        or(
          eq(users.legacyId, legacyId),
          eq(users.email, email),
          eq(users.handle, handle),
        ),
      )
      .limit(1);
    if (!existing) {
      try {
        [existing] = await db
          .insert(users)
          .values({
            legacyId,
            email,
            handle,
            passwordHash: await hashPassword(
              ["u-lin", "u-chen", "u-wu", "u-wang", "u-li"].includes(legacyId)
                ? "12345678"
                : randomBytes(24).toString("base64url"),
            ),
            emailVerified: bool(localUser.emailVerified),
            campusEmailVerified: bool(localUser.campusEmailVerified),
            requiresPasswordReset: ![
              "u-lin",
              "u-chen",
              "u-wu",
              "u-wang",
              "u-li",
            ].includes(legacyId),
          })
          .returning();
      } catch {
        report.skipped.push(`用户 ${legacyId} 与已有邮箱或用户名冲突`);
        continue;
      }
    }
    userMap.set(legacyId, existing.id);
    await db
      .insert(profiles)
      .values({
        userId: existing.id,
        nickname: text(localProfile.nickname, text(localUser.name, "同学")),
        initials: text(
          localProfile.initials,
          text(localProfile.nickname, "同").slice(0, 1),
        ),
        bio: text(localProfile.bio),
        college: text(localProfile.college),
        year: text(localProfile.year),
        major: text(localProfile.major) || null,
        gender: gender(localProfile.gender),
        hometown: text(localProfile.hometown) || null,
        mbti: text(localProfile.mbti) || null,
        interests: stringArray(
          localProfile.campusInterests ?? localProfile.interests,
        ),
        canHelp: stringArray(localProfile.canHelp),
        currentStatus: text(localProfile.currentStatus) || null,
      })
      .onConflictDoUpdate({
        target: profiles.userId,
        set: {
          nickname: text(localProfile.nickname, "同学"),
          initials: text(localProfile.initials, "同"),
          bio: text(localProfile.bio),
          college: text(localProfile.college),
          year: text(localProfile.year),
          major: text(localProfile.major) || null,
          gender: gender(localProfile.gender),
          updatedAt: new Date(),
        },
      });
    const viewer = record(viewerStates[legacyId]);
    const feedPreferences = record(viewer.feedPreferences);
    const privacy = record(localProfile.privacySettings) as Record<
      string,
      boolean | string
    >;
    await db
      .insert(userPreferences)
      .values({
        userId: existing.id,
        theme: text(viewer.theme) === "night" ? "night" : "sunrise",
        feedLayout:
          text(viewer.layout) === "compact" ? "compact" : "comfortable",
        privacy,
        mutedSources: stringArray(feedPreferences.mutedSourceSlugs),
        mutedTypes: stringArray(feedPreferences.mutedContentTypes),
      })
      .onConflictDoUpdate({
        target: userPreferences.userId,
        set: {
          theme: text(viewer.theme) === "night" ? "night" : "sunrise",
          feedLayout:
            text(viewer.layout) === "compact" ? "compact" : "comfortable",
          privacy,
          mutedSources: stringArray(feedPreferences.mutedSourceSlugs),
          mutedTypes: stringArray(feedPreferences.mutedContentTypes),
          updatedAt: new Date(),
        },
      });
    report.preferences += 1;
    report.users += 1;
  }

  const circleMap = new Map<string, string>();
  for (const item of array(state.createdCircles)) {
    const slug = text(item.slug);
    const ownerId = userMap.get(text(item.ownerId)) ?? null;
    if (!slug) {
      report.skipped.push("圈子缺少 slug，无法导入");
      continue;
    }
    let [existing] = await db
      .select()
      .from(circles)
      .where(or(eq(circles.legacyId, slug), eq(circles.slug, slug)))
      .limit(1);
    if (!existing)
      [existing] = await db
        .insert(circles)
        .values({
          legacyId: slug,
          slug,
          name: text(item.name, "未命名圈子"),
          description: text(item.description),
          ownerId,
          category: text(item.category, "校园生活"),
          official: bool(item.isOfficial),
          visibility:
            text(item.visibility) === "private" ? "private" : "public",
          auditStatus: ["pending", "approved", "rejected", "hidden"].includes(
            text(item.auditStatus),
          )
            ? (text(
                item.auditStatus,
              ) as typeof circles.$inferInsert.auditStatus)
            : "approved",
          createdAt: date(item.createdAt),
        })
        .returning();
    circleMap.set(slug, existing.id);
    report.circles += 1;
  }
  const existingCircles = await db
    .select({ id: circles.id, slug: circles.slug })
    .from(circles);
  existingCircles.forEach((item) => circleMap.set(item.slug, item.id));
  for (const [legacyUserId, value] of Object.entries(viewerStates)) {
    const userId = userMap.get(legacyUserId);
    if (!userId) continue;
    for (const slug of stringArray(record(value).joinedCircleSlugs)) {
      const circleId = circleMap.get(slug);
      if (circleId)
        await db
          .insert(circleMembers)
          .values({ circleId, userId })
          .onConflictDoNothing();
      else
        report.skipped.push(`用户 ${legacyUserId} 加入的圈子 ${slug} 不存在`);
    }
  }

  const postMap = new Map<string, string>();
  const localPosts = [...array(state.myPosts), ...array(state.functionPosts)];
  for (const item of localPosts) {
    const legacyId = text(item.detailId, text(item.id));
    const authorId =
      userMap.get(text(item.authorId)) ??
      (await findUserId(text(item.authorId)));
    if (!legacyId || !authorId) {
      report.skipped.push(`帖子 ${legacyId || "未知"} 缺少作者映射`);
      continue;
    }
    let [existing] = await db
      .select()
      .from(posts)
      .where(eq(posts.legacyId, legacyId))
      .limit(1);
    if (!existing)
      [existing] = await db
        .insert(posts)
        .values({
          legacyId,
          authorId,
          circleId: circleMap.get(text(item.sourceSlug)) ?? null,
          type: postType(item),
          title: text(item.title, "未命名内容"),
          summary: text(item.excerpt),
          body: text(item.content, text(item.excerpt)),
          tags: Array.isArray(item.tags) ? item.tags.map(String) : [],
          featureData: record(
            item.functionData,
          ) as typeof posts.$inferInsert.featureData,
          status: text(item.status, "active"),
          anonymous: bool(item.anonymous),
          auditStatus: ["pending", "approved", "rejected", "hidden"].includes(
            text(item.auditStatus),
          )
            ? (text(item.auditStatus) as typeof posts.$inferInsert.auditStatus)
            : "approved",
          createdAt: item.createdAtIso
            ? new Date(text(item.createdAtIso))
            : new Date(),
        })
        .returning();
    postMap.set(legacyId, existing.id);
    report.posts += 1;
  }

  const localComments = array(state.myComments);
  const commentMap = new Map<string, string>();
  for (const item of localComments) {
    const legacyId = text(item.id);
    const postId = postMap.get(text(item.postId));
    const authorId = userMap.get(text(item.authorId));
    if (!legacyId || !postId || !authorId) {
      report.skipped.push(`评论 ${legacyId || "未知"} 缺少关联记录`);
      continue;
    }
    let [existing] = await db
      .select()
      .from(comments)
      .where(eq(comments.legacyId, legacyId))
      .limit(1);
    if (!existing)
      [existing] = await db
        .insert(comments)
        .values({
          legacyId,
          postId,
          authorId,
          body: text(item.text),
          replyToUserId: userMap.get(text(item.replyToUserId)) ?? null,
          deletedAt: stringArray(state.deletedCommentIds).includes(legacyId)
            ? new Date()
            : null,
          createdAt: date(item.createdAt),
        })
        .returning();
    commentMap.set(legacyId, existing.id);
    report.comments += 1;
  }
  for (const item of localComments) {
    const id = commentMap.get(text(item.id));
    const parentId = commentMap.get(text(item.parentId));
    if (id && parentId)
      await db.update(comments).set({ parentId }).where(eq(comments.id, id));
  }

  for (const [legacyUserId, value] of Object.entries(viewerStates)) {
    const userId = userMap.get(legacyUserId);
    if (!userId) continue;
    const viewer = record(value);
    for (const legacyPostId of Array.isArray(viewer.likedPostIds)
      ? viewer.likedPostIds.map(String)
      : []) {
      const postId = postMap.get(legacyPostId);
      if (postId) {
        await db
          .insert(postLikes)
          .values({ postId, userId })
          .onConflictDoNothing();
        report.likes += 1;
      }
    }
    for (const legacyPostId of Array.isArray(viewer.savedPostIds)
      ? viewer.savedPostIds.map(String)
      : []) {
      const postId = postMap.get(legacyPostId);
      if (postId) {
        await db
          .insert(savedPosts)
          .values({ postId, userId })
          .onConflictDoNothing();
        report.saves += 1;
      }
    }
    for (const targetLegacyId of stringArray(viewer.followingIds)) {
      const followedId = userMap.get(targetLegacyId);
      if (followedId && followedId !== userId) {
        await db
          .insert(follows)
          .values({ followerId: userId, followedId })
          .onConflictDoNothing();
        report.relationships += 1;
      }
    }
    for (const targetLegacyId of stringArray(viewer.blockedUserIds)) {
      const blockedId = userMap.get(targetLegacyId);
      if (blockedId && blockedId !== userId) {
        await db
          .insert(blocks)
          .values({ blockerId: userId, blockedId })
          .onConflictDoNothing();
        report.relationships += 1;
      }
    }
    for (const item of array(viewer.drafts)) {
      const legacyId = text(item.id);
      if (!legacyId) {
        report.skipped.push(`用户 ${legacyUserId} 有一条草稿缺少 ID`);
        continue;
      }
      await db
        .insert(drafts)
        .values({
          legacyId,
          userId,
          type: postType(item),
          payload: item,
          createdAt: date(item.createdAt),
          updatedAt: date(item.updatedAt),
        })
        .onConflictDoUpdate({
          target: drafts.legacyId,
          set: { payload: item, updatedAt: date(item.updatedAt) },
        });
      report.drafts += 1;
    }
  }

  const conversationCandidates = new Map<
    string,
    { item: AnyRecord; viewerLegacyId: string }
  >();
  for (const [viewerLegacyId, value] of Object.entries(viewerStates)) {
    for (const item of array(record(value).conversations)) {
      const legacyId = text(item.id);
      if (
        legacyId &&
        (!conversationCandidates.has(legacyId) ||
          array(item.messages).length >
            array(conversationCandidates.get(legacyId)?.item.messages).length)
      )
        conversationCandidates.set(legacyId, { item, viewerLegacyId });
    }
  }
  const conversationMap = new Map<string, string>();
  const messageMap = new Map<string, string>();
  for (const [legacyId, candidate] of conversationCandidates) {
    const item = candidate.item;
    const participantLegacyIds = [
      ...new Set(
        [
          ...stringArray(item.participantIds),
          candidate.viewerLegacyId,
          text(item.targetId),
        ].filter(Boolean),
      ),
    ];
    const participantIds = participantLegacyIds
      .map((id) => userMap.get(id))
      .filter((id): id is string => Boolean(id));
    if (participantIds.length < 2) {
      report.skipped.push(`会话 ${legacyId} 缺少参与者映射`);
      continue;
    }
    const isGroup = text(item.tab) === "group";
    if (!isGroup && participantIds.length !== 2) {
      report.skipped.push(`私聊 ${legacyId} 的参与者数量不是 2`);
      continue;
    }
    let conversation: typeof conversations.$inferSelect | undefined;
    if (isGroup) {
      [conversation] = await db
        .select()
        .from(conversations)
        .where(eq(conversations.legacyId, legacyId))
        .limit(1);
      if (!conversation)
        [conversation] = await db
          .insert(conversations)
          .values({
            legacyId,
            type: "group",
            title: text(item.name, "群聊"),
          })
          .returning();
    } else {
      conversation = await ensureDirectConversation({
        userA: participantIds[0],
        userB: participantIds[1],
        requestStatus: "accepted",
        reopenForUserIds: participantIds,
      });
    }
    if (!conversation) {
      report.skipped.push(`会话 ${legacyId} 创建失败`);
      continue;
    }
    conversationMap.set(legacyId, conversation.id);
    for (const userId of participantIds)
      await db
        .insert(conversationMembers)
        .values({
          conversationId: conversation.id,
          userId,
          pinned: bool(item.pinned),
          muted: bool(item.muted),
        })
        .onConflictDoNothing();
    for (const message of array(item.messages)) {
      const messageLegacyId = text(message.id);
      const senderLegacyId =
        text(message.senderId) ||
        (text(message.from) === "me"
          ? candidate.viewerLegacyId
          : text(item.targetId));
      const senderId = userMap.get(senderLegacyId);
      if (!messageLegacyId || !senderId) {
        report.skipped.push(`会话 ${legacyId} 中有消息缺少发送者映射`);
        continue;
      }
      let [existing] = await db
        .select()
        .from(messages)
        .where(eq(messages.legacyId, messageLegacyId))
        .limit(1);
      if (!existing)
        [existing] = await db
          .insert(messages)
          .values({
            legacyId: messageLegacyId,
            conversationId: conversation.id,
            senderId,
            body: text(message.text),
            auditStatus: "approved",
            createdAt: date(message.createdAtIso),
          })
          .returning();
      messageMap.set(messageLegacyId, existing.id);
      report.messages += 1;
    }
    for (const message of array(item.messages)) {
      const messageId = messageMap.get(text(message.id));
      const replyId = messageMap.get(text(message.replyToMessageId));
      if (messageId && replyId)
        await db
          .update(messages)
          .set({ replyToMessageId: replyId })
          .where(eq(messages.id, messageId));
    }
    report.conversations += 1;
  }
  for (const [viewerLegacyId, value] of Object.entries(viewerStates)) {
    const userId = userMap.get(viewerLegacyId);
    if (!userId) continue;
    for (const item of array(record(value).conversations)) {
      const conversationId = conversationMap.get(text(item.id));
      if (!conversationId) continue;
      const localMessages = array(item.messages);
      const unread = Math.max(0, Number(item.unread) || 0);
      const readIndex = localMessages.length - unread - 1;
      const lastReadMessageId =
        readIndex >= 0
          ? (messageMap.get(text(localMessages[readIndex]?.id)) ?? null)
          : null;
      if (lastReadMessageId)
        await db
          .update(conversationMembers)
          .set({
            lastReadMessageId,
            pinned: bool(item.pinned),
            muted: bool(item.muted),
          })
          .where(
            and(
              eq(conversationMembers.conversationId, conversationId),
              eq(conversationMembers.userId, userId),
            ),
          );
    }
  }

  const workflowSources = [
    ...array(state.pendingTransactions).map((item) => ({
      item,
      entityType: "market-legacy",
      postLegacyId: text(item.productId),
      ownerLegacyId: text(item.sellerId),
      participantLegacyId: text(item.buyerId),
    })),
    ...array(state.errandAssignments).map((item) => ({
      item,
      entityType: "errand",
      postLegacyId: text(item.taskId),
      ownerLegacyId: text(item.publisherId),
      participantLegacyId: text(item.runnerId),
    })),
    ...array(state.lostFoundCases).map((item) => ({
      item,
      entityType: "lost",
      postLegacyId: text(item.postId),
      ownerLegacyId: text(item.publisherId),
      participantLegacyId: text(item.participantId),
    })),
  ];
  for (const source of workflowSources) {
    const legacyId =
      text(source.item.id) ||
      `${source.entityType}:${source.postLegacyId}:${source.participantLegacyId}`;
    const entityId = postMap.get(source.postLegacyId);
    const ownerId = userMap.get(source.ownerLegacyId);
    const participantId = userMap.get(source.participantLegacyId) ?? null;
    if (!entityId || !ownerId) {
      report.skipped.push(`流程 ${legacyId} 缺少帖子或用户映射`);
      continue;
    }
    await db
      .insert(workflowRecords)
      .values({
        legacyId,
        entityType: source.entityType,
        entityId,
        ownerId,
        participantId,
        status: workflowStatus(source.item.status),
        payload: source.item,
        createdAt: date(source.item.createdAt),
        updatedAt: date(source.item.updatedAt),
      })
      .onConflictDoUpdate({
        target: workflowRecords.legacyId,
        set: {
          status: workflowStatus(source.item.status),
          payload: source.item,
          updatedAt: date(source.item.updatedAt),
        },
      });
    report.workflows += 1;
  }

  for (const item of array(state.notifications)) {
    const recipientId =
      userMap.get(text(item.recipientId)) ??
      userMap.get(text(record(state.profile).id));
    if (!recipientId) {
      report.skipped.push(`通知 ${text(item.id, "未知")} 缺少收件人映射`);
      continue;
    }
    const legacyPostId = text(item.postId);
    const entityId = postMap.get(legacyPostId) ?? (legacyPostId || null);
    await db
      .insert(notifications)
      .values({
        recipientId,
        actorId: userMap.get(text(item.actorId)) ?? null,
        category: text(item.category, "system"),
        eventKey: text(
          item.eventKey,
          `legacy:${text(item.id, crypto.randomUUID())}`,
        ),
        entityType: entityId ? "post" : null,
        entityId,
        title: `${text(item.actorName, "系统")}${text(item.action)}`,
        body: text(
          item.commentText,
          text(item.replyText, text(item.postTitle)),
        ),
        readAt: bool(item.read) ? new Date() : null,
        createdAt: date(item.createdAtIso),
      })
      .onConflictDoNothing();
    report.notifications += 1;
  }

  await syncBadgeDefinitions(db);
  for (const item of array(state.userBadges)) {
    const userId = userMap.get(text(item.userId));
    const badgeId = text(item.badgeId);
    if (
      !userId ||
      !BADGE_DEFINITIONS.some((definition) => definition.id === badgeId)
    ) {
      report.skipped.push(`徽章 ${badgeId || "未知"} 缺少用户或定义映射`);
      continue;
    }
    await db
      .insert(userBadges)
      .values({
        userId,
        badgeId,
        level: text(item.status) === "revoked" ? 0 : 1,
        progress: 1,
        visible: item.visible !== false,
        primary: false,
        awardedAt: date(item.awardedAt),
      })
      .onConflictDoUpdate({
        target: [userBadges.userId, userBadges.badgeId],
        set: { visible: item.visible !== false, updatedAt: new Date() },
      });
    if (bool(item.isPrimary))
      await db
        .insert(badgeShowcaseSlots)
        .values({ userId, slot: 1, badgeId })
        .onConflictDoNothing();
    report.badges += 1;
  }

  for (const [legacyUserId, value] of Object.entries(
    record(state.activityByUser),
  )) {
    const userId = userMap.get(legacyUserId);
    const activity = record(value);
    if (!userId) continue;
    const days = stringArray(activity.activeDays);
    const seconds = Math.max(0, Number(activity.activeSeconds) || 0);
    for (let index = 0; index < days.length; index += 1) {
      const minute = date(`${days[index]}T12:00:00.000Z`);
      await db
        .insert(activityMinuteBuckets)
        .values({ userId, minute, activeSeconds: index === 0 ? seconds : 0 })
        .onConflictDoUpdate({
          target: [activityMinuteBuckets.userId, activityMinuteBuckets.minute],
          set: { activeSeconds: index === 0 ? seconds : 0 },
        });
      report.activity += 1;
    }
  }

  for (const item of [
    ...array(state.workflowReviews),
    ...array(state.marketReviews),
  ]) {
    const postLegacyId = text(item.postId, text(item.productId));
    const entityId = postMap.get(postLegacyId);
    const reviewerId = userMap.get(text(item.reviewerId));
    const workflow = workflowSources.find(
      (source) => source.postLegacyId === postLegacyId,
    );
    const revieweeId =
      userMap.get(text(item.revieweeId)) ??
      (workflow ? userMap.get(workflow.ownerLegacyId) : undefined);
    if (!entityId || !reviewerId || !revieweeId) {
      report.skipped.push(
        `评价 ${text(item.id, postLegacyId || "未知")} 缺少关联映射`,
      );
      continue;
    }
    const rating = Math.min(5, Math.max(1, Number(item.rating) || 5));
    const legacyId = text(
      item.id,
      `review:${postLegacyId}:${text(item.reviewerId)}`,
    );
    await db
      .insert(reviews)
      .values({
        legacyId,
        entityType: text(item.featureType, "market"),
        entityId,
        reviewerId,
        revieweeId,
        rating,
        body: text(item.comment),
        auditStatus: ["pending", "approved", "rejected", "hidden"].includes(
          text(item.auditStatus),
        )
          ? (text(item.auditStatus) as typeof reviews.$inferInsert.auditStatus)
          : "approved",
        createdAt: date(item.createdAt),
      })
      .onConflictDoNothing();
    report.reviews += 1;
  }

  if (array(state.reportRecords).length)
    report.skipped.push(
      `${array(state.reportRecords).length} 条旧举报/反馈未导入：V5 尚未建立审核后台数据表`,
    );
  report.mediaPending = Object.keys(record(state.mediaAssets)).length;
  const status = report.skipped.length ? "partial" : "completed";
  if (job)
    await db
      .update(migrationJobs)
      .set({ status, summary: report, completedAt: new Date() })
      .where(eq(migrationJobs.id, job.id));
  return report;
}

export async function POST(request: Request) {
  return withApi(async () => {
    if (isProductionRuntime()) {
      throw new ApiError(404, "not_found", "接口不存在。");
    }
    requireMigrationSecret(request);
    const input = schema.parse(await request.json());
    if (input.action === "state") return importState(input);
    const db = getDatabase();
    if (input.action === "prepareMedia") {
      assertImage(input.mimeType, input.byteSize);
      const ownerId = await findUserId(input.ownerLegacyId);
      if (!ownerId)
        throw new ApiError(400, "missing_owner", "媒体所属用户尚未导入。");
      const [existing] = await db
        .select()
        .from(mediaAssets)
        .where(eq(mediaAssets.legacyId, input.legacyId))
        .limit(1);
      const id = existing?.id ?? crypto.randomUUID();
      const objectKey =
        existing?.objectKey ??
        `${ownerId}/legacy/${createHash("sha256").update(input.legacyId).digest("hex").slice(0, 24)}.${input.extension}`;
      if (!existing)
        await db.insert(mediaAssets).values({
          id,
          legacyId: input.legacyId,
          ownerId,
          objectKey,
          purpose: input.purpose,
          mimeType: input.mimeType,
          byteSize: input.byteSize,
        });
      const refs = [
        ...input.refs,
        ...input.postRefs.map((ref) => ({ ...ref, kind: "post" as const })),
      ];
      const missingRefs: string[] = [];
      for (const ref of refs) {
        if (ref.kind === "post") {
          const [post] = await db
            .select({ id: posts.id })
            .from(posts)
            .where(eq(posts.legacyId, ref.legacyId))
            .limit(1);
          if (post)
            await db
              .insert(postMedia)
              .values({ postId: post.id, mediaId: id, position: ref.position })
              .onConflictDoNothing();
          else missingRefs.push(`${ref.kind}:${ref.legacyId}`);
        } else if (ref.kind === "comment") {
          const [comment] = await db
            .select({ id: comments.id })
            .from(comments)
            .where(eq(comments.legacyId, ref.legacyId))
            .limit(1);
          if (comment)
            await db
              .insert(commentMedia)
              .values({ commentId: comment.id, mediaId: id })
              .onConflictDoNothing();
          else missingRefs.push(`${ref.kind}:${ref.legacyId}`);
        } else {
          const [message] = await db
            .select({ id: messages.id })
            .from(messages)
            .where(eq(messages.legacyId, ref.legacyId))
            .limit(1);
          if (message)
            await db
              .insert(messageMedia)
              .values({
                messageId: message.id,
                mediaId: id,
                position: ref.position,
              })
              .onConflictDoNothing();
          else missingRefs.push(`${ref.kind}:${ref.legacyId}`);
        }
      }
      if (existing?.status === "ready")
        return { mediaId: existing.id, completed: true, missingRefs };
      return {
        mediaId: id,
        uploadUrl: await createUploadUrl(objectKey, input.mimeType),
        completed: false,
        missingRefs,
      };
    }
    const [asset] = await db
      .select()
      .from(mediaAssets)
      .where(eq(mediaAssets.legacyId, input.legacyId))
      .limit(1);
    if (!asset) throw new ApiError(404, "not_found", "媒体迁移记录不存在。");
    await confirmObject(asset.objectKey);
    await db
      .update(mediaAssets)
      .set({
        status: "ready",
        auditStatus: "approved",
        width: input.width,
        height: input.height,
        publicUrl: publicMediaUrl(asset.objectKey),
        updatedAt: new Date(),
      })
      .where(eq(mediaAssets.id, asset.id));
    if (asset.purpose === "avatar")
      await db
        .update(profiles)
        .set({ avatarMediaId: asset.id, updatedAt: new Date() })
        .where(eq(profiles.userId, asset.ownerId));
    if (asset.purpose === "cover")
      await db
        .update(profiles)
        .set({ coverMediaId: asset.id, updatedAt: new Date() })
        .where(eq(profiles.userId, asset.ownerId));
    return { mediaId: asset.id, completed: true };
  });
}
