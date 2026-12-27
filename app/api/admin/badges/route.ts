import { desc, eq, like, or } from "drizzle-orm";
import { z } from "zod";

import { BADGE_DEFINITIONS } from "@/lib/badges";
import {
  isManualBadgeIcon,
  isManualBadgeStyle,
  toManualBadgeId,
} from "@/lib/manual-badge-presets";
import { ApiError, withApi } from "@/lib/server/api-response";
import {
  grantManagedBadge,
  revokeManagedBadge,
  syncBadgeDefinitions,
} from "@/lib/server/badge-engine";
import { getDatabase } from "@/lib/server/db/client";
import {
  badgeAuditLogs,
  badgeDefinitions,
  profiles,
  userBadges,
  users,
} from "@/lib/server/db/schema";
import { requirePlatformCapability } from "@/lib/server/management-authorization";

const mutationSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("grant"),
    userId: z.string().uuid(),
    badgeId: z.string().min(1).max(80),
    reason: z.string().trim().min(4).max(500),
    expiresAt: z.string().datetime().nullable().optional(),
  }),
  z.object({
    action: z.literal("revoke"),
    userId: z.string().uuid(),
    badgeId: z.string().min(1).max(80),
    reason: z.string().trim().min(4).max(500),
  }),
  z.object({
    action: z.literal("grant_batch"),
    userIds: z.array(z.string().uuid()).min(1).max(50),
    badgeId: z.string().min(1).max(80),
    reason: z.string().trim().min(4).max(500),
    expiresAt: z.string().datetime().nullable().optional(),
  }),
]);

const definitionSchema = z.object({
  action: z.enum(["create_definition", "withdraw_definition"]),
  // create fields
  key: z.string().trim().min(2).max(48).optional(),
  name: z.string().trim().min(2).max(40).optional(),
  description: z.string().trim().min(2).max(200).optional(),
  icon: z.string().optional(),
  style: z.string().optional(),
  defaultValidityDays: z.number().int().min(1).max(3650).nullable().optional(),
  // withdraw field
  badgeId: z.string().min(1).max(80).optional(),
  reason: z.string().trim().min(4).max(500),
});

