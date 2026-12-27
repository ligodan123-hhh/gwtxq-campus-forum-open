import { and, eq, inArray, sql } from "drizzle-orm";

import { publicMediaVariantSpecs } from "@/lib/media-variants";
import { ApiError } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import {
  circles,
  commentMedia,
  drafts,
  mediaAssets,
  messageMedia,
  platformAuditLogs,
  postMedia,
  profiles,
  staffAccounts,
  users,
} from "@/lib/server/db/schema";
import { deleteMediaAssetSafely } from "@/lib/server/media-lifecycle";

export type TestAccountCleanupImpact = {
  userId: string;
  label: string;
  counts: {
    users: number;
    profiles: number;
    posts: number;
    comments: number;
    notifications: number;
    sessions: number;
    likesAndBookmarks: number;
    follows: number;
    blocks: number;
    interactions: number;
    relationships: number;
    conversations: number;
    messages: number;
    mediaSources: number;
    mediaDerivatives: number;
    privateVerificationMedia: number;
    circlesOwned: number;
    circleMemberships: number;
    verificationRecords: number;
    growthContributions: number;
    badges: number;
    growthAndBadges: number;
    reportsAndGovernance: number;
  };
  blockers: Array<{ key: string; label: string; count: number }>;
};

function rowsFrom<T>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];
  if (result && typeof result === "object" && "rows" in result) {
    const rows = (result as { rows?: unknown }).rows;
    if (Array.isArray(rows)) return rows as T[];
  }
  return [];
}

