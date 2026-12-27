import { and, asc, count, desc, eq, gte, ilike, inArray } from "drizzle-orm";

import type {
  EmailDeliveryAdminItem,
  EmailDeliveryAdminViewModel,
  EmailDeliveryStatus,
} from "@/lib/email-delivery-admin";
import { withApi } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import {
  emailDeliveries,
  emailDeliveryEvents,
  type EmailDeliveryPurpose,
} from "@/lib/server/db/schema";
import { resendWebhookConfigured } from "@/lib/server/email-observability";
import {
  recordPlatformAudit,
  requirePlatformCapability,
} from "@/lib/server/management-authorization";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATUSES: ReadonlySet<string> = new Set([
  "requested",
  "accepted",
  "sent",
  "delivered",
  "delayed",
  "bounced",
  "failed",
  "suppressed",
  "complained",
]);
const PURPOSES: ReadonlySet<EmailDeliveryPurpose> = new Set<EmailDeliveryPurpose>([
  "account",
  "campus_identity",
  "password_reset",
  "security",
  "deletion",
  "mfa",
]);
const MAX_PAGE_SIZE = 100;
const DEFAULT_PAGE_SIZE = 50;

function positiveInt(value: string | null, fallback: number) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.floor(n);
}

export async function GET(request: Request) {
  return withApi(async (): Promise<EmailDeliveryAdminViewModel> => {
    // Dedicated read-only capability (owner + support reviewers), never platform.admin blanket.
    const viewer = await requirePlatformCapability("email.delivery.read");

    const url = new URL(request.url);
    const page = positiveInt(url.searchParams.get("page"), 1);
    const pageSize = Math.min(
      positiveInt(url.searchParams.get("pageSize"), DEFAULT_PAGE_SIZE),
      MAX_PAGE_SIZE,
    );
    const domainRaw = url.searchParams.get("domain")?.trim().toLowerCase() ?? "";
    const statusRaw = url.searchParams.get("status")?.trim() ?? "";
    const purposeRaw = url.searchParams.get("purpose")?.trim() ?? "";
    const domain = /^[a-z0-9.-]{1,120}$/.test(domainRaw) ? domainRaw : null;
    const status = STATUSES.has(statusRaw)
      ? (statusRaw as EmailDeliveryStatus)
      : null;
    const purpose = PURPOSES.has(purposeRaw as EmailDeliveryPurpose)
      ? (purposeRaw as EmailDeliveryPurpose)
      : null;

    const filters = [
      domain ? ilike(emailDeliveries.recipientDomain, domain.replace(/[%_]/g, "")) : null,
      status ? eq(emailDeliveries.status, status) : null,
      purpose ? eq(emailDeliveries.purpose, purpose) : null,
    ].filter((clause): clause is NonNullable<typeof clause> => clause !== null);
    const where = filters.length ? and(...filters) : undefined;

    const db = getDatabase();
    const since = new Date(Date.now() - 24 * 60 * 60 * 1_000);
    const offset = (page - 1) * pageSize;

    const [rows, totalRows, statusRows] = await Promise.all([
      db
        .select()
        .from(emailDeliveries)
        .where(where)
        .orderBy(desc(emailDeliveries.createdAt))
        .limit(pageSize)
        .offset(offset),
      db
        .select({ total: count() })
        .from(emailDeliveries)
        .where(where),
      db
        .select({ status: emailDeliveries.status, total: count() })
        .from(emailDeliveries)
        .where(gte(emailDeliveries.createdAt, since))
        .groupBy(emailDeliveries.status),
    ]);

    // Single batched fetch of provider events for the page (no N+1).
    const ids = rows.map((row) => row.id);
    const eventRows = ids.length
      ? await db
          .select()
          .from(emailDeliveryEvents)
          .where(inArray(emailDeliveryEvents.deliveryId, ids))
          .orderBy(asc(emailDeliveryEvents.occurredAt))
      : [];
    const eventsByDelivery = new Map<string, EmailDeliveryAdminItem["events"]>();
    for (const event of eventRows) {
      if (!event.deliveryId) continue;
      const list = eventsByDelivery.get(event.deliveryId) ?? [];
      list.push({
        eventType: event.eventType as EmailDeliveryStatus,
        occurredAt: event.occurredAt.toISOString(),
        reason: event.reason,
      });
      eventsByDelivery.set(event.deliveryId, list);
    }

    const items: EmailDeliveryAdminItem[] = rows.map((row) => ({
      id: row.id,
      purpose: row.purpose,
      recipientDomain: row.recipientDomain,
      recipientMasked: row.recipientMasked,
      anonymousRecipientId: row.recipientHash.slice(0, 12),
      provider: row.provider,
      providerMessageId: row.providerMessageId,
      status: row.status as EmailDeliveryStatus,
      failureReason: row.failureReason,
      requestedAt: row.requestedAt.toISOString(),
      acceptedAt: row.acceptedAt?.toISOString() ?? null,
      lastEventAt: row.lastEventAt?.toISOString() ?? null,
      events: eventsByDelivery.get(row.id) ?? [],
    }));

    // Query audit: never logs verification codes (they are not stored) or full addresses.
    await recordPlatformAudit({
      actorId: viewer.staffAccount.id,
      capability: "email.delivery.read",
      action: "email_delivery.query",
      targetType: "email_delivery",
      targetId: `page=${page}`,
      metadata: {
        domain: domain ?? null,
        status: status ?? null,
        purpose: purpose ?? null,
        pageSize,
        returned: items.length,
      },
    }).catch(() => undefined);

    return {
      webhookConfigured: resendWebhookConfigured(),
      counts24h: Object.fromEntries(
        statusRows.map((row) => [row.status, Number(row.total)]),
      ) as EmailDeliveryAdminViewModel["counts24h"],
      items,
      page: {
        page,
        pageSize,
        total: Number(totalRows[0]?.total ?? 0),
        filters: { domain, status, purpose },
      },
    };
  });
}
