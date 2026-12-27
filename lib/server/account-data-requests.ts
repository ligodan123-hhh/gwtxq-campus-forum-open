import { randomBytes } from "node:crypto";

import { and, desc, eq, gt, inArray, isNull, lte, or, sql } from "drizzle-orm";

import { ApiError } from "@/lib/server/api-response";
import { hashPassword } from "@/lib/server/auth/password";
import { getDatabase } from "@/lib/server/db/client";
import {
  accountBlocks,
  accountDataHolds,
  accountDeletionRequests,
  accountFollows,
  badgeEvents,
  circleMembers,
  comments,
  commentSubmissionRequests,
  commentMedia,
  communityAccounts,
  circles,
  contactPreferences,
  conversationMembers,
  dataExportRequests,
  drafts,
  follows,
  blocks,
  growthEvents,
  identityClaims,
  mediaAssets,
  messageMedia,
  messages,
  moderationCases,
  notifications,
  platformAuditLogs,
  postMedia,
  posts,
  profilePrivateDetails,
  profiles,
  sessions,
  userBadges,
  userGrowthSummaries,
  userMissionProgress,
  userPreferences,
  users,
  verificationEvidence,
  chsiVerificationCredentials,
  verificationRequests,
  workflowRecords,
} from "@/lib/server/db/schema";
import {
  decryptPrivateProfile,
  emptyPrivateProfilePayload,
} from "@/lib/server/profile-private-data";
import { deliverSecurityNotification } from "@/lib/server/email-delivery";
import { enqueueContentReconciliation } from "@/lib/server/content-reconciliation";

const DAY_MS = 86_400_000;

export function accountDeletionCoolingDays() {
  const parsed = Number(process.env.ACCOUNT_DELETION_COOLING_DAYS ?? "14");
  return Number.isInteger(parsed) ? Math.min(30, Math.max(7, parsed)) : 14;
}

export function dataExportTtlHours() {
  const parsed = Number(process.env.DATA_EXPORT_TTL_HOURS ?? "72");
  return Number.isInteger(parsed) ? Math.min(168, Math.max(24, parsed)) : 72;
}

function iso(value: Date | null) {
  return value?.toISOString() ?? null;
}

async function auditUserDataRequest(input: {
  userId: string;
  action: string;
  targetType: string;
  targetId: string;
  idempotencyKey?: string;
  metadata?: Record<string, string | number | boolean | null>;
}) {
  await getDatabase().insert(platformAuditLogs).values({
    actorId: input.userId,
    capability: "account.self_service",
    action: input.action,
    targetType: input.targetType,
    targetId: input.targetId,
    idempotencyKey: input.idempotencyKey,
    reason: "用户自助数据请求",
    metadata: input.metadata ?? {},
  });
}

export async function getAccountDataRequestStatus(userId: string) {
  const db = getDatabase();
  const [[deletion], exports] = await Promise.all([
    db
      .select()
      .from(accountDeletionRequests)
      .where(eq(accountDeletionRequests.userId, userId))
      .orderBy(desc(accountDeletionRequests.requestedAt))
      .limit(1),
    db
      .select({
        id: dataExportRequests.id,
        status: dataExportRequests.status,
        requestedAt: dataExportRequests.requestedAt,
        readyAt: dataExportRequests.readyAt,
        expiresAt: dataExportRequests.expiresAt,
        downloadedAt: dataExportRequests.downloadedAt,
        failureCode: dataExportRequests.failureCode,
      })
      .from(dataExportRequests)
      .where(eq(dataExportRequests.userId, userId))
      .orderBy(desc(dataExportRequests.requestedAt))
      .limit(5),
  ]);
  return {
    coolingDays: accountDeletionCoolingDays(),
    deletion: deletion
      ? {
          id: deletion.id,
          status: deletion.status,
          mediaPolicy: deletion.mediaPolicy,
          requestedAt: deletion.requestedAt.toISOString(),
          dueAt: deletion.dueAt.toISOString(),
          cancelledAt: iso(deletion.cancelledAt),
          processedAt: iso(deletion.processedAt),
          holdReason: deletion.status === "held" ? deletion.holdReason : "",
        }
      : null,
    exports: exports.map((item) => ({
      ...item,
      requestedAt: item.requestedAt.toISOString(),
      readyAt: iso(item.readyAt),
      expiresAt: iso(item.expiresAt),
      downloadedAt: iso(item.downloadedAt),
      downloadUrl: item.status === "ready" ? `/api/me/data-requests/exports/${item.id}` : null,
    })),
  };
}