function number(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export async function getTestAccountCleanupImpact(
  userId: string,
  selectedUserIds: string[] = [userId],
): Promise<TestAccountCleanupImpact> {
  const db = getDatabase();
  const selectedIds = [...new Set(selectedUserIds)];
  const selectedIdList = sql.join(
    selectedIds.map((selectedId) => sql`${selectedId}::uuid`),
    sql`, `,
  );
  const [user] = await db
    .select({ id: users.id, email: users.email, handle: users.handle })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!user) throw new ApiError(404, "user_not_found", "所选用户不存在或已被清理。" );
  const [row] = rowsFrom<Record<string, string>>(
    await db.execute(sql`
      select
        (select count(*) from profiles where user_id = ${userId}::uuid)::text as profiles,
        (select count(*) from posts where author_id = ${userId}::uuid)::text as posts,
        (select count(*) from comments where author_id = ${userId}::uuid)::text as comments,
        (select count(*) from notifications where recipient_id = ${userId}::uuid or actor_id = ${userId}::uuid)::text as notifications,
        (select count(*) from sessions where user_id = ${userId}::uuid)::text as sessions,
        ((select count(*) from post_likes where user_id = ${userId}::uuid) +
         (select count(*) from comment_likes where user_id = ${userId}::uuid) +
         (select count(*) from saved_posts where user_id = ${userId}::uuid))::text as "likesAndBookmarks",
        (select count(*) from follows where follower_id = ${userId}::uuid or followed_id = ${userId}::uuid)::text as follows,
        (select count(*) from blocks where blocker_id = ${userId}::uuid or blocked_id = ${userId}::uuid)::text as blocks,
        ((select count(*) from post_likes where user_id = ${userId}::uuid) +
         (select count(*) from comment_likes where user_id = ${userId}::uuid) +
         (select count(*) from saved_posts where user_id = ${userId}::uuid) +
         (select count(*) from message_reactions where user_id = ${userId}::uuid))::text as interactions,
        ((select count(*) from follows where follower_id = ${userId}::uuid or followed_id = ${userId}::uuid) +
         (select count(*) from blocks where blocker_id = ${userId}::uuid or blocked_id = ${userId}::uuid))::text as relationships,
        (select count(*) from conversation_members where user_id = ${userId}::uuid)::text as conversations,
        (select count(*) from messages where sender_id = ${userId}::uuid)::text as messages,
        (select count(*) from circles where owner_id = ${userId}::uuid)::text as "circlesOwned",
        (select count(*) from circles c
          where c.owner_id = ${userId}::uuid
            and (
              exists (select 1 from circle_members cm where cm.circle_id = c.id and cm.user_id not in (${selectedIdList}))
              or exists (select 1 from posts p where p.circle_id = c.id and p.author_id not in (${selectedIdList}))
            ))::text as "sharedCircles",
        (select count(*) from circle_members where user_id = ${userId}::uuid)::text as "circleMemberships",
        ((select count(*) from verification_requests where user_id = ${userId}::uuid) +
         (select count(*) from identity_claims where user_id = ${userId}::uuid))::text as "verificationRecords",
        ((select count(*) from user_badges where user_id = ${userId}::uuid) +
         (select count(*) from badge_events where user_id = ${userId}::uuid) +
         (select count(*) from growth_events where user_id = ${userId}::uuid) +
         (select count(*) from growth_contribution_facts where user_id = ${userId}::uuid))::text as "growthAndBadges",
        ((select count(*) from growth_events where user_id = ${userId}::uuid) +
         (select count(*) from growth_contribution_facts where user_id = ${userId}::uuid))::text as "growthContributions",
        ((select count(*) from user_badges where user_id = ${userId}::uuid) +
         (select count(*) from badge_events where user_id = ${userId}::uuid))::text as badges,
        ((select count(*) from reports where reporter_id = ${userId}::uuid) +
         (select count(*) from moderation_cases where target_owner_id = ${userId}::uuid) +
         (select count(*) from moderation_actions where subject_user_id = ${userId}::uuid or created_by = ${userId}::uuid) +
         (select count(*) from platform_audit_logs where actor_id = ${userId}::uuid) +
         (select count(*) from moderation_audit_logs where actor_id = ${userId}::uuid) +
         (select count(*) from platform_policy_versions where created_by = ${userId}::uuid))::text as "reportsAndGovernance",
        (select count(*) from account_data_holds where user_id = ${userId}::uuid)::text as "dataHolds",
        (select count(*) from organizations where created_by = ${userId}::uuid)::text as organizations,
        ((select count(*) from commerce_orders where user_id = ${userId}::uuid) +
         (select count(*) from commerce_subscriptions where user_id = ${userId}::uuid) +
         (select count(*) from commerce_refunds where requested_by = ${userId}::uuid))::text as commerce,
        ((select count(*) from ad_campaigns where created_by = ${userId}::uuid) +
         (select count(*) from promotion_orders where created_by = ${userId}::uuid))::text as promotions
    `),
  );
  const media = await db
    .select({ objectKey: mediaAssets.objectKey, purpose: mediaAssets.purpose, status: mediaAssets.status })
    .from(mediaAssets)
    .where(eq(mediaAssets.ownerId, userId));
  const staff = await db
    .select({ id: staffAccounts.id })
    .from(staffAccounts)
    .where(eq(staffAccounts.legacyUserId, userId));
  const blockers = [
    { key: "media_cleanup_paused", label: "存在媒体，安全清理尚未恢复", count: media.length },
    { key: "staff_account", label: "关联后台账号", count: staff.length },
    { key: "shared_circle", label: "仍有其他成员或内容的圈子（需先移交）", count: number(row?.sharedCircles) },
    { key: "data_hold", label: "法律、审核或安全数据保留要求", count: number(row?.dataHolds) },
    { key: "organization", label: "历史组织主体", count: number(row?.organizations) },
    { key: "commerce", label: "订单或订阅记录", count: number(row?.commerce) },
    { key: "promotion", label: "广告或推广记录", count: number(row?.promotions) },
  ].filter((item) => item.count > 0);
  return {
    userId,
    label: `@${user.handle} · ${user.email}`,
    counts: {
      users: 1,
      profiles: number(row?.profiles),
      posts: number(row?.posts),
      comments: number(row?.comments),
      notifications: number(row?.notifications),
      sessions: number(row?.sessions),
      likesAndBookmarks: number(row?.likesAndBookmarks),
      follows: number(row?.follows),
      blocks: number(row?.blocks),
      interactions: number(row?.interactions),
      relationships: number(row?.relationships),
      conversations: number(row?.conversations),
      messages: number(row?.messages),
      mediaSources: media.length,
      mediaDerivatives: media.reduce(
        (total, item) => total + (item.status === "ready" ? publicMediaVariantSpecs(item.purpose).length : 0),
        0,
      ),
      privateVerificationMedia: media.filter((item) => item.objectKey.startsWith("private/verification/")).length,
      circlesOwned: number(row?.circlesOwned),
      circleMemberships: number(row?.circleMemberships),
      verificationRecords: number(row?.verificationRecords),
      growthContributions: number(row?.growthContributions),
      badges: number(row?.badges),
      growthAndBadges: number(row?.growthAndBadges),
      reportsAndGovernance: number(row?.reportsAndGovernance),
    },
    blockers,
  };
}

