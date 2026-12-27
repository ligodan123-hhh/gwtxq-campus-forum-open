import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { cache } from "react";

import type { PlatformPolicyVersionViewModel } from "@/lib/management";
import { ApiError } from "@/lib/server/api-response";
import type { Database } from "@/lib/server/db/client";
import {
  getDatabase,
  withDatabaseReadRetry,
} from "@/lib/server/db/client";
import {
  platformAuditLogs,
  platformPolicyAcknowledgements,
  platformPolicyVersions,
  profiles,
  staffAccounts,
  users,
} from "@/lib/server/db/schema";

type DatabaseTransaction = Parameters<
  Parameters<Database["transaction"]>[0]
>[0];

const POLICY_KEY = "community_guidelines" as const;
export type PlatformPolicyKey = "terms" | "privacy" | "community_guidelines";

async function writePolicyAudit(
  tx: DatabaseTransaction,
  input: {
    actorId: string;
    action: string;
    targetId: string;
    reason: string;
    version: number;
    previousStatus?: string | null;
    nextStatus?: string | null;
    idempotencyKey: string;
  },
) {
  await tx.insert(platformAuditLogs).values({
    actorStaffId: input.actorId,
    capability: "platform.admin",
    action: input.action,
    scopeType: "global",
    targetType: "platform_policy",
    targetId: input.targetId,
    idempotencyKey: input.idempotencyKey,
    reason: input.reason,
    metadata: {
      version: input.version,
      previousStatus: input.previousStatus ?? null,
      nextStatus: input.nextStatus ?? null,
    },
  });
}

export async function listPlatformPolicyVersions(
  policyKey: PlatformPolicyKey = POLICY_KEY,
): Promise<
  PlatformPolicyVersionViewModel[]
