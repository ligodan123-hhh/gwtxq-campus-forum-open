import { and, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";

import { CIRCLE_CREATION_RULES } from "@/lib/circle-governance";
import { ApiError } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import {
  circleOwnershipInvitations,
  circleOwnershipTransfers,
  circles,
  conversations,
  platformAuditLogs,
  posts,
} from "@/lib/server/db/schema";

export type CircleLifecycleStatus = "active" | "archived";
export type CircleLifecycleActor =
  | { kind: "user"; id: string }
  | { kind: "staff"; id: string };

export const activeCircleCondition = eq(circles.lifecycleStatus, "active");

export const discoverableCircleCondition = and(
  activeCircleCondition,
  eq(circles.visibility, "public"),
  eq(circles.auditStatus, "approved"),
);

/** Feed/search may keep posts without a circle, but never newly distribute archived-circle posts. */
export const postHasActiveCircleSourceCondition = or(
  isNull(posts.circleId),
  eq(circles.lifecycleStatus, "active"),
);

export function circleAllowsNewActivity(circle: {
  lifecycleStatus: CircleLifecycleStatus;
  auditStatus: string;
  visibility: string;
}) {
  return (
    circle.lifecycleStatus === "active" &&
    circle.auditStatus === "approved" &&
    circle.visibility === "public"
  );
}

export async function transitionCircleLifecycle(input: {
  circleId: string;
  action: "archive" | "restore";
  actor: CircleLifecycleActor;
  reason: string;
  idempotencyKey: string;
  expectedOwnerId?: string;
}) {
  const db = getDatabase();
  return db.transaction(async (tx) => {
    const duplicate = await tx
      .select({ id: platformAuditLogs.id })
      .from(platformAuditLogs)
      .where(eq(platformAuditLogs.idempotencyKey, input.idempotencyKey))
      .limit(1);

    await tx.execute(
      sql`select id from circles where id = ${input.circleId}::uuid for update`,
    );
    const [circle] = await tx
      .select()
      .from(circles)
      .where(eq(circles.id, input.circleId))
      .limit(1);
    if (!circle) throw new ApiError(404, "not_found", "圈子不存在。");
    if (circle.official || !circle.ownerId) {
      throw new ApiError(
        409,
        "system_circle_lifecycle_fixed",
        "系统功能圈不能通过用户圈生命周期操作关闭。",
      );
    }
    if (input.expectedOwnerId && circle.ownerId !== input.expectedOwnerId) {
      throw new ApiError(403, "circle_owner_required", "只有圈主可以删除自己的圈子。");
    }

    const targetStatus: CircleLifecycleStatus =
      input.action === "archive" ? "archived" : "active";
    if (duplicate.length || circle.lifecycleStatus === targetStatus) {
      return { ...circle, changed: false };
    }

    if (
      input.action === "restore" &&
      ["pending", "approved"].includes(circle.auditStatus)
    ) {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext(${`circle-owner:${circle.ownerId}`}))`,
      );
      const activeOwnedCount = await tx.$count(
        circles,
        and(
          eq(circles.ownerId, circle.ownerId),
          eq(circles.lifecycleStatus, "active"),
          inArray(circles.auditStatus, ["pending", "approved"]),
          ne(circles.id, circle.id),
        ),
      );
      if (activeOwnedCount >= CIRCLE_CREATION_RULES.maxOwned) {
        throw new ApiError(
          409,
          "circle_restore_quota_conflict",
          "圈主已经有一个使用中的圈子，请先处理现有圈子后再恢复。",
        );
      }
    }

    const now = new Date();
    const [updated] = await tx
      .update(circles)
      .set(
        input.action === "archive"
          ? {
              lifecycleStatus: "archived",
              archivedAt: now,
              archiveReason: input.reason,
              updatedAt: now,
            }
          : {
              lifecycleStatus: "active",
              archivedAt: null,
              archiveReason: "",
              updatedAt: now,
            },
      )
      .where(eq(circles.id, circle.id))
      .returning();

    await tx
      .update(conversations)
      .set({
        closedAt: input.action === "archive" ? now : null,
        updatedAt: now,
      })
      .where(
        and(
          eq(conversations.circleId, circle.id),
          eq(conversations.type, "group"),
        ),
      );

    if (input.action === "archive") {
      const transfers = await tx
        .update(circleOwnershipTransfers)
        .set({ status: "cancelled" })
        .where(
          and(
            eq(circleOwnershipTransfers.circleId, circle.id),
            eq(circleOwnershipTransfers.status, "pending"),
          ),
        )
        .returning({ id: circleOwnershipTransfers.id });
      if (transfers.length) {
        await tx
          .update(circleOwnershipInvitations)
          .set({ status: "cancelled", respondedAt: now })
          .where(
            and(
              inArray(
                circleOwnershipInvitations.transferId,
                transfers.map((transfer) => transfer.id),
              ),
              eq(circleOwnershipInvitations.status, "pending"),
            ),
          );
      }
    }

    await tx.insert(platformAuditLogs).values({
      actorId: input.actor.kind === "user" ? input.actor.id : null,
      actorStaffId: input.actor.kind === "staff" ? input.actor.id : null,
      capability:
        input.action === "archive" ? "circle.archive" : "circle.restore",
      action: `circle.lifecycle.${input.action === "archive" ? "archived" : "restored"}`,
      scopeType: "circle",
      scopeId: circle.id,
      targetType: "circle",
      targetId: circle.id,
      idempotencyKey: input.idempotencyKey,
      reason: input.reason,
      metadata: {
        from: circle.lifecycleStatus,
        to: targetStatus,
        visibility: circle.visibility,
        auditStatus: circle.auditStatus,
      },
    });

    if (!updated) throw new ApiError(409, "circle_lifecycle_conflict", "圈子状态更新失败，请重试。");
    return { ...updated, changed: true };
  });
}