/**
 * Detaches every reference the target accounts control and deletes their media
 * objects. Used only when an operator explicitly passes mediaPolicy:"delete":
 * the default stays conservative (refuse to purge accounts that still own media)
 * because storage deletion is irreversible.
 */
async function detachAndDeleteOwnedMedia(userIds: string[]) {
  const db = getDatabase();
  const rows = await db
    .select({ id: mediaAssets.id })
    .from(mediaAssets)
    .where(inArray(mediaAssets.ownerId, userIds));
  if (!rows.length) return { deleted: 0, pending: 0 };
  const mediaIds = rows.map((item) => item.id);
  await db.transaction(async (tx) => {
    await tx.delete(postMedia).where(inArray(postMedia.mediaId, mediaIds));
    await tx.delete(commentMedia).where(inArray(commentMedia.mediaId, mediaIds));
    await tx.delete(messageMedia).where(inArray(messageMedia.mediaId, mediaIds));
    await tx
      .update(circles)
      .set({ avatarMediaId: null })
      .where(inArray(circles.avatarMediaId, mediaIds));
    await tx
      .update(profiles)
      .set({ avatarMediaId: null, coverMediaId: null })
      .where(inArray(profiles.userId, userIds));
    await tx
      .update(drafts)
      .set({ payload: sql`jsonb_set(${drafts.payload}, '{mediaIds}', '[]'::jsonb, true)` })
      .where(inArray(drafts.userId, userIds));
  });
  let deleted = 0;
  let pending = 0;
  for (const mediaId of mediaIds) {
    const outcome = await deleteMediaAssetSafely(mediaId);
    if (outcome.status === "deleted") deleted += 1;
    else pending += 1;
  }
  return { deleted, pending };
}