> {
  const db = getDatabase();
  const rows = await db
    .select()
    .from(platformPolicyVersions)
    .where(eq(platformPolicyVersions.policyKey, policyKey))
    .orderBy(desc(platformPolicyVersions.version));
  const userIds = Array.from(
    new Set(
      rows.flatMap((row) =>
        [row.createdBy, row.publishedBy].filter(
          (value): value is string => Boolean(value),
        ),
      ),
    ),
  );
  const profileRows = userIds.length
    ? await db
        .select({
          userId: profiles.userId,
          nickname: profiles.nickname,
          handle: users.handle,
        })
        .from(profiles)
        .innerJoin(users, eq(users.id, profiles.userId))
        .where(inArray(profiles.userId, userIds))
    : [];
  const profileById = new Map(
    profileRows.map((profile) => [profile.userId, profile]),
  );
  const staffIds = Array.from(
    new Set(
      rows.flatMap((row) =>
        [row.createdByStaffId, row.publishedByStaffId].filter(
          (value): value is string => Boolean(value),
        ),
      ),
    ),
  );
  const staffRows = staffIds.length
    ? await db
        .select({
          id: staffAccounts.id,
          displayName: staffAccounts.displayName,
          email: staffAccounts.email,
        })
        .from(staffAccounts)
        .where(inArray(staffAccounts.id, staffIds))
    : [];
  const staffById = new Map(staffRows.map((staff) => [staff.id, staff]));
  return rows.map((row) => {
    const creator = row.createdBy ? profileById.get(row.createdBy) : null;
    const staffCreator = row.createdByStaffId
      ? staffById.get(row.createdByStaffId)
      : null;
    const publisher = row.publishedBy
      ? profileById.get(row.publishedBy)
      : null;
    const staffPublisher = row.publishedByStaffId
      ? staffById.get(row.publishedByStaffId)
      : null;
    const creatorId = row.createdByStaffId ?? row.createdBy ?? "system";
    return {
      id: row.id,
      policyKey: row.policyKey,
      version: row.version,
      status: row.status,
      title: row.title,
      summary: row.summary,
      content: row.content,
      requiresAcknowledgement: row.requiresAcknowledgement,
      createdBy: {
        id: creatorId,
        nickname: staffCreator?.displayName ?? creator?.nickname ?? "平台工作人员",
        handle: staffCreator?.email ?? creator?.handle ?? "staff",
      },
      publishedBy:
        row.publishedByStaffId || row.publishedBy
          ? {
              id: row.publishedByStaffId ?? row.publishedBy!,
              nickname:
                staffPublisher?.displayName ??
                publisher?.nickname ??
                "平台工作人员",
              handle: staffPublisher?.email ?? publisher?.handle ?? "staff",
            }
          : null,
      publishedAt: row.publishedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  });
}

export async function createPlatformPolicyDraft(input: {
  actorId: string;
  policyKey?: PlatformPolicyKey;
  title: string;
  summary: string;
  content: string;
  requiresAcknowledgement: boolean;
  reason: string;
  idempotencyKey: string;
}) {
  return getDatabase().transaction(async (tx) => {
    const policyKey = input.policyKey ?? POLICY_KEY;
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`platform-policy:${policyKey}`}))`,
    );
    const [duplicate] = await tx
      .select({ targetId: platformAuditLogs.targetId })
      .from(platformAuditLogs)
      .where(eq(platformAuditLogs.idempotencyKey, input.idempotencyKey))
      .limit(1);
    if (duplicate) return null;
    const [latest] = await tx
      .select({ version: platformPolicyVersions.version })
      .from(platformPolicyVersions)
      .where(eq(platformPolicyVersions.policyKey, policyKey))
      .orderBy(desc(platformPolicyVersions.version))
      .limit(1);
    const [created] = await tx
      .insert(platformPolicyVersions)
      .values({
        policyKey,
        version: (latest?.version ?? 0) + 1,
        status: "draft",
        title: input.title,
        summary: input.summary,
        content: input.content,
        requiresAcknowledgement: input.requiresAcknowledgement,
        createdByStaffId: input.actorId,
      })
      .returning();
    if (!created) {
      throw new ApiError(500, "policy_create_failed", "社区规范草稿创建失败。");
    }
    await writePolicyAudit(tx, {
      actorId: input.actorId,
      action: "platform_policy.create_draft",
      targetId: created.id,
      reason: input.reason,
      version: created.version,
      nextStatus: created.status,
      idempotencyKey: input.idempotencyKey,
    });
    return created;
  });
}

export async function updatePlatformPolicyDraft(input: {
  actorId: string;
  id: string;
  title: string;
  summary: string;
  content: string;
  requiresAcknowledgement: boolean;
  reason: string;
  idempotencyKey: string;
}) {
  return getDatabase().transaction(async (tx) => {
    await tx.execute(
      sql`select id from platform_policy_versions where id = ${input.id} for update`,
    );
    const [current] = await tx
      .select()
      .from(platformPolicyVersions)
      .where(eq(platformPolicyVersions.id, input.id))
      .limit(1);
    if (!current) {
      throw new ApiError(404, "policy_not_found", "社区规范版本不存在。");
    }
    if (current.status !== "draft") {
      throw new ApiError(
        409,
        "policy_not_editable",
        "已发布或已替换的规范只能查看，不能改写历史。",
      );
    }
    const [duplicate] = await tx
      .select({ id: platformAuditLogs.id })
      .from(platformAuditLogs)
      .where(eq(platformAuditLogs.idempotencyKey, input.idempotencyKey))
      .limit(1);
    if (duplicate) return current;
    const [updated] = await tx
      .update(platformPolicyVersions)
      .set({
        title: input.title,
        summary: input.summary,
        content: input.content,
        requiresAcknowledgement: input.requiresAcknowledgement,
        updatedAt: new Date(),
      })
      .where(eq(platformPolicyVersions.id, input.id))
      .returning();
    await writePolicyAudit(tx, {
      actorId: input.actorId,
      action: "platform_policy.update_draft",
      targetId: current.id,
      reason: input.reason,
      version: current.version,
      previousStatus: current.status,
      nextStatus: current.status,
      idempotencyKey: input.idempotencyKey,
    });
    return updated;
  });
}

export async function publishPlatformPolicyVersion(input: {
  actorId: string;
  id: string;
  reason: string;
  idempotencyKey: string;
}) {
  return getDatabase().transaction(async (tx) => {
    const [duplicate] = await tx
      .select({ targetId: platformAuditLogs.targetId })
      .from(platformAuditLogs)
      .where(eq(platformAuditLogs.idempotencyKey, input.idempotencyKey))
      .limit(1);
    if (duplicate) {
      const [existing] = await tx
        .select()
        .from(platformPolicyVersions)
        .where(eq(platformPolicyVersions.id, duplicate.targetId))
        .limit(1);
      return existing ?? null;
    }
    const [target] = await tx
      .select()
      .from(platformPolicyVersions)
      .where(eq(platformPolicyVersions.id, input.id))
      .limit(1);
    if (!target) {
      throw new ApiError(404, "policy_not_found", "社区规范版本不存在。");
    }
    if (target.status !== "draft") {
      throw new ApiError(
        409,
        "policy_not_publishable",
        "只有草稿版本可以发布。",
      );
    }
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`platform-policy:${target.policyKey}`}))`,
    );
    const now = new Date();
    await tx
      .update(platformPolicyVersions)
      .set({ status: "replaced", updatedAt: now })
      .where(
        and(
          eq(platformPolicyVersions.policyKey, target.policyKey),
          eq(platformPolicyVersions.status, "published"),
        ),
      );
    const [published] = await tx
      .update(platformPolicyVersions)
      .set({
        status: "published",
        publishedByStaffId: input.actorId,
        publishedAt: now,
        updatedAt: now,
      })
      .where(eq(platformPolicyVersions.id, target.id))
      .returning();
    await writePolicyAudit(tx, {
      actorId: input.actorId,
      action: "platform_policy.publish",
      targetId: target.id,
      reason: input.reason,
      version: target.version,
      previousStatus: target.status,
      nextStatus: "published",
      idempotencyKey: input.idempotencyKey,
    });
    return published;
  });
}

