import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  lte,
  or,
  sql,
} from "drizzle-orm";

import { ApiError } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import {
  accountDesignations,
  contentOperations,
  distributionGrants,
  platformAuditLogs,
  posts,
  profiles,
  users,
} from "@/lib/server/db/schema";
import type {
  AccountDesignationType,
  AccountDesignationViewModel,
  ContentOperationSlot,
  ContentOperationViewModel,
  DistributionGrantViewModel,
} from "@/lib/community-ops";

const now = () => new Date();

/** Active = status active AND within [startsAt, endsAt] window. */
function activeClause(table: typeof contentOperations) {
  const at = now();
  return and(
    eq(table.status, "active"),
    lte(table.startsAt, at),
    or(isNull(table.endsAt), gte(table.endsAt, at)),
  );
}

// ---------------- Content operations ----------------

export async function addContentOperation(input: {
  postId: string;
  slot: ContentOperationSlot;
  circleId: string | null;
  reason: string;
  weight?: number;
  startsAt: Date | null;
  endsAt: Date | null;
  actorStaffId: string;
}) {
  if (input.endsAt && input.startsAt && input.endsAt <= input.startsAt)
    throw new ApiError(400, "content_ops_time_invalid", "结束时间必须晚于开始时间。");
  const weight = Math.min(Math.max(Math.trunc(input.weight ?? 5), 1), 10);
  const db = getDatabase();
  const existing = await db
    .select()
    .from(contentOperations)
    .where(
      and(
        eq(contentOperations.slot, input.slot),
        eq(contentOperations.postId, input.postId),
        input.circleId
          ? eq(contentOperations.circleId, input.circleId)
          : sql`${contentOperations.circleId} is null`,
      ),
    )
    .limit(1);
  if (existing[0]) {
    await db
      .update(contentOperations)
      .set({
        status: "active",
        reason: input.reason,
        weight,
        startsAt: input.startsAt ?? now(),
        endsAt: input.endsAt,
        createdByStaffId: input.actorStaffId,
        withdrawnAt: null,
        withdrawnByStaffId: null,
        updatedAt: now(),
      })
      .where(eq(contentOperations.id, existing[0].id));
    await writeContentOpAudit({
      action: existing[0].status === "withdrawn" ? "content.op.reactivated" : "content.op.updated",
      staffId: input.actorStaffId,
      opId: existing[0].id,
      postId: input.postId,
      circleId: input.circleId,
      slot: input.slot,
      reason: input.reason,
      weight,
    });
    return { id: existing[0].id };
  }
  const [row] = await db
    .insert(contentOperations)
    .values({
      postId: input.postId,
      slot: input.slot,
      circleId: input.circleId,
      reason: input.reason,
      weight,
      startsAt: input.startsAt ?? now(),
      endsAt: input.endsAt,
      createdByStaffId: input.actorStaffId,
    })
    .returning({ id: contentOperations.id });
  await writeContentOpAudit({
    action: "content.op.added",
    staffId: input.actorStaffId,
    opId: row!.id,
    postId: input.postId,
    circleId: input.circleId,
    slot: input.slot,
    reason: input.reason,
    weight,
  });
  return { id: row!.id };
}

async function writeContentOpAudit(input: {
  action: string;
  staffId: string;
  opId: string;
  postId: string;
  circleId: string | null;
  slot: ContentOperationSlot;
  reason: string;
  weight: number;
}) {
  await getDatabase().insert(platformAuditLogs).values({
    actorStaffId: input.staffId,
    capability:
      input.slot === "circle_pinned" ? "content.pin" : "content.recommend",
    action: input.action,
    scopeType: input.circleId ? "circle" : "global",
    scopeId: input.circleId,
    targetType: "post",
    targetId: input.postId,
    reason: input.reason,
    metadata: {
      opId: input.opId,
      slot: input.slot,
      weight: input.weight,
    },
  });
}

export async function withdrawContentOperation(input: {
  id: string;
  actorStaffId: string;
  reason: string;
}) {
  const db = getDatabase();
  const [existing] = await db
    .select({
      id: contentOperations.id,
      postId: contentOperations.postId,
      circleId: contentOperations.circleId,
      slot: contentOperations.slot,
      weight: contentOperations.weight,
    })
    .from(contentOperations)
    .where(eq(contentOperations.id, input.id))
    .limit(1);
  await db
    .update(contentOperations)
    .set({
      status: "withdrawn",
      withdrawnAt: now(),
      withdrawnByStaffId: input.actorStaffId,
      reason: input.reason,
      updatedAt: now(),
    })
    .where(eq(contentOperations.id, input.id));
  if (existing) {
    await writeContentOpAudit({
      action: "content.op.withdrawn",
      staffId: input.actorStaffId,
      opId: existing.id,
      postId: existing.postId,
      circleId: existing.circleId,
      slot: existing.slot,
      reason: input.reason,
      weight: existing.weight,
    });
  }
}

