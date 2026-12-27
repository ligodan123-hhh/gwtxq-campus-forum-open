import { and, eq, sql } from "drizzle-orm";

import {
  CIRCUIT_BREAKER_DEFINITIONS,
  type CircuitBreakerKey,
  type CircuitBreakerViewModel,
} from "@/lib/circuit-breakers";
import { getDatabase } from "@/lib/server/db/client";
import {
  platformAuditLogs,
  platformCircuitBreakers,
  staffAccounts,
} from "@/lib/server/db/schema";

export async function syncCircuitBreakers() {
  await getDatabase()
    .insert(platformCircuitBreakers)
    .values(CIRCUIT_BREAKER_DEFINITIONS.map((item) => ({ key: item.key })))
    .onConflictDoNothing();
}

export async function isCircuitBreakerBlocked(key: CircuitBreakerKey) {
  const [row] = await getDatabase()
    .select({ blocked: platformCircuitBreakers.blocked })
    .from(platformCircuitBreakers)
    .where(eq(platformCircuitBreakers.key, key))
    .limit(1);
  return row?.blocked ?? false;
}

export async function listCircuitBreakers(): Promise<CircuitBreakerViewModel[]> {
  await syncCircuitBreakers();
  const rows = await getDatabase()
    .select({ item: platformCircuitBreakers, staff: staffAccounts })
    .from(platformCircuitBreakers)
    .leftJoin(staffAccounts, eq(staffAccounts.id, platformCircuitBreakers.updatedByStaffId));
  const byKey = new Map(rows.map((row) => [row.item.key, row]));
  return CIRCUIT_BREAKER_DEFINITIONS.map((definition) => {
    const row = byKey.get(definition.key);
    return {
      ...definition,
      blocked: row?.item.blocked ?? false,
      reason: row?.item.reason ?? "",
      version: row?.item.version ?? 1,
      updatedAt: row?.item.updatedAt.toISOString() ?? null,
      updatedBy: row?.staff?.displayName ?? null,
    };
  });
}

export async function setCircuitBreaker(input: {
  key: CircuitBreakerKey;
  blocked: boolean;
  reason: string;
  actorStaffId: string;
  expectedVersion: number;
  idempotencyKey: string;
}) {
  await syncCircuitBreakers();
  const db = getDatabase();
  await db.transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(platformCircuitBreakers)
      .where(eq(platformCircuitBreakers.key, input.key))
      .limit(1);
    if (!current) throw new Error("circuit_breaker_missing");
    if (current.lastIdempotencyKey === input.idempotencyKey) return;
    if (current.version !== input.expectedVersion) throw new Error("circuit_breaker_version_conflict");
    const now = new Date();
    const [updated] = await tx
      .update(platformCircuitBreakers)
      .set({
        blocked: input.blocked,
        reason: input.reason,
        version: sql`${platformCircuitBreakers.version} + 1`,
        lastIdempotencyKey: input.idempotencyKey,
        updatedByStaffId: input.actorStaffId,
        updatedAt: now,
      })
      .where(
        and(
          eq(platformCircuitBreakers.key, input.key),
          eq(platformCircuitBreakers.version, input.expectedVersion),
        ),
      )
      .returning({ key: platformCircuitBreakers.key });
    if (!updated) throw new Error("circuit_breaker_version_conflict");
    await tx.insert(platformAuditLogs).values({
      actorStaffId: input.actorStaffId,
      capability: "platform.admin",
      action: "circuit_breaker.updated",
      scopeType: "global",
      targetType: "circuit_breaker",
      targetId: input.key,
      idempotencyKey: input.idempotencyKey,
      reason: input.reason,
      metadata: { before: current.blocked, after: input.blocked },
    });
  });
  return listCircuitBreakers();
}