export async function requestAccountDeletion(input: {
  userId: string;
  idempotencyKey: string;
  mediaPolicy?: "keep" | "delete";
}) {
  const db = getDatabase();
  const now = new Date();
  const dueAt = new Date(now.getTime() + accountDeletionCoolingDays() * DAY_MS);
  return db.transaction(async (tx) => {
    const [replay] = await tx
      .select()
      .from(accountDeletionRequests)
      .where(eq(accountDeletionRequests.idempotencyKey, input.idempotencyKey))
      .limit(1);
    if (replay) {
      if (replay.userId !== input.userId) throw new ApiError(409, "idempotency_conflict", "请求标识冲突。");
      return replay;
    }
    const [active] = await tx
      .select()
      .from(accountDeletionRequests)
      .where(
        and(
          eq(accountDeletionRequests.userId, input.userId),
          inArray(accountDeletionRequests.status, ["pending", "held", "processing"]),
        ),
      )
      .limit(1);
    if (active) return active;
    const [created] = await tx
      .insert(accountDeletionRequests)
      .values({
        userId: input.userId,
        idempotencyKey: input.idempotencyKey,
        dueAt,
        mediaPolicy: input.mediaPolicy ?? "keep",
        policySnapshot: {
          coolingDays: accountDeletionCoolingDays(),
          userContent: "retained_with_anonymized_author",
          mediaRetention: input.mediaPolicy ?? "keep",
          governanceRecords: "retained_when_required",
          privateProfile: "deleted",
        },
      })
      .returning();
    await tx
      .update(users)
      .set({
        lifecycleStatus: "pending_deletion",
        deletionRequestedAt: now,
        deletionDueAt: dueAt,
        updatedAt: now,
      })
      .where(eq(users.id, input.userId));
    await tx
      .insert(notifications)
      .values({
        recipientId: input.userId,
        category: "security",
        eventKey: `account-deletion-requested:${created.id}`,
        entityType: "account_deletion",
        entityId: created.id,
        title: "账号注销已进入冷静期",
        body: `账号将在 ${accountDeletionCoolingDays()} 天冷静期后处理；到期前可随时取消。`,
      })
      .onConflictDoNothing();
    return created;
  }).then(async (created) => {
    await auditUserDataRequest({
      userId: input.userId,
      action: "account_deletion.requested",
      targetType: "account_deletion",
      targetId: created.id,
      idempotencyKey: input.idempotencyKey,
      metadata: { coolingDays: accountDeletionCoolingDays() },
    });
    const [account] = await db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, input.userId))
      .limit(1);
    if (account?.email) {
      await deliverSecurityNotification({
        to: account.email,
        template: "deletion_requested",
        eventId: created.id,
      }).catch(() => null);
    }
    return created;
  });
}

export async function cancelAccountDeletion(input: {
  userId: string;
  idempotencyKey: string;
}) {
  const db = getDatabase();
  const now = new Date();
  // Lock before deciding, in the same order as the deletion worker
  // (request row, then user row). A cancel that arrives after the worker
  // committed must observe "completed" instead of resurrecting the account.
  const requestId = await db.transaction(async (tx) => {
    const [request] = await tx
      .select()
      .from(accountDeletionRequests)
      .where(
        and(
          eq(accountDeletionRequests.userId, input.userId),
          inArray(accountDeletionRequests.status, ["pending", "held"]),
        ),
      )
      .orderBy(desc(accountDeletionRequests.requestedAt))
      .limit(1)
      .for("update");
    if (!request)
      throw new ApiError(409, "deletion_not_pending", "当前没有可取消的注销请求。");
    const [account] = await tx
      .select({ lifecycleStatus: users.lifecycleStatus })
      .from(users)
      .where(eq(users.id, input.userId))
      .limit(1)
      .for("update");
    if (!account || account.lifecycleStatus === "deleted")
      throw new ApiError(409, "deletion_not_pending", "当前没有可取消的注销请求。");
    await tx
      .update(accountDeletionRequests)
      .set({ status: "cancelled", cancelledAt: now, updatedAt: now })
      .where(eq(accountDeletionRequests.id, request.id));
    await tx
      .update(users)
      .set({
        lifecycleStatus: "active",
        deletionRequestedAt: null,
        deletionDueAt: null,
        updatedAt: now,
      })
      .where(eq(users.id, input.userId));
    await tx
      .insert(notifications)
      .values({
        recipientId: input.userId,
        category: "security",
        eventKey: `account-deletion-cancelled:${request.id}`,
        entityType: "account_deletion",
        entityId: request.id,
        title: "账号注销已取消",
        body: "账号已恢复正常使用。",
      })
      .onConflictDoNothing();
    return request.id;
  });
  await auditUserDataRequest({
    userId: input.userId,
    action: "account_deletion.cancelled",
    targetType: "account_deletion",
    targetId: requestId,
    idempotencyKey: input.idempotencyKey,
  });
  const [account] = await db
    .select({ email: users.email })
    .from(users)
    .where(eq(users.id, input.userId))
    .limit(1);
  if (account?.email) {
    await deliverSecurityNotification({
      to: account.email,
      template: "deletion_cancelled",
      eventId: requestId,
    }).catch(() => null);
  }
  return requestId;
}

