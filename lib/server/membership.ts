import { and, eq, gt, inArray, isNull, or } from "drizzle-orm";

import {
  membershipView,
  type MembershipTier,
  type MembershipViewModel,
} from "@/lib/membership";
import { getDatabase } from "@/lib/server/db/client";
import { capabilityEntitlements } from "@/lib/server/db/schema";
import { isPlatformFeaturePublic } from "@/lib/server/feature-flags";

export async function getMembershipForUser(
  userId: string,
  now = new Date(),
): Promise<MembershipViewModel> {
  const rows = await getDatabase()
    .select({
      key: capabilityEntitlements.key,
      expiresAt: capabilityEntitlements.expiresAt,
    })
    .from(capabilityEntitlements)
    .where(
      and(
        eq(capabilityEntitlements.userId, userId),
        eq(capabilityEntitlements.status, "active"),
        or(
          isNull(capabilityEntitlements.expiresAt),
          gt(capabilityEntitlements.expiresAt, now),
        ),
      ),
    );

  const tier: MembershipTier = rows.some((item) => item.key === "personal.pro")
    ? "pro"
    : rows.some((item) => item.key === "personal.plus")
      ? "plus"
      : "free";
  const selectedKey = tier === "pro" ? "personal.pro" : "personal.plus";
  const relevantExpiries = rows
    .filter((item) => item.key === selectedKey)
    .map((item) => item.expiresAt)
    .filter((item): item is Date => Boolean(item));
  const expiresAt = relevantExpiries.length
    ? new Date(Math.max(...relevantExpiries.map((item) => item.getTime()))).toISOString()
    : null;

  return membershipView(tier, expiresAt);
}

export async function getPublicMembershipSummary(
  userIds: string[],
  now = new Date(),
) {
  const ids = [...new Set(userIds)];
  const empty = () => new Map(ids.map((id) => [id, null] as const));
  if (!ids.length || !(await isPlatformFeaturePublic("subscriptionMarks")))
    return empty();

  const rows = await getDatabase()
    .select({
      userId: capabilityEntitlements.userId,
      key: capabilityEntitlements.key,
    })
    .from(capabilityEntitlements)
    .where(
      and(
        inArray(capabilityEntitlements.userId, ids),
        inArray(capabilityEntitlements.key, ["personal.plus", "personal.pro"]),
        eq(capabilityEntitlements.status, "active"),
        or(
          isNull(capabilityEntitlements.expiresAt),
          gt(capabilityEntitlements.expiresAt, now),
        ),
      ),
    );

  return new Map(
    ids.map((id) => {
      const keys = rows.filter((row) => row.userId === id).map((row) => row.key);
      const tier: MembershipTier | null = keys.includes("personal.pro")
        ? "pro"
        : keys.includes("personal.plus")
          ? "plus"
          : null;
      return [id, tier] as const;
    }),
  );
}
