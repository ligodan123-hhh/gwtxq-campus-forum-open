import { and, eq, inArray, or } from "drizzle-orm";
import { z } from "zod";

import { BADGE_DEFINITION_MAP } from "@/lib/badges";
import { ApiError, withApi } from "@/lib/server/api-response";
import { requireCampusMember } from "@/lib/server/auth/session";
import { getDatabase } from "@/lib/server/db/client";
import { badgeShowcaseSlots, userBadges } from "@/lib/server/db/schema";

const singleSchema = z.object({
  badgeId: z.string().min(1),
  slot: z.number().int().min(1).max(3).nullable().optional(),
  visible: z.boolean().optional(),
});

const batchSchema = z
  .object({
    slots: z
      .array(
        z.object({
          slot: z.union([z.literal(1), z.literal(2), z.literal(3)]),
          badgeId: z.string().min(1).nullable(),
        }),
      )
      .length(3),
  })
  .superRefine(({ slots }, context) => {
    if (new Set(slots.map((entry) => entry.slot)).size !== 3)
      context.addIssue({
        code: "custom",
        message: "三个展示位必须各出现一次。",
      });
    const badgeIds = slots
      .map((entry) => entry.badgeId)
      .filter((badgeId): badgeId is string => Boolean(badgeId));
    if (new Set(badgeIds).size !== badgeIds.length)
      context.addIssue({
        code: "custom",
        message: "同一枚徽章不能重复展示。",
      });
  });

const schema = z.union([singleSchema, batchSchema]);

export async function PATCH(request: Request) {
  return withApi(async () => {
    const viewer = await requireCampusMember();
    const input = schema.parse(await request.json());
    const db = getDatabase();

    if ("slots" in input) {
      const badgeIds = input.slots
        .map((entry) => entry.badgeId)
        .filter((badgeId): badgeId is string => Boolean(badgeId));
      const records = badgeIds.length
        ? await db
            .select()
            .from(userBadges)
            .where(
              and(
                eq(userBadges.userId, viewer.user.id),
                inArray(userBadges.badgeId, badgeIds),
              ),
            )
        : [];
      const recordsByBadgeId = new Map(
        records.map((record) => [record.badgeId, record]),
      );

      for (const badgeId of badgeIds) {
        const definition = BADGE_DEFINITION_MAP.get(badgeId);
        if (!definition || definition.showcasePolicy !== "public_optional")
          throw new ApiError(
            400,
            "badge_not_showcaseable",
            "身份认证、圈内角色和功能资格不占用成就展示位。",
          );
        const record = recordsByBadgeId.get(badgeId);
        if (!record || record.level < 1 || record.status !== "active")
          throw new ApiError(
            409,
            "badge_locked",
            "展示柜中包含尚未解锁或已经失效的徽章。",
          );
      }

      await db.transaction(async (tx) => {
        await tx
          .delete(badgeShowcaseSlots)
          .where(eq(badgeShowcaseSlots.userId, viewer.user.id));
        if (badgeIds.length)
          await tx
            .update(userBadges)
            .set({ visible: true, updatedAt: new Date() })
            .where(
              and(
                eq(userBadges.userId, viewer.user.id),
                inArray(userBadges.badgeId, badgeIds),
              ),
            );
        const selected = input.slots.filter(
          (
            entry,
          ): entry is { slot: 1 | 2 | 3; badgeId: string } =>
            Boolean(entry.badgeId),
        );
        if (selected.length)
          await tx.insert(badgeShowcaseSlots).values(
            selected.map((entry) => ({
              userId: viewer.user.id,
              slot: entry.slot,
              badgeId: entry.badgeId,
            })),
          );
      });
      return { updated: true, slots: input.slots };
    }

    const definition = BADGE_DEFINITION_MAP.get(input.badgeId);
    if (!definition || definition.showcasePolicy !== "public_optional")
      throw new ApiError(
        400,
        "badge_not_showcaseable",
        "身份认证、圈内角色和功能资格不占用成就展示位。",
      );
    const [record] = await db
      .select()
      .from(userBadges)
      .where(
        and(
          eq(userBadges.userId, viewer.user.id),
          eq(userBadges.badgeId, input.badgeId),
        ),
      )
      .limit(1);
    if (!record || record.level < 1 || record.status !== "active")
      throw new ApiError(409, "badge_locked", "尚未解锁该徽章。");
    if (input.visible === false && input.slot)
      throw new ApiError(400, "invalid_showcase", "隐藏徽章不能同时佩戴。");

    await db.transaction(async (tx) => {
      if (input.visible !== undefined)
        await tx
          .update(userBadges)
          .set({ visible: input.visible, updatedAt: new Date() })
          .where(
            and(
              eq(userBadges.userId, viewer.user.id),
              eq(userBadges.badgeId, input.badgeId),
            ),
          );
      if (input.visible === false || input.slot === null)
        await tx
          .delete(badgeShowcaseSlots)
          .where(
            and(
              eq(badgeShowcaseSlots.userId, viewer.user.id),
              eq(badgeShowcaseSlots.badgeId, input.badgeId),
            ),
          );
      if (input.slot) {
        const targetSlotNumber = input.slot;
        const existingSlots = await tx
          .select()
          .from(badgeShowcaseSlots)
          .where(
            and(
              eq(badgeShowcaseSlots.userId, viewer.user.id),
              or(
                eq(badgeShowcaseSlots.badgeId, input.badgeId),
                eq(badgeShowcaseSlots.slot, targetSlotNumber),
              ),
            ),
          );
        const selectedPreviousSlot = existingSlots.find(
          (slot) => slot.badgeId === input.badgeId,
        )?.slot;
        const targetSlot = existingSlots.find(
          (slot) => slot.slot === targetSlotNumber && slot.badgeId !== input.badgeId,
        );
        await tx
          .delete(badgeShowcaseSlots)
          .where(
            and(
              eq(badgeShowcaseSlots.userId, viewer.user.id),
              or(
                eq(badgeShowcaseSlots.badgeId, input.badgeId),
                eq(badgeShowcaseSlots.slot, targetSlotNumber),
              ),
            ),
          );
        if (targetSlot && selectedPreviousSlot) {
          await tx
            .insert(badgeShowcaseSlots)
            .values({
              userId: viewer.user.id,
              slot: selectedPreviousSlot,
              badgeId: targetSlot.badgeId,
            })
            .onConflictDoUpdate({
              target: [badgeShowcaseSlots.userId, badgeShowcaseSlots.slot],
              set: { badgeId: targetSlot.badgeId, updatedAt: new Date() },
            });
        }
        await tx
          .insert(badgeShowcaseSlots)
          .values({
            userId: viewer.user.id,
            slot: targetSlotNumber,
            badgeId: input.badgeId,
          })
          .onConflictDoUpdate({
            target: [badgeShowcaseSlots.userId, badgeShowcaseSlots.slot],
            set: { badgeId: input.badgeId, updatedAt: new Date() },
          });
      }
    });
    return { updated: true };
  });
}
