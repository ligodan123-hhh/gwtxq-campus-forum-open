import { createHmac } from "node:crypto";

import { and, desc, eq, isNull, lte, or } from "drizzle-orm";

import { maskEmailAddress } from "@/lib/email-display";
import { getDatabase } from "@/lib/server/db/client";
import {
  emailDeliveries,
  emailDeliveryEvents,
  type EmailDeliveryPurpose,
  type EmailDeliveryStatus,
} from "@/lib/server/db/schema";
import { resolveEmailProvider } from "@/lib/server/email-provider";

const MAX_REASON_LENGTH = 240;

function observabilitySecret() {
  const secret =
    process.env.EMAIL_OBSERVABILITY_SECRET?.trim() ||
    process.env.PRIVATE_PROFILE_ENCRYPTION_KEY?.trim() ||
    process.env.EMAIL_EVENT_WEBHOOK_SECRET?.trim();
  if (!secret || secret.length < 32) {
    throw new Error("Email delivery observability secret is not configured.");
  }
  return secret;
}

function hmac(value: string) {
  return createHmac("sha256", observabilitySecret())
    .update(value)
    .digest("hex");
}

function normalizeEmail(value: string) {
  return value.trim().toLowerCase();
}

export function hashRecipientEmail(email: string) {
  return hmac(`recipient:${normalizeEmail(email)}`);
}

export function recipientDomain(value: string) {
  return normalizeEmail(value).split("@").at(-1) ?? "unknown";
}

export function sanitizeEmailDeliveryReason(value: string | null | undefined) {
  if (!value) return null;
  return value
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[redacted-email]")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_REASON_LENGTH) || null;
}

export function resendWebhookConfigured() {
  const secret = process.env.EMAIL_EVENT_WEBHOOK_SECRET?.trim() ?? "";
  return secret.startsWith("whsec_") && secret.length >= 32;
}

export async function createEmailDeliveryAttempt(input: {
  to: string;
  purpose: EmailDeliveryPurpose;
  idempotencyKey: string;
}) {
  const normalized = normalizeEmail(input.to);
  const idempotencyKeyHash = hmac(`idempotency:${input.idempotencyKey}`);
  const db = getDatabase();
  const [created] = await db
    .insert(emailDeliveries)
    .values({
      purpose: input.purpose,
      provider: resolveEmailProvider(),
      recipientDomain: recipientDomain(normalized),
      recipientMasked: maskEmailAddress(normalized),
      recipientHash: hmac(`recipient:${normalized}`),
      idempotencyKeyHash,
      status: "requested",
    })
    .onConflictDoNothing({ target: emailDeliveries.idempotencyKeyHash })
    .returning({ id: emailDeliveries.id });
  if (created) return created.id;
  const [existing] = await db
    .select({ id: emailDeliveries.id })
    .from(emailDeliveries)
    .where(eq(emailDeliveries.idempotencyKeyHash, idempotencyKeyHash))
    .limit(1);
  if (!existing) throw new Error("Email delivery attempt could not be recorded.");
  return existing.id;
}

async function applyLatestProviderEvent(
  deliveryId: string,
  providerMessageId: string,
) {
  const db = getDatabase();
  const [latest] = await db
    .select({
      status: emailDeliveryEvents.eventType,
      reason: emailDeliveryEvents.reason,
      occurredAt: emailDeliveryEvents.occurredAt,
    })
    .from(emailDeliveryEvents)
    .where(eq(emailDeliveryEvents.providerMessageId, providerMessageId))
    .orderBy(desc(emailDeliveryEvents.occurredAt))
    .limit(1);
  if (!latest) return;
  await db
    .update(emailDeliveries)
    .set({
      status: latest.status,
      failureReason: latest.reason,
      lastEventAt: latest.occurredAt,
      updatedAt: new Date(),
    })
    .where(eq(emailDeliveries.id, deliveryId));
  await db
    .update(emailDeliveryEvents)
    .set({ deliveryId })
    .where(
      and(
        eq(emailDeliveryEvents.providerMessageId, providerMessageId),
        isNull(emailDeliveryEvents.deliveryId),
      ),
    );
}