async function buildExportPayload(userId: string) {
  const db = getDatabase();
  const [account, profile, preferences, privateRecord] = await Promise.all([
    db.select().from(users).where(eq(users.id, userId)).limit(1).then((rows) => rows[0]),
    db.select().from(profiles).where(eq(profiles.userId, userId)).limit(1).then((rows) => rows[0]),
    db.select().from(userPreferences).where(eq(userPreferences.userId, userId)).limit(1).then((rows) => rows[0]),
    db.select().from(profilePrivateDetails).where(eq(profilePrivateDetails.userId, userId)).limit(1).then((rows) => rows[0]),
  ]);
  if (!account) throw new ApiError(404, "account_not_found", "账号不存在。");
  const conversationRows = await db
    .select({ conversationId: conversationMembers.conversationId })
    .from(conversationMembers)
    .where(eq(conversationMembers.userId, userId));
  const conversationIds = conversationRows.map((item) => item.conversationId);
  const [postRows, commentRows, followRows, followerRows, blockRows, circleRows, workflowRows, notificationRows, messageRows] = await Promise.all([
    db.select().from(posts).where(eq(posts.authorId, userId)).orderBy(posts.createdAt),
    db.select().from(comments).where(eq(comments.authorId, userId)).orderBy(comments.createdAt),
    db.select().from(follows).where(eq(follows.followerId, userId)),
    db.select().from(follows).where(eq(follows.followedId, userId)),
    db.select().from(blocks).where(eq(blocks.blockerId, userId)),
    db.select().from(circleMembers).where(eq(circleMembers.userId, userId)),
    db.select().from(workflowRecords).where(or(eq(workflowRecords.ownerId, userId), eq(workflowRecords.participantId, userId))),
    db.select({ id: notifications.id, category: notifications.category, eventKey: notifications.eventKey, entityType: notifications.entityType, entityId: notifications.entityId, title: notifications.title, readAt: notifications.readAt, createdAt: notifications.createdAt }).from(notifications).where(eq(notifications.recipientId, userId)),
    conversationIds.length ? db.select().from(messages).where(inArray(messages.conversationId, conversationIds)).orderBy(messages.createdAt) : Promise.resolve([]),
  ]);
  let privateProfile = emptyPrivateProfilePayload();
  if (privateRecord) {
    privateProfile = decryptPrivateProfile(userId, privateRecord);
  }
  return {
    account: {
      id: account.id,
      email: account.email,
      handle: account.handle,
      emailVerified: account.emailVerified,
      campusEmailVerified: account.campusEmailVerified,
      campusAccessStatus: account.campusAccessStatus,
      lifecycleStatus: account.lifecycleStatus,
      createdAt: account.createdAt,
    },
    profile,
    privateProfile,
    preferences,
    content: { posts: postRows, comments: commentRows },
    relationships: { following: followRows, followers: followerRows, blocked: blockRows },
    circles: circleRows,
    campusRealLife: workflowRows,
    notifications: notificationRows,
    conversations: {
      membership: conversationRows,
      messages: messageRows,
      boundary: "仅包含请求者参与会话中的消息；不附带其他参与者的资料、邮箱或私密设置。",
    },
  };
}

