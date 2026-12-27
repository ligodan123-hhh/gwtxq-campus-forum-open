import { z } from "zod";

import { withApi } from "@/lib/server/api-response";
import { getSessionViewer, requireViewer } from "@/lib/server/auth/session";
import {
  acknowledgeCurrentCommunityGuidelines,
  acknowledgeCurrentPlatformPolicy,
  getCurrentPlatformPoliciesForUser,
} from "@/lib/server/platform-policies";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return withApi(async () => {
    const viewer = await getSessionViewer();
    const allPolicies = await getCurrentPlatformPoliciesForUser(viewer?.user.id);
    const result = allPolicies.find(
      (item) => item.policyKey === "community_guidelines",
    ) ?? { policy: null, acknowledged: true };
    return {
      policy: result.policy
        ? {
            id: result.policy.id,
            version: result.policy.version,
            title: result.policy.title,
            summary: result.policy.summary,
            requiresAcknowledgement: result.policy.requiresAcknowledgement,
            publishedAt: result.policy.publishedAt?.toISOString() ?? null,
          }
        : null,
      acknowledged: result.acknowledged,
      policies: allPolicies.flatMap((item) => item.policy ? [{
        policyKey: item.policyKey,
        id: item.policy.id,
        version: item.policy.version,
        title: item.policy.title,
        summary: item.policy.summary,
        requiresAcknowledgement: item.policy.requiresAcknowledgement,
        acknowledged: item.acknowledged,
        publishedAt: item.policy.publishedAt?.toISOString() ?? null,
      }] : []),
    };
  });
}

const schema = z.object({ policyVersionId: z.string().uuid(), policyKey: z.enum(["terms", "privacy", "community_guidelines"]).optional() });

export async function POST(request: Request) {
  return withApi(async () => {
    const viewer = await requireViewer();
    const input = schema.parse(await request.json());
    if (input.policyKey && input.policyKey !== "community_guidelines") {
      return acknowledgeCurrentPlatformPolicy({ userId: viewer.user.id, policyKey: input.policyKey, policyVersionId: input.policyVersionId });
    }
    return acknowledgeCurrentCommunityGuidelines({
      userId: viewer.user.id,
      policyVersionId: input.policyVersionId,
    });
  });
}