export async function markEmailDeliveryAccepted(input: {
  deliveryId: string;
  providerMessageId: string | null;
  /** Actual provider that accepted (differs from the initial record when a
   *  fallback provider sent the email after a synchronous primary failure). */
  provider?: string;
  /** Provider attempt sequence for audit, e.g. "tencent_ses;resend". */
  providerAttempts?: string;
  /** Audit reason for using the fallback provider. */
  fallbackReason?: string;
}) {
  const now = new Date();
  await getDatabase()
    .update(emailDeliveries)
    .set({
      status: "accepted",
      providerMessageId: input.providerMessageId,
      ...(input.provider ? { provider: input.provider } : {}),
      ...(input.providerAttempts ? { providerAttempts: input.providerAttempts } : {}),
      ...(input.fallbackReason ? { fallbackReason: input.fallbackReason } : {}),
      acceptedAt: now,
      updatedAt: now,
    })
    .where(eq(emailDeliveries.id, input.deliveryId));
  if (input.providerMessageId) {
    await applyLatestProviderEvent(input.deliveryId, input.providerMessageId);
  }
}

export async function markEmailDeliveryFailed(input: {
  deliveryId: string;
  reason: string;
}) {
  const now = new Date();
  await getDatabase()
    .update(emailDeliveries)
    .set({
      status: "failed",
      failureReason: sanitizeEmailDeliveryReason(input.reason),
      lastEventAt: now,
      updatedAt: now,
    })
    .where(eq(emailDeliveries.id, input.deliveryId));
}

export async function recordEmailProviderEvent(input: {
  providerEventId: string;
  providerMessageId: string;
  deliveryId?: string | null;
  /** Optional recipient to tie the event to the exact delivery (Tencent callback). */
  recipientEmail?: string;
  status: EmailDeliveryStatus;
  reason?: string | null;
  occurredAt: Date;
}) {
  const reason = sanitizeEmailDeliveryReason(input.reason);
  return getDatabase().transaction(async (tx) => {
    const [delivery] = input.deliveryId
      ? await tx
          .select({ id: emailDeliveries.id })
          .from(emailDeliveries)
          .where(
            and(
              eq(emailDeliveries.id, input.deliveryId),
              or(
                eq(emailDeliveries.providerMessageId, input.providerMessageId),
                isNull(emailDeliveries.providerMessageId),
              ),
            ),
          )
          .limit(1)
      : await tx
          .select({ id: emailDeliveries.id })
          .from(emailDeliveries)
          .where(
            and(
              eq(emailDeliveries.providerMessageId, input.providerMessageId),
              ...(input.recipientEmail
                ? [eq(emailDeliveries.recipientHash, hashRecipientEmail(input.recipientEmail))]
                : []),
            ),
          )
          .limit(1);
    if (!delivery) return { duplicate: false, matched: false };
    const [created] = await tx
      .insert(emailDeliveryEvents)
      .values({
        providerEventId: input.providerEventId,
        deliveryId: delivery?.id ?? null,
        providerMessageId: input.providerMessageId,
        eventType: input.status,
        reason,
        occurredAt: input.occurredAt,
      })
      .onConflictDoNothing({ target: emailDeliveryEvents.providerEventId })
      .returning({ providerEventId: emailDeliveryEvents.providerEventId });
    if (!created) return { duplicate: true, matched: Boolean(delivery) };
    if (delivery) {
      await tx
        .update(emailDeliveries)
        .set({
          status: input.status,
          failureReason: reason,
          lastEventAt: input.occurredAt,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(emailDeliveries.id, delivery.id),
            or(
              isNull(emailDeliveries.lastEventAt),
              lte(emailDeliveries.lastEventAt, input.occurredAt),
            ),
          ),
        );
    }
    return { duplicate: false, matched: Boolean(delivery) };
  });
}