export async function requestDataExport(input: {
  userId: string;
  idempotencyKey: string;
}) {
  const db = getDatabase();
  const [replay] = await db
    .select()
    .from(dataExportRequests)
    .where(eq(dataExportRequests.idempotencyKey, input.idempotencyKey))
    .limit(1);
  if (replay) {
    if (replay.userId !== input.userId) throw new ApiError(409, "idempotency_conflict", "请求标识冲突。");
    return replay;
  }
  const [recent] = await db
    .select()
    .from(dataExportRequests)
    .where(
      and(
        eq(dataExportRequests.userId, input.userId),
        gt(dataExportRequests.requestedAt, new Date(Date.now() - 24 * 60 * 60 * 1_000)),
        inArray(dataExportRequests.status, ["pending", "processing", "ready"]),
      ),
    )
    .orderBy(desc(dataExportRequests.requestedAt))
    .limit(1);
  if (recent) return recent;
  const [created] = await db
    .insert(dataExportRequests)
    .values({ userId: input.userId, idempotencyKey: input.idempotencyKey })
    .returning();
  try {
    await db.update(dataExportRequests).set({ status: "processing", updatedAt: new Date() }).where(eq(dataExportRequests.id, created.id));
    const payload = await buildExportPayload(input.userId);
    const readyAt = new Date();
    const expiresAt = new Date(readyAt.getTime() + dataExportTtlHours() * 60 * 60 * 1_000);
    const manifest = {
      schema: "campus-community-user-export",
      version: 1,
      generatedAt: readyAt.toISOString(),
      expiresAt: expiresAt.toISOString(),
      format: "json",
      sections: Object.keys(payload),
    };
    const [ready] = await db
      .update(dataExportRequests)
      .set({ status: "ready", manifest, payload, readyAt, expiresAt, updatedAt: readyAt })
      .where(eq(dataExportRequests.id, created.id))
      .returning();
    await auditUserDataRequest({
      userId: input.userId,
      action: "data_export.ready",
      targetType: "data_export",
      targetId: created.id,
      idempotencyKey: input.idempotencyKey,
    });
    return ready;
  } catch (error) {
    await db
      .update(dataExportRequests)
      .set({ status: "failed", failureCode: "generation_failed", payload: null, updatedAt: new Date() })
      .where(eq(dataExportRequests.id, created.id));
    throw error;
  }
}

export async function downloadDataExport(userId: string, requestId: string) {
  const db = getDatabase();
  const [request] = await db
    .select()
    .from(dataExportRequests)
    .where(and(eq(dataExportRequests.id, requestId), eq(dataExportRequests.userId, userId)))
    .limit(1);
  if (!request) throw new ApiError(404, "export_not_found", "数据导出不存在。");
  if (request.status !== "ready" || !request.payload || !request.expiresAt || request.expiresAt <= new Date()) {
    throw new ApiError(410, "export_unavailable", "数据导出尚未完成或已过期。");
  }
  await db.update(dataExportRequests).set({ downloadedAt: new Date(), updatedAt: new Date() }).where(eq(dataExportRequests.id, request.id));
  await auditUserDataRequest({ userId, action: "data_export.downloaded", targetType: "data_export", targetId: request.id });
  return { manifest: request.manifest, data: request.payload };
}

async function deletionHoldReason(userId: string) {
  const db = getDatabase();
  const now = new Date();
  const [[explicitHold], [openCase]] = await Promise.all([
    db.select({ reason: accountDataHolds.reason }).from(accountDataHolds).where(and(eq(accountDataHolds.userId, userId), isNull(accountDataHolds.releasedAt), or(isNull(accountDataHolds.expiresAt), gt(accountDataHolds.expiresAt, now)))).limit(1),
    db.select({ id: moderationCases.id }).from(moderationCases).where(and(eq(moderationCases.targetType, "user"), eq(moderationCases.targetId, userId), inArray(moderationCases.status, ["open", "in_review"]))).limit(1),
  ]);
  return explicitHold?.reason ?? (openCase ? "存在尚未结案的治理案件" : null);
}

