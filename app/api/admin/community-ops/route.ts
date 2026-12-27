import { eq } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import {
  addContentOperation,
  grantDesignation,
  grantDistribution,
  listContentOperations,
  listDesignations,
  listDistributionGrants,
  withdrawContentOperation,
  withdrawDesignation,
  withdrawDistribution,
} from "@/lib/server/community-ops";
import { getDatabase } from "@/lib/server/db/client";
import { users } from "@/lib/server/db/schema";
import { requirePlatformCapability } from "@/lib/server/management-authorization";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const isoDate = z
  .string()
  .datetime()
  .nullable()
  .optional()
  .transform((value) => (value ? new Date(value) : null));

// A subject may be supplied either as a user uuid or a handle; at least one
// is enforced when the action is handled.
const subjectFields = {
  userId: z.string().uuid().optional(),
  handle: z.string().trim().min(2).max(60).optional(),
};

const actionSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("add_content_op"),
      postId: z.string().uuid(),
      slot: z.enum(["home_featured", "circle_pinned", "recommended"]),
      circleId: z.string().uuid().nullable().optional(),
      reason: z.string().trim().min(2).max(500),
      weight: z.number().int().min(1).max(10).optional(),
      startsAt: isoDate,
      endsAt: isoDate,
    }),
  z.object({
    action: z.literal("withdraw_content_op"),
    id: z.string().uuid(),
    reason: z.string().trim().min(2).max(500),
  }),
  z.object({
    ...subjectFields,
    action: z.literal("grant_designation"),
    type: z.enum([
      "platform_official",
      "verified_creator",
      "campus_institution",
    ]),
    reason: z.string().trim().min(2).max(500),
    startsAt: isoDate,
    endsAt: isoDate,
  }),
  z.object({
    action: z.literal("withdraw_designation"),
    id: z.string().uuid(),
    reason: z.string().trim().min(2).max(500),
  }),
  z.object({
    ...subjectFields,
    action: z.literal("grant_distribution"),
    reason: z.string().trim().min(2).max(500),
    boostCap: z.number().int().min(0).max(100),
    startsAt: isoDate,
    endsAt: isoDate,
  }),
  z.object({
    action: z.literal("withdraw_distribution"),
    id: z.string().uuid(),
    reason: z.string().trim().min(2).max(500),
  }),
]);

async function resolveSubject(input: {
  userId?: string;
  handle?: string;
}): Promise<string> {
  if (input.userId) return input.userId;
  const [row] = await getDatabase()
    .select({ id: users.id })
    .from(users)
    .where(eq(users.handle, input.handle!.trim().toLowerCase()))
    .limit(1);
  if (!row)
    throw new ApiError(404, "subject_user_not_found", "没有找到该用户。");
  return row.id;
}

export async function GET() {
  return withApi(async () => {
    await requirePlatformCapability("content.recommend");
    const [contentOps, designations, distribution] = await Promise.all([
      listContentOperations(),
      listDesignations(),
      listDistributionGrants(),
    ]);
    return { contentOps, designations, distribution };
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const input = actionSchema.parse(await request.json());

    if (input.action === "add_content_op") {
      const staff = await requirePlatformCapability(
        input.slot === "circle_pinned" ? "content.pin" : "content.recommend",
      );
      if (input.slot === "circle_pinned" && !input.circleId)
        throw new ApiError(400, "circle_required", "圈子置顶必须指定圈子。");
      await addContentOperation({
        postId: input.postId,
        slot: input.slot,
        circleId: input.circleId ?? null,
        reason: input.reason,
        weight: input.weight,
        startsAt: input.startsAt,
        endsAt: input.endsAt,
        actorStaffId: staff.staffAccount.id,
      });
      return { ok: true };
    }
    if (input.action === "withdraw_content_op") {
      const staff = await requirePlatformCapability("content.recommend");
      await withdrawContentOperation({
        id: input.id,
        actorStaffId: staff.staffAccount.id,
        reason: input.reason,
      });
      return { ok: true };
    }
    if (
      input.action === "grant_designation" ||
      input.action === "withdraw_designation"
    ) {
      const staff = await requirePlatformCapability(
        "account.designation.manage",
      );
      if (input.action === "grant_designation") {
        const userId = await resolveSubject(input);
        await grantDesignation({
          userId,
          type: input.type,
          reason: input.reason,
          startsAt: input.startsAt,
          endsAt: input.endsAt,
          actorStaffId: staff.staffAccount.id,
        });
      } else {
        await withdrawDesignation({
          id: input.id,
          actorStaffId: staff.staffAccount.id,
          reason: input.reason,
        });
      }
      return { ok: true };
    }

    const staff = await requirePlatformCapability(
      "account.distribution.manage",
    );
    if (input.action === "grant_distribution") {
      const userId = await resolveSubject(input);
      await grantDistribution({
        userId,
        reason: input.reason,
        boostCap: input.boostCap,
        startsAt: input.startsAt,
        endsAt: input.endsAt,
        actorStaffId: staff.staffAccount.id,
      });
    } else {
      await withdrawDistribution({
        id: input.id,
        actorStaffId: staff.staffAccount.id,
        reason: input.reason,
      });
    }
    return { ok: true };
  });
}
