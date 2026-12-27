import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import type { EmailDeliveryStatus } from "@/lib/server/db/schema";
import {
  recordEmailProviderEvent,
  sanitizeEmailDeliveryReason,
} from "@/lib/server/email-observability";
import { captureProductionEvent } from "@/lib/server/monitoring";
import { verifyResendWebhookSignature } from "@/lib/server/resend-webhook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const eventTypes = [
  "email.sent",
  "email.delivered",
  "email.delivery_delayed",
  "email.bounced",
  "email.failed",
  "email.suppressed",
  "email.complained",
] as const;

const schema = z.object({
  type: z.enum(eventTypes),
  created_at: z.string().datetime(),
  data: z
    .object({
      email_id: z.string().min(1).max(200),
      tags: z
        .union([
          z.record(z.string(), z.string()),
          z.array(
            z.object({ name: z.string().max(100), value: z.string().max(200) }),
          ),
        ])
        .optional(),
      bounce: z
        .object({ message: z.string().max(2_000).optional() })
        .passthrough()
        .optional(),
      failed: z
        .object({ reason: z.string().max(2_000).optional() })
        .passthrough()
        .optional(),
      suppressed: z
        .object({
          type: z.string().max(200).optional(),
          message: z.string().max(2_000).optional(),
        })
        .passthrough()
        .optional(),
    })
    .passthrough(),
});

const statusByType: Record<(typeof eventTypes)[number], EmailDeliveryStatus> = {
  "email.sent": "sent",
  "email.delivered": "delivered",
  "email.delivery_delayed": "delayed",
  "email.bounced": "bounced",
  "email.failed": "failed",
  "email.suppressed": "suppressed",
  "email.complained": "complained",
};

function deliveryIdFromTags(tags: z.infer<typeof schema>["data"]["tags"]) {
  const raw = Array.isArray(tags)
    ? tags.find((tag) => tag.name === "delivery_id")?.value
    : tags?.delivery_id;
  const parsed = z.string().uuid().safeParse(raw);
  return parsed.success ? parsed.data : null;
}

function eventReason(input: z.infer<typeof schema>) {
  return sanitizeEmailDeliveryReason(
    input.data.bounce?.message ??
      input.data.failed?.reason ??
      input.data.suppressed?.type ??
      input.data.suppressed?.message,
  );
}

export async function POST(request: Request) {
  return withApi(async () => {
    const payload = await request.text();
    const id = request.headers.get("svix-id") ?? "";
    const timestamp = request.headers.get("svix-timestamp") ?? "";
    const signature = request.headers.get("svix-signature") ?? "";
    if (
      !id ||
      !timestamp ||
      !signature ||
      !verifyResendWebhookSignature({
        payload,
        id,
        timestamp,
        signature,
        secret: process.env.EMAIL_EVENT_WEBHOOK_SECRET,
      })
    ) {
      throw new ApiError(403, "forbidden", "邮件事件签名无效。");
    }

    const input = schema.parse(JSON.parse(payload));
    const status = statusByType[input.type];
    const result = await recordEmailProviderEvent({
      providerEventId: id,
      providerMessageId: input.data.email_id,
      deliveryId: deliveryIdFromTags(input.data.tags),
      status,
      reason: eventReason(input),
      occurredAt: new Date(input.created_at),
    });
    await captureProductionEvent({
      category: "email",
      event: `provider_${status}`,
      result:
        status === "sent" || status === "delivered" ? "success" : "warning",
      metadata: {
        providerMessageId: input.data.email_id,
        matchedDelivery: result.matched,
        duplicate: result.duplicate,
      },
    });
    return { accepted: true, duplicate: result.duplicate };
  });
}
