import { eq } from "drizzle-orm";
import { cache } from "react";

import {
  CAPABILITY_KEYS,
  type CapabilityKey,
  type CapabilityRequirement,
} from "@/lib/campus-capabilities";
import { ApiError } from "@/lib/server/api-response";
import type { getSessionViewer } from "@/lib/server/auth/session";
import { getDatabase } from "@/lib/server/db/client";
import { capabilityPolicies } from "@/lib/server/db/schema";
import { isCampusAccessGranted } from "@/lib/server/official-accounts";

export const DEFAULT_CAPABILITY_POLICIES = Object.fromEntries(
  CAPABILITY_KEYS.map((key) => [
    key,
    { key, enabled: true, minimumTrust: "account" as const },
  ]),
) as Record<
  CapabilityKey,
  { key: CapabilityKey; enabled: boolean; minimumTrust: CapabilityRequirement }
>;

type Viewer = NonNullable<Awaited<ReturnType<typeof getSessionViewer>>>;

export const getCapabilityPolicy = cache(async (key: CapabilityKey) => {
  const [policy] = await getDatabase()
    .select()
    .from(capabilityPolicies)
    .where(eq(capabilityPolicies.key, key))
    .limit(1);
  return policy ?? DEFAULT_CAPABILITY_POLICIES[key];
});

export async function requireCapability(viewer: Viewer, key: CapabilityKey) {
  if (!viewer.user.emailVerified) {
    throw new ApiError(403, "email_verification_required", "请先完成账号邮箱验证。");
  }
  const policy = await getCapabilityPolicy(key);
  if (!policy.enabled) {
    throw new ApiError(403, "capability_disabled", "该功能暂时不可用。");
  }
  if (
    policy.minimumTrust === "campus_verified" &&
    !isCampusAccessGranted(viewer.user, viewer.officialAccount)
  ) {
    throw new ApiError(
      403,
      "campus_verification_required",
      "当前功能需要完成校园身份认证。你仍可继续使用其他社区功能。",
    );
  }
  return policy;
}
