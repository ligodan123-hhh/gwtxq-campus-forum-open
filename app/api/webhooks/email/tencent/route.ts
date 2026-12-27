import { timingSafeEqual } from "node:crypto";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import type { EmailDeliveryStatus } from "@/lib/server/db/schema";
import { recordEmailProviderEvent } from "@/lib/server/email-observability";
import { captureProductionEvent } from "@/lib/server/monitoring";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Tencent Cloud SES event notification (webhook).
 *
 * Tencent delivers a POST JSON payload for delivery events to a callback
 * address configured in the SES console. There is no documented signature, so
 * this endpoint authenticates with a secret token in the query string
 * (TENCENT_SES_EVENT_SECRET). The token is long, random, stored outside the
 * repo, and only ever appears in the callback URL configured in the console.
 *
 * Event mapping (see https://cloud.tencent.com/document/product/1288/53443):
 *   deferred  -> delayed
 *   delivered -> delivered
 *   dropped   -> failed
 *   bounce    -> bounced
 *   spamreport-> complained
 *   open / click / unsubscribe are not delivery states; they are acknowledged
 *   but not written to the ledger (no verification code content is ever
 *   recorded).
 *
 * Idempotency: providerEventId = tencent:<bulkId>:<event>:<timestamp>.
 * bulkId is the MessageId returned by SendEmail, which we store as
 * provider_message_id on the delivery record.
 */

const schema = z.object({
  event: z
    .enum([
      "deferred",
      "delivered",
      "dropped",
      "open",
      "click",
      "bounce",
      "spamreport",
      "unsubscribe",
    ])
    .optional(),
  email: z.string().max(320).optional(),
  bulkId: z.string().max(320).optional(),
  timestamp: z.number().int().optional(),
  reason: z.string().max(2_000).optional(),
  bounceType: z.string().max(50).optional(),
});

const statusByEvent: Record<string, EmailDeliveryStatus> = {
  deferred: "delayed",
  delivered: "delivered",
  dropped: "failed",
  bounce: "bounced",
  spamreport: "complained",
};

function constantTimeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

export async function GET() {
  // URL-verification probe: Tencent expects 2xx before accepting the callback.
  return Response.json({ ok: true });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const expected = process.env.TENCENT_SES_EVENT_SECRET;
    if (!expected || expected.length < 16) {
      throw new ApiError(500, "webhook_not_configured", "事件回调未配置");
    }

    const provided = new URL(request.url).searchParams.get("token") ?? "";
    if (!constantTimeEqual(provided, expected)) {
      throw new ApiError(401, "webhook_auth_failed", "事件回调鉴权失败");
    }

    const raw = await request.text();
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new ApiError(400, "webhook_invalid_json", "事件回调请求体不是有效 JSON");
    }

    const body = schema.safeParse(parsed);
    if (!body.success) {
      throw new ApiError(400, "webhook_invalid_payload", "事件回调请求体字段不合法");
    }

    const event = body.data.event;
    const bulkId = body.data.bulkId;

    if (!event || !bulkId) {
      // Events without a resolvable bulk id cannot be attributed; acknowledge to
      // avoid Tencent retrying forever.
      return { ok: true };
    }

    const mapped = statusByEvent[event];
    if (!mapped) {
      // open / click / unsubscribe: acknowledge, do not touch delivery state.
      return { ok: true };
    }

    const timestamp = body.data.timestamp ?? Math.floor(Date.now() / 1000);
    const reason = [
      body.data.reason,
      body.data.bounceType ? `bounce_type=${body.data.bounceType}` : null,
    ]
      .filter(Boolean)
      .join(" | ");

    try {
      const outcome = await recordEmailProviderEvent({
        providerEventId: `tencent:${bulkId}:${event}:${timestamp}`,
        providerMessageId: bulkId,
        recipientEmail: body.data.email,
        status: mapped,
        reason: reason || null,
        occurredAt: new Date(timestamp * 1000),
      });
      if (!outcome.matched) {
        captureProductionEvent({
          category: "email",
          event: "tencent_webhook_unmatched",
          result: "success",
          metadata: { event, hasBulkId: true, hasRecipient: Boolean(body.data.email) },
        });
      }
    } catch (error) {
      captureProductionEvent({
        category: "email",
        event: "tencent_webhook_record_failed",
        result: "failure",
        error,
        metadata: { event, hasBulkId: Boolean(bulkId) },
      });
      throw new ApiError(502, "webhook_record_failed", "事件记录失败");
    }

    return { ok: true };
  });
}