export async function processDueAccountDeletions(options: { now?: Date; limit?: number } = {}) {
  const db = getDatabase();
  const now = options.now ?? new Date();
  // Held requests are re-examined on their retry date: physical media deletion
  // happens in a separate scheduled job, so "held" must not be terminal or the
  // account could never be reported deleted once the media is gone.
  const due = await db.select().from(accountDeletionRequests).where(and(inArray(accountDeletionRequests.status, ["pending", "held"]), lte(accountDeletionRequests.dueAt, now))).limit(options.limit ?? 50);
  let completed = 0;
  let held = 0;
  for (const request of due) {
    const holdReason = await deletionHoldReason(request.userId);
    if (holdReason) {
      // Keep the retry cadence for explicit holds as well, so a stuck request
      // never occupies the scan budget of every later pass.
      await db.update(accountDeletionRequests).set({ status: "held", holdReason, dueAt: sql`now() + interval '1 day'`, updatedAt: now }).where(and(eq(accountDeletionRequests.id, request.id), inArray(accountDeletionRequests.status, ["pending", "held"])));
      held += 1;
      continue;
    }
    const anonymizedEmail = `deleted+${request.userId}@invalid.local`;
    const anonymizedHandle = `deleted_${request.userId.replaceAll("-", "").slice(0, 12)}`;
    const outcome = await db.transaction(async (tx) => {
      const changed = await tx.update(accountDeletionRequests).set({ status: "processing", updatedAt: now }).where(and(eq(accountDeletionRequests.id, request.id), inArray(accountDeletionRequests.status, ["pending", "held"]))).returning({ id: accountDeletionRequests.id });
      if (!changed.length) return "skipped" as const;
      // The media-owner trigger serializes ticket creation with this lock.
      await tx.select({ id: users.id }).from(users).where(eq(users.id, request.userId)).for("update");
      // Private data is purged as soon as processing starts. It is not deferred
      // to completion because these rows (verification evidence in particular)
      // reference the account's media and would keep the media job from ever
      // deleting that media.
      const verificationRequestRows = await tx
        .select({ id: verificationRequests.id })
        .from(verificationRequests)
        .where(eq(verificationRequests.userId, request.userId));
      if (verificationRequestRows.length) {
        await tx
          .update(chsiVerificationCredentials)
          .set({
            encryptedCredential: null,
            iv: null,
            authTag: null,
            credentialStatus: "cleared",
            clearAfter: now,
            updatedAt: now,
          })
          .where(
            inArray(
              chsiVerificationCredentials.requestId,
              verificationRequestRows.map((item) => item.id),
            ),
          );
      }
      if (verificationRequestRows.length) {
        await tx.delete(verificationEvidence)
          .where(inArray(verificationEvidence.requestId, verificationRequestRows.map((item) => item.id)));
      }
      await tx.update(identityClaims).set({ status: "revoked", revokedAt: now, updatedAt: now }).where(eq(identityClaims.userId, request.userId));
      await tx.delete(profilePrivateDetails).where(eq(profilePrivateDetails.userId, request.userId));

      const ownedMedia = await tx.select({ id: mediaAssets.id }).from(mediaAssets)
        .where(eq(mediaAssets.ownerId, request.userId));
      const mediaPolicy = request.mediaPolicy ?? "keep";
      if (mediaPolicy === "delete" && ownedMedia.length) {
        // The account asked for its images to be deleted. Text stays, so detach
        // every reference the account controls; otherwise the media job would
        // see a live reference forever and the request would stay held.
        const mediaIds = ownedMedia.map(({ id }) => id);
        await tx.delete(postMedia).where(inArray(postMedia.mediaId, mediaIds));
        await tx.delete(commentMedia).where(inArray(commentMedia.mediaId, mediaIds));
        await tx.delete(messageMedia).where(inArray(messageMedia.mediaId, mediaIds));
        await tx.update(circles).set({ avatarMediaId: null, updatedAt: now }).where(inArray(circles.avatarMediaId, mediaIds));
        await tx.update(drafts)
          .set({ payload: sql`jsonb_set(${drafts.payload}, '{mediaIds}', '[]'::jsonb, true)`, updatedAt: now })
          .where(and(eq(drafts.userId, request.userId), sql`${drafts.payload} ? 'mediaIds'`));
        await tx.update(profiles).set({ avatarMediaId: null, coverMediaId: null, updatedAt: now }).where(eq(profiles.userId, request.userId));
        // Queue every owned asset now; the next pass finds them gone and
        // completes the deletion. Storage failures keep the request held.
        await enqueueContentReconciliation(
          tx,
          mediaIds.map((id) => ({ kind: "media" as const, subjectId: id })),
        );
        await tx.update(accountDeletionRequests).set({
          status: "held",
          holdReason: "历史图片正在删除，完成后账号处理完成。",
          dueAt: sql`now() + interval '1 day'`,
          updatedAt: now,
        }).where(eq(accountDeletionRequests.id, request.id));
        return "held" as const;
      }
      const [profileMedia] = await tx
        .select({ avatarMediaId: profiles.avatarMediaId, coverMediaId: profiles.coverMediaId })
        .from(profiles)
        .where(eq(profiles.userId, request.userId))
        .limit(1);
      await tx.update(profiles).set({ nickname: "已注销用户", initials: "匿", bio: "", college: "", year: "", major: null, birthDate: null, hometown: null, currentRegion: null, campusLocation: null, mbti: null, interests: [], languages: [], canHelp: [], currentStatus: null, socialGoal: null, avatarMediaId: null, coverMediaId: null, primaryBadgeId: null, updatedAt: now }).where(eq(profiles.userId, request.userId));
      // keep 策略保留内容里的图片，只把随资料页一起清空的头像/封面交还给媒体作业。
      // delete 策略在上面的 hold 分支已经清空过这两列，到这里通常为空。
      const orphanedProfileMedia = [profileMedia?.avatarMediaId, profileMedia?.coverMediaId].filter(
        (id): id is string => Boolean(id),
      );
      if (orphanedProfileMedia.length) {
        await enqueueContentReconciliation(
          tx,
          orphanedProfileMedia.map((id) => ({ kind: "media" as const, subjectId: id })),
        );
      }
      await tx.delete(contactPreferences).where(or(eq(contactPreferences.viewerId, request.userId), eq(contactPreferences.contactUserId, request.userId)));
      await tx.delete(follows).where(or(eq(follows.followerId, request.userId), eq(follows.followedId, request.userId)));
      await tx.delete(blocks).where(or(eq(blocks.blockerId, request.userId), eq(blocks.blockedId, request.userId)));
      const [personAccount] = await tx.select({ id: communityAccounts.id }).from(communityAccounts).where(eq(communityAccounts.userId, request.userId)).limit(1);
      if (personAccount) {
        await tx.delete(accountFollows).where(or(eq(accountFollows.followerAccountId, personAccount.id), eq(accountFollows.followedAccountId, personAccount.id)));
        await tx.delete(accountBlocks).where(or(eq(accountBlocks.blockerAccountId, personAccount.id), eq(accountBlocks.blockedAccountId, personAccount.id)));
        await tx.update(communityAccounts).set({ status: "closed", updatedAt: now }).where(eq(communityAccounts.id, personAccount.id));
      }
      await tx.delete(sessions).where(eq(sessions.userId, request.userId));
      await tx.delete(commentSubmissionRequests).where(eq(commentSubmissionRequests.authorId, request.userId));
      // Derived personal state is deleted, not merely left unreachable: a
      // reconciliation job that is already queued must not be able to
      // repopulate growth, missions, badges or notifications afterwards.
      await tx.delete(userBadges).where(eq(userBadges.userId, request.userId));
      await tx.delete(userMissionProgress).where(eq(userMissionProgress.userId, request.userId));
      await tx.delete(userGrowthSummaries).where(eq(userGrowthSummaries.userId, request.userId));
      await tx.delete(badgeEvents).where(eq(badgeEvents.userId, request.userId));
      await tx.delete(growthEvents).where(eq(growthEvents.userId, request.userId));
      await tx.delete(notifications).where(eq(notifications.recipientId, request.userId));
      await tx.update(users).set({ email: anonymizedEmail, handle: anonymizedHandle, passwordHash: await hashPassword(randomBytes(32).toString("base64url")), emailVerified: false, campusEmailVerified: false, campusAccessStatus: "revoked", lifecycleStatus: "deleted", deletionCompletedAt: now, updatedAt: now }).where(eq(users.id, request.userId));
      await tx.update(accountDeletionRequests).set({ status: "completed", processedAt: now, updatedAt: now }).where(eq(accountDeletionRequests.id, request.id));
      return "completed" as const;
    });
    if (outcome === "held") { held += 1; continue; }
    if (outcome === "skipped") continue;
    await auditUserDataRequest({ userId: request.userId, action: "account_deletion.completed", targetType: "account_deletion", targetId: request.id });
    completed += 1;
  }
  return { scanned: due.length, completed, held };
}

export async function expireDataExports(now = new Date()) {
  const changed = await getDatabase()
    .update(dataExportRequests)
    .set({ status: "expired", payload: null, updatedAt: now })
    .where(and(eq(dataExportRequests.status, "ready"), lte(dataExportRequests.expiresAt, now)))
    .returning({ id: dataExportRequests.id });
  return { expired: changed.length };
}