export async function purgeExplicitUserAccounts(input: {
  userIds: string[];
  actorStaffId: string;
  reason: string;
  idempotencyKey: string;
  mediaPolicy?: "keep" | "delete";
}) {
  const userIds = [...new Set(input.userIds)];
  const db = getDatabase();
  const replayKeys = userIds.map((userId) => `${input.idempotencyKey}:${userId}`);
  const replayRows = await db
    .select({ metadata: platformAuditLogs.metadata })
    .from(platformAuditLogs)
    .where(inArray(platformAuditLogs.idempotencyKey, replayKeys));
  if (replayRows.length === userIds.length) {
    if (replayRows.every((item) => item.metadata.result === "complete")) {
      return {
        selectedCount: userIds.length,
        purgedCount: userIds.length,
        deletedMediaObjects: Math.max(
          0,
          ...replayRows.map((item) => number(item.metadata.mediaObjectsDeleted)),
        ),
        sessionsRemaining: 0,
        mediaObjectsRemaining: 0,
        liveDatabaseResidue: 0,
        failedCount: 0,
        replayed: true,
        historicalBackupNotice: "历史加密备份仍按既定保留周期保存，本次仅清理当前在线数据库与媒体存储。",
      };
    }
    throw new ApiError(
      409,
      "account_media_cleanup_incomplete",
      "此前清理请求留下了待复核的媒体对象，请先根据审计记录完成运维复核。",
    );
  }
  const userIdList = sql.join(userIds.map((userId) => sql`${userId}::uuid`), sql`, `);
  const userIdTextList = sql.join(userIds.map((userId) => sql`${userId}`), sql`, `);
  const impacts = await Promise.all(
    userIds.map((userId) => getTestAccountCleanupImpact(userId, userIds)),
  );
  let remainingImpacts = impacts;
  if (impacts.some((impact) => impact.counts.mediaSources > 0)) {
    if (input.mediaPolicy !== "delete") {
      throw new ApiError(
        409,
        "account_media_cleanup_paused",
        "所选账号含有图片。请带 mediaPolicy:\"delete\" 一并删除它的图片后再永久删除账号；如要保留图片，请先走自助注销（保留内容）。",
      );
    }
    // The operator explicitly asked to remove the account together with its
    // images. Detach every reference the account controls, delete the objects,
    // then re-read the impact so the purge below still has a clean invariant.
    await detachAndDeleteOwnedMedia(userIds);
    remainingImpacts = await Promise.all(
      userIds.map((userId) => getTestAccountCleanupImpact(userId, userIds)),
    );
    if (remainingImpacts.some((impact) => impact.counts.mediaSources > 0)) {
      throw new ApiError(
        409,
        "account_media_cleanup_paused",
        "图片删除未完成（可能被其他账号引用）。请检查后再重试。",
      );
    }
  }
  const blocked = remainingImpacts.filter((impact) => impact.blockers.length > 0);
  if (blocked.length) {
    throw new ApiError(409, "account_purge_blocked", "所选账号存在法律保留、财务记录或共享资源等依赖，请先按提示处理后再永久删除。", {
      blockedUserIds: blocked.map((item) => item.userId),
    });
  }
  const conversationRows = rowsFrom<{ conversationId: string }>(
    await db.execute(sql`select conversation_id as "conversationId" from conversation_members where user_id in (${userIdList})`),
  );
  const auditRows = await db.transaction(async (tx) => {
    // Lock users before rechecking: a concurrent media insert must acquire a
    // foreign-key lock on the owner and cannot slip between this check and
    // the user deletion. No object-store call runs while these locks are held.
    await tx.execute(sql`select id from users where id in (${userIdList}) order by id for update`);
    const [newMedia] = await tx.select({ id: mediaAssets.id }).from(mediaAssets)
      .where(inArray(mediaAssets.ownerId, userIds)).limit(1);
    if (newMedia) throw new ApiError(409, "account_media_cleanup_paused", "所选账号含有媒体，安全清理恢复前无法永久删除。");
    await tx.execute(sql`delete from notifications where actor_id in (${userIdList})`);
    await tx.execute(sql`delete from registration_challenges where completed_user_id in (${userIdList})`);
    await tx.execute(sql`delete from account_deletion_requests where user_id in (${userIdList})`);
    await tx.execute(sql`delete from data_export_requests where user_id in (${userIdList})`);
    await tx.execute(sql`
      update platform_audit_logs
      set actor_id = null,
          metadata = metadata - 'email' - 'handle' - 'nickname' - 'displayName' - 'ip' - 'ipAddress'
      where actor_id in (${userIdList})
    `);
    await tx.execute(sql`
      update platform_audit_logs
      set metadata = metadata - 'email' - 'handle' - 'nickname' - 'displayName' - 'ip' - 'ipAddress'
      where target_type = 'user' and target_id in (${userIdTextList})
    `);
    await tx.execute(sql`
      update moderation_audit_logs
      set actor_id = null,
          detail = detail - 'email' - 'handle' - 'nickname' - 'displayName' - 'ip' - 'ipAddress'
      where actor_id in (${userIdList})
    `);
    await tx.execute(sql`
      update moderation_cases
      set target_owner_id = null,
          target_title = '已删除账号',
          snapshot = jsonb_build_object('accountDeleted', true)
      where target_owner_id in (${userIdList})
    `);
    await tx.execute(sql`
      update reports
      set target_title = '已删除账号',
          target_snapshot = jsonb_build_object('accountDeleted', true)
      where target_type = 'user' and target_id in (${userIdTextList})
    `);
    await tx.execute(sql`update moderation_actions set created_by = null where created_by in (${userIdList})`);
    await tx.execute(sql`update moderation_actions set subject_user_id = null where subject_user_id in (${userIdList})`);
    await tx.execute(sql`update platform_policy_versions set created_by = null where created_by in (${userIdList})`);
    await tx.execute(sql`
      delete from circles c
      where c.owner_id in (${userIdList})
        and not exists (
          select 1 from circle_members cm
          where cm.circle_id = c.id and cm.user_id not in (${userIdList})
        )
        and not exists (
          select 1 from posts p
          where p.circle_id = c.id and p.author_id not in (${userIdList})
        )
    `);
    await tx.delete(users).where(inArray(users.id, userIds));
    if (conversationRows.length) {
      const conversationIds = conversationRows.map((item) => item.conversationId);
      const conversationIdList = sql.join(conversationIds.map((id) => sql`${id}::uuid`), sql`, `);
      await tx.execute(sql`
        delete from conversations
        where id in (${conversationIdList})
          and not exists (select 1 from conversation_members where conversation_id = conversations.id)
          and not exists (select 1 from conversation_account_members where conversation_id = conversations.id)
      `);
    }
    return tx
      .insert(platformAuditLogs)
      .values(
        impacts.map((impact) => ({
          actorStaffId: input.actorStaffId,
          capability: "platform.admin",
          action: "user_account.permanent_delete",
          targetType: "user",
          targetId: impact.userId,
          idempotencyKey: `${input.idempotencyKey}:${impact.userId}`,
          reason: input.reason,
          metadata: {
            posts: impact.counts.posts,
            comments: impact.counts.comments,
            mediaSources: impact.counts.mediaSources,
            mediaDerivatives: impact.counts.mediaDerivatives,
            result: "database_purged_media_pending",
          },
        })),
      )
      .returning({ id: platformAuditLogs.id, targetId: platformAuditLogs.targetId });
  });
  const deletedObjects = 0;
  await Promise.all(
    auditRows.map((audit) =>
      db
        .update(platformAuditLogs)
        .set({
          metadata: {
            result: "complete",
            mediaObjectsDeleted: deletedObjects,
            mediaObjectsFailed: 0,
          },
        })
        .where(and(eq(platformAuditLogs.id, audit.id), eq(platformAuditLogs.targetId, audit.targetId))),
    ),
  );
  const [residue] = rowsFrom<Record<string, string>>(
    await db.execute(sql`
      select
        (select count(*) from users where id in (${userIdList}))::text as users,
        (select count(*) from profiles where user_id in (${userIdList}))::text as profiles,
        (select count(*) from sessions where user_id in (${userIdList}))::text as sessions,
        (select count(*) from posts where author_id in (${userIdList}))::text as posts,
        (select count(*) from comments where author_id in (${userIdList}))::text as comments,
        (select count(*) from media_assets where owner_id in (${userIdList}))::text as media,
        (select count(*) from verification_requests where user_id in (${userIdList}))::text as verifications,
        (select count(*) from user_badges where user_id in (${userIdList}))::text as badges,
        (select count(*) from growth_events where user_id in (${userIdList}))::text as growth
    `),
  );
  const sessionsRemaining = number(residue?.sessions);
  const liveDatabaseResidue = Object.values(residue ?? {}).reduce(
    (total, value) => total + number(value),
    0,
  );
  return {
    selectedCount: userIds.length,
    purgedCount: impacts.length,
    deletedMediaObjects: deletedObjects,
    sessionsRemaining,
    mediaObjectsRemaining: 0,
    liveDatabaseResidue,
    failedCount: 0,
    historicalBackupNotice: "历史加密备份仍按既定保留周期保存，本次仅清理当前在线数据库与媒体存储。",
  };
}
