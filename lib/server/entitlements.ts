import { and, desc, eq, gt, isNull, or } from "drizzle-orm";

import type { EntitlementViewModel } from "@/lib/identity-recognition";
import { getDatabase } from "@/lib/server/db/client";
import {
  capabilityEntitlementAuditLogs,
  capabilityEntitlements,
} from "@/lib/server/db/schema";

function toViewModel(
  row: typeof capabilityEntitlements.$inferSelect,
): EntitlementViewModel {
  const expired = Boolean(row.expiresAt && row.expiresAt <= new Date());
  return {
    id: row.id,
    key: row.key,
    quantity: row.quantity,
    status: row.status === "revoked" ? "revoked" : expired ? "expired" : row.status,
    source: row.source,
    reason: row.reason,
    startsAt: row.startsAt.toISOString(),
    expiresAt: row.expiresAt?.toISOString() ?? null,
  };
}

export async function readEntitlements(userId: string, includeInactive = false) {
  const rows = await getDatabase()
    .select()
    .from(capabilityEntitlements)
    .where(
      and(
        eq(capabilityEntitlements.userId, userId),
        includeInactive ? undefined : eq(capabilityEntitlements.status, "active"),
        includeInactive
          ? undefined
          : or(
              isNull(capabilityEntitlements.expiresAt),
              gt(capabilityEntitlements.expiresAt, new Date()),
            ),
      ),
    )
    .orderBy(desc(capabilityEntitlements.createdAt));
  return rows.map(toViewModel);
}

export async function grantEntitlement(input: {
  userId: string;
  key: string;
  quantity?: number;
  reason: string;
  actorStaffId: string;
  expiresAt?: Date | null;
  sourceId?: string;
}) {
  const db = getDatabase();
  return db.transaction(async (tx) => {
    const [created] = await tx
      .insert(capabilityEntitlements)
      .values({
        userId: input.userId,
        key: input.key,
        quantity: Math.max(1, input.quantity ?? 1),
        source: "admin",
        sourceId: input.sourceId,
        grantedByStaffId: input.actorStaffId,
        reason: input.reason,
        expiresAt: input.expiresAt ?? null,
      })
      .returning();
    if (!created) throw new Error("entitlement_not_created");
    await tx.insert(capabilityEntitlementAuditLogs).values({
      entitlementId: created.id,
      actorStaffId: input.actorStaffId,
      action: "granted",
      reason: input.reason,
      after: created,
    });
    return toViewModel(created);
  });
}

export async function revokeEntitlement(input: {
  entitlementId: string;
  actorStaffId: string;
  reason: string;
}) {
  const db = getDatabase();
  return db.transaction(async (tx) => {
    const [before] = await tx
      .select()
      .from(capabilityEntitlements)
      .where(eq(capabilityEntitlements.id, input.entitlementId))
      .limit(1);
    if (!before) throw new Error("entitlement_not_found");
    const [updated] = await tx
      .update(capabilityEntitlements)
      .set({
        status: "revoked",
        revokedAt: new Date(),
        revokedReason: input.reason,
        updatedAt: new Date(),
      })
      .where(eq(capabilityEntitlements.id, input.entitlementId))
      .returning();
    if (!updated) throw new Error("entitlement_not_updated");
    await tx.insert(capabilityEntitlementAuditLogs).values({
      entitlementId: updated.id,
      actorStaffId: input.actorStaffId,
      action: "revoked",
      reason: input.reason,
      before,
      after: updated,
    });
    return toViewModel(updated);
  });
}