export async function listContentOperations(): Promise<
  ContentOperationViewModel[]
> {
  const db = getDatabase();
  const rows = await db
    .select({
      op: contentOperations,
      postTitle: posts.title,
      authorHandle: users.handle,
    })
    .from(contentOperations)
    .leftJoin(posts, eq(posts.id, contentOperations.postId))
    .leftJoin(users, eq(users.id, posts.authorId))
    .orderBy(desc(contentOperations.createdAt))
    .limit(500);
  return rows.map(({ op, postTitle, authorHandle }) => ({
    id: op.id,
    postId: op.postId,
    circleId: op.circleId,
    slot: op.slot,
    reason: op.reason,
    weight: op.weight,
    status: op.status,
    startsAt: op.startsAt.toISOString(),
    endsAt: op.endsAt?.toISOString() ?? null,
    createdAt: op.createdAt.toISOString(),
    postTitle,
    postAuthorHandle: authorHandle,
  }));
}

/**
 * Batch read of active post ids for a set of slots in ONE query. Feed surfaces
 * use this to render clearly-labelled operation slots without per-post queries.
 */
export async function activeContentOperationPostIds(
  slots: ContentOperationSlot[],
  circleId: string | null = null,
): Promise<Record<ContentOperationSlot, string[]>> {
  const db = getDatabase();
  const rows = await db
    .select({
      postId: contentOperations.postId,
      slot: contentOperations.slot,
      weight: contentOperations.weight,
    })
    .from(contentOperations)
    .where(
      and(
        inArray(contentOperations.slot, slots),
        activeClause(contentOperations),
        circleId ? eq(contentOperations.circleId, circleId) : undefined,
      ),
    )
    .orderBy(desc(contentOperations.weight), desc(contentOperations.createdAt));
  const out = Object.fromEntries(slots.map((slot) => [slot, [] as string[]])) as
    Record<ContentOperationSlot, string[]>;
  for (const row of rows) out[row.slot]?.push(row.postId);
  return out;
}

async function writeSubjectAudit(input: {
  action: string;
  capability: string;
  staffId: string;
  userId: string;
  reason: string;
  metadata?: Record<string, string | number | boolean | null>;
}) {
  await getDatabase().insert(platformAuditLogs).values({
    actorStaffId: input.staffId,
    capability: input.capability,
    action: input.action,
    scopeType: "global",
    targetType: "user",
    targetId: input.userId,
    reason: input.reason,
    metadata: input.metadata ?? {},
  });
}

// ---------------- Account designations (identity) ----------------

export async function grantDesignation(input: {
  userId: string;
  type: AccountDesignationType;
  reason: string;
  startsAt: Date | null;
  endsAt: Date | null;
  actorStaffId: string;
}) {
  const [row] = await getDatabase()
    .insert(accountDesignations)
    .values({
      userId: input.userId,
      type: input.type,
      reason: input.reason,
      startsAt: input.startsAt ?? now(),
      endsAt: input.endsAt,
      grantedByStaffId: input.actorStaffId,
    })
    .returning({ id: accountDesignations.id });
  await writeSubjectAudit({
    action: "account.designation.granted",
    capability: "account.designation.manage",
    staffId: input.actorStaffId,
    userId: input.userId,
    reason: input.reason,
    metadata: { designationId: row!.id, type: input.type },
  });
  return { id: row!.id };
}

export async function withdrawDesignation(input: {
  id: string;
  actorStaffId: string;
  reason: string;
}) {
  const db = getDatabase();
  const [existing] = await db
    .select({ userId: accountDesignations.userId, type: accountDesignations.type })
    .from(accountDesignations)
    .where(eq(accountDesignations.id, input.id))
    .limit(1);
  await db
    .update(accountDesignations)
    .set({
      status: "withdrawn",
      withdrawnAt: now(),
      withdrawnByStaffId: input.actorStaffId,
      reason: input.reason,
      updatedAt: now(),
    })
    .where(eq(accountDesignations.id, input.id));
  if (existing)
    await writeSubjectAudit({
      action: "account.designation.withdrawn",
      capability: "account.designation.manage",
      staffId: input.actorStaffId,
      userId: existing.userId,
      reason: input.reason,
      metadata: { designationId: input.id, type: existing.type },
    });
}

async function joinPeople<T extends { userId: string }>(
  rows: T[],
): Promise<Map<string, { handle: string; nickname: string }>> {
  const ids = Array.from(new Set(rows.map((r) => r.userId)));
  if (!ids.length) return new Map();
  const people = await getDatabase()
    .select({ id: users.id, handle: users.handle, nickname: profiles.nickname })
    .from(users)
    .leftJoin(profiles, eq(profiles.userId, users.id))
    .where(inArray(users.id, ids));
  return new Map(
    people.map((p) => [p.id, { handle: p.handle, nickname: p.nickname ?? p.handle }]),
  );
}