export async function GET(request: Request) {
  return withApi(async () => {
    await requirePlatformCapability("badge.read");
    const url = new URL(request.url);
    const query = url.searchParams.get("user")?.trim().toLowerCase();
    const q = url.searchParams.get("q")?.trim().toLowerCase();
    await syncBadgeDefinitions();
    const db = getDatabase();
    const manualDefinitions = await db
      .select()
      .from(badgeDefinitions)
      .where(eq(badgeDefinitions.grantMode, "manual"))
      .orderBy(desc(badgeDefinitions.id));
    // Lightweight substring candidate search (handle / nickname) for batch grant.
    if (q && q.length >= 1) {
      const likePattern = `%${q}%`;
      const candidates = await db
        .select({
          id: users.id,
          handle: users.handle,
          nickname: profiles.nickname,
        })
        .from(users)
        .innerJoin(profiles, eq(profiles.userId, users.id))
        .where(
          or(
            like(users.handle, likePattern),
            like(profiles.nickname, likePattern),
          ),
        )
        .limit(20);
      return {
        definitions: BADGE_DEFINITIONS,
        manualDefinitions,
        candidates,
        subject: null,
        grants: [],
        audit: [],
      };
    }
    if (!query)
      return {
        definitions: BADGE_DEFINITIONS,
        manualDefinitions,
        candidates: [],
        subject: null,
        grants: [],
        audit: [],
      };
    const [subject] = await db
      .select({ id: users.id, handle: users.handle, nickname: profiles.nickname })
      .from(users)
      .innerJoin(profiles, eq(profiles.userId, users.id))
      .where(eq(users.handle, query))
      .limit(1);
    if (!subject) throw new ApiError(404, "user_not_found", "没有找到该用户。");
    const [grants, audit] = await Promise.all([
      db.select().from(userBadges).where(eq(userBadges.userId, subject.id)),
      db
        .select()
        .from(badgeAuditLogs)
        .where(eq(badgeAuditLogs.userId, subject.id))
        .orderBy(desc(badgeAuditLogs.createdAt))
        .limit(100),
    ]);
    return {
      definitions: BADGE_DEFINITIONS,
      manualDefinitions,
      subject,
      grants,
      audit,
    };
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const raw = await request.json();
    if (
      raw?.action === "create_definition" ||
      raw?.action === "withdraw_definition"
    ) {
      const input = definitionSchema.parse(raw);
      const staff = await requirePlatformCapability(
        "badge.definition.manage",
      );
      const db = getDatabase();
      if (input.action === "create_definition") {
        const id = toManualBadgeId(input.key ?? "");
        if (!id)
          throw new ApiError(400, "invalid_badge_key", "徽章标识不合法。");
        if (!isManualBadgeIcon(input.icon))
          throw new ApiError(400, "invalid_badge_icon", "图标必须来自安全预设。");
        const style = isManualBadgeStyle(input.style) ? input.style : "slate";
        const [existing] = await db
          .select({ id: badgeDefinitions.id })
          .from(badgeDefinitions)
          .where(eq(badgeDefinitions.id, id))
          .limit(1);
        if (existing)
          throw new ApiError(409, "badge_definition_exists", "该徽章标识已存在。");
        await db.insert(badgeDefinitions).values({
          id,
          name: input.name!,
          category: "achievement",
          kind: "achievement",
          group: "community",
          showcasePolicy: "public_optional",
          actionKind: "none",
          publicDescription: input.description!,
          grantMode: "manual",
          defaultValidityDays: input.defaultValidityDays ?? null,
          description: input.description!,
          criteriaText: "",
          unit: "枚",
          motif: input.icon,
          stylePreset: style,
          tiers: [],
          version: 1,
          active: true,
        });
        return { ok: true, id };
      }
      // withdraw_definition: deactivate (never delete history/grants)
      await db
        .update(badgeDefinitions)
        .set({ active: false })
        .where(eq(badgeDefinitions.id, input.badgeId!));
      return { ok: true };
    }

    const input = mutationSchema.parse(raw);
    const staff = await requirePlatformCapability(
      input.action === "revoke" ? "badge.revoke" : "badge.grant",
    );
    try {
      if (input.action === "grant") {
        await grantManagedBadge({
          userId: input.userId,
          badgeId: input.badgeId,
          actorStaffId: staff.staffAccount.id,
          reason: input.reason,
          expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
        });
        return { ok: true, succeeded: 1, failed: [] };
      }
      if (input.action === "revoke") {
        await revokeManagedBadge({
          userId: input.userId,
          badgeId: input.badgeId,
          actorStaffId: staff.staffAccount.id,
          reason: input.reason,
        });
        return { ok: true, succeeded: 1, failed: [] };
      }
      // grant_batch: idempotent per-user; collect partial failures instead of aborting the whole batch.
      const failed: Array<{ userId: string; error: string }> = [];
      let succeeded = 0;
      for (const userId of input.userIds) {
        try {
          await grantManagedBadge({
            userId,
            badgeId: input.badgeId,
            actorStaffId: staff.staffAccount.id,
            reason: input.reason,
            expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
          });
          succeeded += 1;
        } catch (error) {
          failed.push({
            userId,
            error: error instanceof Error ? error.message : "grant_failed",
          });
        }
      }
      return { ok: failed.length === 0, succeeded, failed };
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === "badge_not_manually_grantable"
      )
        throw new ApiError(
          409,
          "badge_not_manually_grantable",
          "该徽章由身份、角色或自动规则派生，不能人工发放。",
        );
      if (error instanceof Error && error.message === "subject_user_not_found")
        throw new ApiError(404, "user_not_found", "没有找到该用户。");
      throw error;
    }
  });
}
