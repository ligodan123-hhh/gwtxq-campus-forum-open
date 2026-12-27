import type { BadgeView } from "@/api/types";

/** Same public growth count as the website's badge hub. */
export function isEarnedGrowthBadge(badge: Pick<BadgeView, "definition" | "earned" | "lifecycle">): boolean {
  return badge.definition.kind !== "certification" &&
    badge.definition.kind !== "role" &&
    badge.definition.kind !== "functional" &&
    badge.earned &&
    badge.lifecycle !== "expired" &&
    badge.lifecycle !== "revoked";
}

export function isDisplayableBadge(badge: Pick<BadgeView, "definition">): boolean {
  return badge.definition.kind !== "certification" && badge.definition.kind !== "role";
}