export async function listDesignations(): Promise<
  AccountDesignationViewModel[]
> {
  const db = getDatabase();
  const rows = await db
    .select()
    .from(accountDesignations)
    .orderBy(desc(accountDesignations.createdAt))
    .limit(500);
  const people = await joinPeople(rows);
  return rows.map((row) => ({
    id: row.id,
    userId: row.userId,
    userHandle: people.get(row.userId)?.handle ?? null,
    userNickname: people.get(row.userId)?.nickname ?? null,
    type: row.type,
    reason: row.reason,
    status: row.status,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  }));
}

/**
 * Batch active designations for many users in ONE query — identity must never
 * cost an extra query per post. Returns userId -> active designation types.
 */
export async function batchActiveDesignations(
  userIds: string[],
): Promise<Map<string, AccountDesignationType[]>> {
  const result = new Map<string, AccountDesignationType[]>();
  const ids = Array.from(new Set(userIds));
  if (!ids.length) return result;
  const at = now();
  const rows = await getDatabase()
    .select({ userId: accountDesignations.userId, type: accountDesignations.type })
    .from(accountDesignations)
    .where(
      and(
        inArray(accountDesignations.userId, ids),
        eq(accountDesignations.status, "active"),
        lte(accountDesignations.startsAt, at),
        or(
          isNull(accountDesignations.endsAt),
          gte(accountDesignations.endsAt, at),
        ),
      ),
    );
  for (const row of rows) {
    const list = result.get(row.userId) ?? [];
    list.push(row.type);
    result.set(row.userId, list);
  }
  return result;
}

// ---------------- Distribution grants (traffic, separate from identity) ----

export async function grantDistribution(input: {
  userId: string;
  reason: string;
  boostCap: number;
  startsAt: Date | null;
  endsAt: Date | null;
  actorStaffId: string;
}) {
  const boost = Math.min(Math.max(Math.trunc(input.boostCap), 0), 100);
  const [row] = await getDatabase()
    .insert(distributionGrants)
    .values({
      userId: input.userId,
      reason: input.reason,
      boostCap: boost,
      startsAt: input.startsAt ?? now(),
      endsAt: input.endsAt,
      grantedByStaffId: input.actorStaffId,
    })
    .returning({ id: distributionGrants.id });
  await writeSubjectAudit({
    action: "account.distribution.granted",
    capability: "account.distribution.manage",
    staffId: input.actorStaffId,
    userId: input.userId,
    reason: input.reason,
    metadata: { distributionId: row!.id, boostCap: boost },
  });
  return { id: row!.id };
}

export async function withdrawDistribution(input: {
  id: string;
  actorStaffId: string;
  reason: string;
}) {
  const db = getDatabase();
  const [existing] = await db
    .select({ userId: distributionGrants.userId, boostCap: distributionGrants.boostCap })
    .from(distributionGrants)
    .where(eq(distributionGrants.id, input.id))
    .limit(1);
  await db
    .update(distributionGrants)
    .set({
      status: "withdrawn",
      withdrawnAt: now(),
      withdrawnByStaffId: input.actorStaffId,
      reason: input.reason,
      updatedAt: now(),
    })
    .where(eq(distributionGrants.id, input.id));
  if (existing)
    await writeSubjectAudit({
      action: "account.distribution.withdrawn",
      capability: "account.distribution.manage",
      staffId: input.actorStaffId,
      userId: existing.userId,
      reason: input.reason,
      metadata: { distributionId: input.id, boostCap: existing.boostCap },
    });
}

export async function listDistributionGrants(): Promise<
  DistributionGrantViewModel[]
> {
  const db = getDatabase();
  const rows = await db
    .select()
    .from(distributionGrants)
    .orderBy(desc(distributionGrants.createdAt))
    .limit(500);
  const people = await joinPeople(rows);
  return rows.map((row) => ({
    id: row.id,
    userId: row.userId,
    userHandle: people.get(row.userId)?.handle ?? null,
    userNickname: people.get(row.userId)?.nickname ?? null,
    reason: row.reason,
    boostCap: row.boostCap,
    status: row.status,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function batchActiveDistribution(
  userIds: string[],
): Promise<Map<string, number>> {
  const result = new Map<string, number>();
  const ids = Array.from(new Set(userIds));
  if (!ids.length) return result;
  const at = now();
  const rows = await getDatabase()
    .select({
      userId: distributionGrants.userId,
      boostCap: distributionGrants.boostCap,
    })
    .from(distributionGrants)
    .where(
      and(
        inArray(distributionGrants.userId, ids),
        eq(distributionGrants.status, "active"),
        lte(distributionGrants.startsAt, at),
        or(
          isNull(distributionGrants.endsAt),
          gte(distributionGrants.endsAt, at),
        ),
      ),
    )
    .orderBy(asc(distributionGrants.boostCap));
  for (const row of rows)
    if (!result.has(row.userId)) result.set(row.userId, row.boostCap);
  return result;
}