export async function getCurrentCommunityGuidelines() {
  return getCurrentPlatformPolicy("community_guidelines");
}

export async function getCurrentPlatformPolicy(policyKey: PlatformPolicyKey) {
  const [row] = await withDatabaseReadRetry(() =>
    getDatabase()
      .select()
      .from(platformPolicyVersions)
      .where(
        and(
          eq(platformPolicyVersions.policyKey, policyKey),
          eq(platformPolicyVersions.status, "published"),
        ),
      )
      .orderBy(desc(platformPolicyVersions.publishedAt))
      .limit(1),
  );
  return row ?? null;
}

export async function getCurrentCommunityGuidelinesForUser(userId?: string) {
  const policy = await getCurrentCommunityGuidelines();
  if (!policy) return { policy: null, acknowledged: true };
  if (!userId || !policy.requiresAcknowledgement)
    return { policy, acknowledged: !policy.requiresAcknowledgement };
  const [receipt] = await withDatabaseReadRetry(() =>
    getDatabase()
      .select({ acknowledgedAt: platformPolicyAcknowledgements.acknowledgedAt })
      .from(platformPolicyAcknowledgements)
      .where(
        and(
          eq(platformPolicyAcknowledgements.policyVersionId, policy.id),
          eq(platformPolicyAcknowledgements.userId, userId),
        ),
      )
      .limit(1),
  );
  return { policy, acknowledged: Boolean(receipt) };
}

export async function acknowledgeCurrentCommunityGuidelines(input: {
  userId: string;
  policyVersionId: string;
}) {
  const current = await getCurrentCommunityGuidelines();
  if (!current || current.id !== input.policyVersionId)
    throw new ApiError(409, "policy_version_changed", "社区规范已更新，请阅读最新版本。");
  if (!current.requiresAcknowledgement)
    return { acknowledged: true, policyVersionId: current.id };
  await getDatabase()
    .insert(platformPolicyAcknowledgements)
    .values({ policyVersionId: current.id, userId: input.userId })
    .onConflictDoNothing();
  return { acknowledged: true, policyVersionId: current.id };
}

export const getCurrentPlatformPoliciesForUser = cache(async (userId?: string) => {
  const keys: PlatformPolicyKey[] = ["terms", "privacy", "community_guidelines"];
  const rows = await withDatabaseReadRetry(() =>
    getDatabase()
      .select()
      .from(platformPolicyVersions)
      .where(
        and(
          inArray(platformPolicyVersions.policyKey, keys),
          eq(platformPolicyVersions.status, "published"),
        ),
      )
      .orderBy(
        desc(platformPolicyVersions.publishedAt),
        desc(platformPolicyVersions.version),
      ),
  );
  const policyByKey = new Map<PlatformPolicyKey, (typeof rows)[number]>();
  for (const row of rows) {
    const key = row.policyKey as PlatformPolicyKey;
    if (!policyByKey.has(key)) policyByKey.set(key, row);
  }
  const acknowledgementIds = userId
    ? keys
        .map((key) => policyByKey.get(key))
        .filter(
          (policy): policy is (typeof rows)[number] =>
            Boolean(policy?.requiresAcknowledgement),
        )
        .map((policy) => policy.id)
    : [];
  const receipts = acknowledgementIds.length
    ? await withDatabaseReadRetry(() =>
        getDatabase()
          .select({
            policyVersionId:
              platformPolicyAcknowledgements.policyVersionId,
          })
          .from(platformPolicyAcknowledgements)
          .where(
            and(
              eq(platformPolicyAcknowledgements.userId, userId!),
              inArray(
                platformPolicyAcknowledgements.policyVersionId,
                acknowledgementIds,
              ),
            ),
          ),
      )
    : [];
  const acknowledgedIds = new Set(
    receipts.map((receipt) => receipt.policyVersionId),
  );
  return keys.map((policyKey) => {
    const policy = policyByKey.get(policyKey) ?? null;
    return {
      policyKey,
      policy,
      acknowledged:
        !policy?.requiresAcknowledgement || acknowledgedIds.has(policy.id),
    };
  });
});

export async function acknowledgeCurrentPlatformPolicy(input: {
  userId: string;
  policyKey: PlatformPolicyKey;
  policyVersionId: string;
}) {
  const current = await getCurrentPlatformPolicy(input.policyKey);
  if (!current || current.id !== input.policyVersionId) {
    throw new ApiError(409, "policy_version_changed", "政策版本已更新，请阅读最新版本。" );
  }
  if (!current.requiresAcknowledgement) return { acknowledged: true, policyVersionId: current.id };
  await getDatabase().insert(platformPolicyAcknowledgements).values({ policyVersionId: current.id, userId: input.userId }).onConflictDoNothing();
  return { acknowledged: true, policyVersionId: current.id };
}
