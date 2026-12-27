import { and, eq } from "drizzle-orm";

import { ApiError, withApi } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import {
  badgeDefinitions,
  badgeShowcaseSlots,
  profiles,
  userBadges,
} from "@/lib/server/db/schema";
import { requireCampusMember } from "@/lib/server/auth/session";
import { requireProfileAccess } from "@/lib/server/profile-visibility";
import { BADGE_DEFINITION_MAP } from "@/lib/badges";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withApi(async () => {
    const { id } = await params;
    const access = await requireProfileAccess(
      id,
      (await requireCampusMember()).user.id,
    );
    if (access.privacy.showBadges === false && !access.owner)
      return { profile: { userId: id, nickname: "同学" }, items: [] };
    const [profile] = await getDatabase()
      .select({ userId: profiles.userId, nickname: profiles.nickname })
      .from(profiles)
      .where(eq(profiles.userId, id))
      .limit(1);
    if (!profile) throw new ApiError(404, "not_found", "用户不存在。");
    const rows = await getDatabase()
      .select({ badge: badgeDefinitions, record: userBadges })
      .from(userBadges)
      .innerJoin(badgeDefinitions, eq(badgeDefinitions.id, userBadges.badgeId))
      .where(
        and(
          eq(userBadges.userId, id),
          eq(userBadges.visible, true),
          eq(userBadges.status, "active"),
          eq(badgeDefinitions.active, true),
        ),
      );
    const slots = await getDatabase()
      .select()
      .from(badgeShowcaseSlots)
      .where(eq(badgeShowcaseSlots.userId, id));
    return {
      profile,
      items: rows
        .flatMap(({ badge, record }) => {
          const definition = BADGE_DEFINITION_MAP.get(badge.id);
          return definition ? [{ definition, record }] : [];
        })
        .filter(
          ({ definition, record }) =>
            record.level > 0 &&
            definition.showcasePolicy === "public_optional" &&
            definition.kind !== "certification" &&
            definition.kind !== "role",
        )
        .map(({ definition, record }) => ({
          definition,
          level: record.level,
          slot:
            slots.find((slot) => slot.badgeId === definition.id)?.slot ?? null,
          primary: slots.some(
            (slot) => slot.badgeId === definition.id && slot.slot === 1,
          ),
          awardedAt: record.awardedAt,
        })),
    };
  });
}
