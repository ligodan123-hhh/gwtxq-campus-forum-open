import { z } from "zod";

import { withApi } from "@/lib/server/api-response";
import { requirePlatformCapability } from "@/lib/server/management-authorization";
import {
  createPlatformPolicyDraft,
  listPlatformPolicyVersions,
  publishPlatformPolicyVersion,
  updatePlatformPolicyDraft,
} from "@/lib/server/platform-policies";

const contentFields = {
  policyKey: z
    .enum(["terms", "privacy", "community_guidelines"])
    .default("community_guidelines"),
  title: z.string().trim().min(2).max(80),
  summary: z.string().trim().max(240).default(""),
  content: z.string().trim().min(20).max(20_000),
  requiresAcknowledgement: z.boolean().default(false),
  reason: z.string().trim().min(8).max(500),
  idempotencyKey: z.string().uuid(),
};

const mutationSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create_draft"),
    ...contentFields,
  }),
  z.object({
    action: z.literal("update_draft"),
    id: z.string().uuid(),
    ...contentFields,
  }),
  z.object({
    action: z.literal("publish"),
    id: z.string().uuid(),
    reason: z.string().trim().min(8).max(500),
    idempotencyKey: z.string().uuid(),
  }),
]);

export async function GET(request: Request) {
  return withApi(async () => {
    await requirePlatformCapability("platform.admin");
    const policyKey = z
      .enum(["terms", "privacy", "community_guidelines"])
      .parse(
        new URL(request.url).searchParams.get("policyKey") ??
          "community_guidelines",
      );
    return { items: await listPlatformPolicyVersions(policyKey) };
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const viewer = await requirePlatformCapability("platform.admin");
    const input = mutationSchema.parse(await request.json());
    if (input.action === "create_draft") {
      await createPlatformPolicyDraft({
        actorId: viewer.staffAccount.id,
        policyKey: input.policyKey,
        title: input.title,
        summary: input.summary,
        content: input.content,
        requiresAcknowledgement: input.requiresAcknowledgement,
        reason: input.reason,
        idempotencyKey: input.idempotencyKey,
      });
    } else if (input.action === "update_draft") {
      await updatePlatformPolicyDraft({
        actorId: viewer.staffAccount.id,
        id: input.id,
        title: input.title,
        summary: input.summary,
        content: input.content,
        requiresAcknowledgement: input.requiresAcknowledgement,
        reason: input.reason,
        idempotencyKey: input.idempotencyKey,
      });
    } else {
      await publishPlatformPolicyVersion({
        actorId: viewer.staffAccount.id,
        id: input.id,
        reason: input.reason,
        idempotencyKey: input.idempotencyKey,
      });
    }
    return { items: await listPlatformPolicyVersions() };
  });
}
