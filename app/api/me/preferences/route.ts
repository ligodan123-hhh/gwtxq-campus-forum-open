import { eq, sql } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import { requireViewer } from "@/lib/server/auth/session";
import { getDatabase } from "@/lib/server/db/client";
import { userPreferences } from "@/lib/server/db/schema";
import { getMembershipForUser } from "@/lib/server/membership";
import { isThemeAvailable, THEME_KEYS } from "@/lib/themes";
import { isReservedNotificationPreferenceKey } from "@/lib/notification-preferences";

const schema = z.object({
  theme: z.enum(THEME_KEYS).optional(),
  feedLayout: z.enum(["comfortable", "compact"]).optional(),
  privacy: z.preprocess(value => value && typeof value === "object" && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).filter(([key]) => !isReservedNotificationPreferenceKey(key))) : value, z.object({
    dmPermission: z.enum(["everyone", "following", "sameCircle", "none"]).optional(),
    profileVisibility: z.enum(["public", "followers", "private"]).optional(),
    followPermission: z.enum(["everyone", "sameCircle", "none"]).optional(),
    followingListVisibility: z.enum(["public", "followers", "private"]).optional(),
    followerListVisibility: z.enum(["public", "followers", "private"]).optional(),
  }).catchall(z.boolean()).optional()),
  mutedSources: z.array(z.string()).optional(),
  mutedTypes: z.array(z.string()).optional(),
});

function projectPreferences(row: typeof userPreferences.$inferSelect | undefined) {
  if (!row) return row;
  const privacy = Object.fromEntries(Object.entries(row.privacy).filter(([key, value]) =>
    !isReservedNotificationPreferenceKey(key) && (typeof value === "boolean" ||
      (["dmPermission", "profileVisibility", "followPermission", "followingListVisibility", "followerListVisibility"].includes(key) && typeof value === "string"))));
  return { ...row, privacy };
}

export async function GET() {
  return withApi(async () => {
    const viewer = await requireViewer();
    const [row] = await getDatabase().select().from(userPreferences).where(eq(userPreferences.userId, viewer.user.id)).limit(1);
    if (row) return projectPreferences(row);
    const [created] = await getDatabase()
      .insert(userPreferences)
      .values({ userId: viewer.user.id })
      .onConflictDoNothing()
      .returning();
    if (created) return projectPreferences(created);
    const [existing] = await getDatabase()
      .select()
      .from(userPreferences)
      .where(eq(userPreferences.userId, viewer.user.id))
      .limit(1);
    return projectPreferences(existing);
  });
}

export async function PATCH(request: Request) {
  return withApi(async () => {
    const viewer = await requireViewer();
    const input = schema.parse(await request.json());
    if (input.theme) {
      const membership = await getMembershipForUser(viewer.user.id);
      if (!isThemeAvailable(input.theme, membership.tier)) {
        throw new ApiError(
          403,
          "theme_membership_required",
          "当前会员方案未包含该主题。",
        );
      }
    }
    const [row] = await getDatabase()
      .insert(userPreferences)
      .values({
        userId: viewer.user.id,
        ...input,
        ...(input.privacy
          ? { privacy: input.privacy }
          : {}),
      })
      .onConflictDoUpdate({
        target: userPreferences.userId,
        set: {
          ...input,
          ...(input.privacy
            ? { privacy: sql`${userPreferences.privacy} || ${JSON.stringify(input.privacy)}::jsonb` }
            : {}),
          updatedAt: new Date(),
        },
      })
      .returning();
    return projectPreferences(row);
  });
}
