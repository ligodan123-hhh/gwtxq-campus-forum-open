import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lte,
  ne,
  or,
  sql,
} from "drizzle-orm";

import type {
  AnnouncementAudience,
  AnnouncementKind,
  AnnouncementPlacement,
  AnnouncementStatus,
  AnnouncementViewModel,
} from "@/lib/announcements";
import { safeInternalAnnouncementPath } from "@/lib/announcements";
import { ApiError } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import {
  platformAnnouncementReceipts,
  platformAnnouncements,
  platformAnnouncementVersions,
  platformAuditLogs,
  staffAccounts,
} from "@/lib/server/db/schema";

type AnnouncementRow = {
  announcement: typeof platformAnnouncements.$inferSelect;
  version: typeof platformAnnouncementVersions.$inferSelect;
  updatedBy: string | null;
};

export type AnnouncementContentInput = {
  title: string;
  body: string;
  kind: AnnouncementKind;
  audience: AnnouncementAudience;
  placements: AnnouncementPlacement[];
  priority: number;
  ctaLabel: string | null;
  ctaPath: string | null;
  dismissible: boolean;
  requireAck: boolean;
};

/** Normalize + validate notice presentation fields (safe internal CTA only). */
export function normalizeAnnouncementContent(
  input: AnnouncementContentInput,
): AnnouncementContentInput {
  const placements: AnnouncementPlacement[] = Array.from(
    new Set(input.placements ?? []),
  ).filter(
    (placement): placement is AnnouncementPlacement =>
      [
        "global_banner",
        "top_banner",
        "home_inline",
        "page_guidance",
        "modal",
        "notification_center",
      ].includes(placement as AnnouncementPlacement),
  );
  if (!placements.length) placements.push("global_banner");
  const label = input.ctaLabel?.trim() ? input.ctaLabel.trim().slice(0, 40) : null;
  const safePath = safeInternalAnnouncementPath(input.ctaPath);
  // A CTA needs both a label and a safe internal path; otherwise drop it.
  const ctaLabel = label && safePath ? label : null;
  const ctaPath = label && safePath ? safePath : null;
  // A notice that requires acknowledgement cannot be dismissed outright.
  const requireAck = Boolean(input.requireAck) || input.kind === "required";
  const dismissible = requireAck ? false : Boolean(input.dismissible);
  return {
    title: input.title,
    body: input.body,
    kind: input.kind,
    audience: input.audience,
    placements,
    priority: input.priority,
    ctaLabel,
    ctaPath,
    dismissible,
    requireAck,
  };
}

function toViewModel(
  row: AnnouncementRow,
  receipt?: typeof platformAnnouncementReceipts.$inferSelect | null,
): AnnouncementViewModel {
  const a = row.announcement;
  return {
    id: a.id,
    key: a.key,
    kind: a.kind,
    audience: a.audience,
    placements: (a.placements ?? [
      "global_banner",
    ]) as AnnouncementPlacement[],
    priority: a.priority,
    status: a.status,
    version: row.version.version,
    title: row.version.title,
    body: row.version.body,
    cta:
      a.ctaLabel && a.ctaPath
        ? { label: a.ctaLabel, path: a.ctaPath }
        : null,
    dismissible: a.dismissible,
    requireAck: a.requireAck,
    startsAt: a.startsAt?.toISOString() ?? null,
    endsAt: a.endsAt?.toISOString() ?? null,
    publishedAt: a.publishedAt?.toISOString() ?? null,
    withdrawnAt: a.withdrawnAt?.toISOString() ?? null,
    createdAt: a.createdAt.toISOString(),
    updatedAt: a.updatedAt.toISOString(),
    updatedBy: row.updatedBy,
    receipt: receipt
      ? {
          version: receipt.version,
          readAt: receipt.readAt?.toISOString() ?? null,
          dismissedAt: receipt.dismissedAt?.toISOString() ?? null,
          confirmedAt: receipt.confirmedAt?.toISOString() ?? null,
        }
      : null,
  };
}

function audienceAllows(
  audience: AnnouncementAudience,
  viewer?: { authenticated: boolean; verified: boolean } | null,
) {
  if (audience === "everyone") return true;
  if (!viewer?.authenticated) return false;
  return audience !== "verified" || viewer.verified;
}

async function announcementRows(where?: ReturnType<typeof and>) {
  return getDatabase()
    .select({
      announcement: platformAnnouncements,
      version: platformAnnouncementVersions,
      updatedBy: staffAccounts.displayName,
    })
    .from(platformAnnouncements)
    .innerJoin(
      platformAnnouncementVersions,
      and(
        eq(
          platformAnnouncementVersions.announcementId,
          platformAnnouncements.id,
        ),
        eq(
          platformAnnouncementVersions.version,
          platformAnnouncements.currentVersion,
        ),
      ),
    )
    .leftJoin(
      staffAccounts,
      eq(staffAccounts.id, platformAnnouncements.updatedByStaffId),
    )
    .where(where)
    .orderBy(
      desc(platformAnnouncements.priority),
      desc(platformAnnouncements.updatedAt),
    );
}

async function receiptsFor(userId: string | undefined, ids: string[]) {
  if (!userId || !ids.length)
    return new Map<string, typeof platformAnnouncementReceipts.$inferSelect>();
  const rows = await getDatabase()
    .select()
    .from(platformAnnouncementReceipts)
    .where(
      and(
        eq(platformAnnouncementReceipts.userId, userId),
        inArray(platformAnnouncementReceipts.announcementId, ids),
      ),
    );
  return new Map(rows.map((row) => [row.announcementId, row]));
}

export async function listActiveAnnouncements(input: {
  userId?: string;
  verified?: boolean;
  includeMaintenance?: boolean;
  placement?: AnnouncementPlacement;
}) {
  const now = new Date();
  const rows = await announcementRows(
    and(
      inArray(platformAnnouncements.status, ["scheduled", "published"]),
      or(
        isNull(platformAnnouncements.startsAt),
        lte(platformAnnouncements.startsAt, now),
      ),
      or(
        isNull(platformAnnouncements.endsAt),
        gt(platformAnnouncements.endsAt, now),
      ),
      input.includeMaintenance
        ? undefined
        : sql`${platformAnnouncements.kind} <> 'maintenance'`,
    ),
  );
  const visible = rows
    .filter((row) =>
      audienceAllows(row.announcement.audience, {
        authenticated: Boolean(input.userId),
        verified: Boolean(input.verified),
      }),
    )
    .filter(
      (row) => row.announcement.kind !== "required" || Boolean(input.userId),
    )
    .filter(
      (row) =>
        !input.placement ||
        (row.announcement.placements ?? ["global_banner"]).includes(
          input.placement,
        ),
    );
  const receipts = await receiptsFor(
    input.userId,
    visible.map((row) => row.announcement.id),
  );
  return visible.map((row) =>
    toViewModel(row, receipts.get(row.announcement.id)),
  );
}

export async function listAnnouncementArchive(input: {
  userId: string;
  verified: boolean;
  limit?: number;
}) {
  const now = new Date();
  const rows = (
    await announcementRows(
      and(
        isNotNull(platformAnnouncements.publishedAt),
        or(
          isNull(platformAnnouncements.startsAt),
          lte(platformAnnouncements.startsAt, now),
        ),
        ne(platformAnnouncements.status, "withdrawn"),
        sql`${platformAnnouncements.kind} <> 'maintenance'`,
      ),
    )
  )
    .filter((row) =>
      audienceAllows(row.announcement.audience, {
        authenticated: true,
        verified: input.verified,
      }),
    )
    .slice(0, Math.min(Math.max(input.limit ?? 50, 1), 100));
  const receipts = await receiptsFor(
    input.userId,
    rows.map((row) => row.announcement.id),
  );
  return rows.map((row) =>
    toViewModel(row, receipts.get(row.announcement.id)),
  );
}

export async function getAnnouncementArchiveItem(input: {
  announcementId: string;
  userId: string;
  verified: boolean;
}) {
  const rows = await announcementRows(
    and(
      eq(platformAnnouncements.id, input.announcementId),
      isNotNull(platformAnnouncements.publishedAt),
      ne(platformAnnouncements.status, "withdrawn"),
      sql`${platformAnnouncements.kind} <> 'maintenance'`,
    ),
  );
  const row = rows.find((item) =>
    audienceAllows(item.announcement.audience, {
      authenticated: true,
      verified: input.verified,
    }),
  );
  if (!row) return null;
  const receipts = await receiptsFor(input.userId, [row.announcement.id]);
  return toViewModel(row, receipts.get(row.announcement.id));
}

export async function listAdminAnnouncements() {
  const rows = await announcementRows();
  return rows.map((row) => toViewModel(row));
}

export async function createAnnouncementDraft(
  input: AnnouncementContentInput & {
    actorStaffId: string;
    reason: string;
    idempotencyKey: string;
  },
) {
  const content = normalizeAnnouncementContent(input);
  const db = getDatabase();
  await db.transaction(async (tx) => {
    const [duplicate] = await tx
      .select({ id: platformAuditLogs.id })
      .from(platformAuditLogs)
      .where(eq(platformAuditLogs.idempotencyKey, input.idempotencyKey))
      .limit(1);
    if (duplicate) return;
    const key = `announcement-${crypto.randomUUID()}`;
    const [announcement] = await tx
      .insert(platformAnnouncements)
      .values({
        key,
        kind: content.kind,
        audience: content.audience,
        placements: content.placements,
        ctaLabel: content.ctaLabel,
        ctaPath: content.ctaPath,
        dismissible: content.dismissible,
        requireAck: content.requireAck,
        priority: content.priority,
        createdByStaffId: input.actorStaffId,
        updatedByStaffId: input.actorStaffId,
      })
      .returning({ id: platformAnnouncements.id });
    if (!announcement)
      throw new ApiError(500, "announcement_create_failed", "公告草稿创建失败。");
    await tx.insert(platformAnnouncementVersions).values({
      announcementId: announcement.id,
      version: 1,
      title: content.title,
      body: content.body,
      createdByStaffId: input.actorStaffId,
    });
    await tx.insert(platformAuditLogs).values({
      actorStaffId: input.actorStaffId,
      capability: "notice.manage",
      action: "announcement.create_draft",
      targetType: "announcement",
      targetId: announcement.id,
      idempotencyKey: input.idempotencyKey,
      reason: input.reason,
      metadata: {
        kind: content.kind,
        audience: content.audience,
        placements: content.placements.join(","),
        version: 1,
      },
    });
  });
}

export async function updateAnnouncementDraft(
  input: AnnouncementContentInput & {
    id: string;
    actorStaffId: string;
    reason: string;
    idempotencyKey: string;
  },
) {
  const content = normalizeAnnouncementContent(input);
  const db = getDatabase();
  await db.transaction(async (tx) => {
    await tx.execute(
      sql`select id from platform_announcements where id = ${input.id} for update`,
    );
    const [current] = await tx
      .select()
      .from(platformAnnouncements)
      .where(eq(platformAnnouncements.id, input.id))
      .limit(1);
    if (!current)
      throw new ApiError(404, "announcement_not_found", "公告不存在。");
    if (current.status !== "draft")
      throw new ApiError(409, "announcement_not_editable", "已排期或已发布的公告不能原地修改，请创建新草稿。");
    const [duplicate] = await tx
      .select({ id: platformAuditLogs.id })
      .from(platformAuditLogs)
      .where(eq(platformAuditLogs.idempotencyKey, input.idempotencyKey))
      .limit(1);
    if (duplicate) return;
    const nextVersion = current.currentVersion + 1;
    await tx.insert(platformAnnouncementVersions).values({
      announcementId: current.id,
      version: nextVersion,
      title: content.title,
      body: content.body,
      createdByStaffId: input.actorStaffId,
    });
    await tx
      .update(platformAnnouncements)
      .set({
        kind: content.kind,
        audience: content.audience,
        placements: content.placements,
        ctaLabel: content.ctaLabel,
        ctaPath: content.ctaPath,
        dismissible: content.dismissible,
        requireAck: content.requireAck,
        priority: content.priority,
        currentVersion: nextVersion,
        updatedByStaffId: input.actorStaffId,
        updatedAt: new Date(),
      })
      .where(eq(platformAnnouncements.id, current.id));
    await tx.insert(platformAuditLogs).values({
      actorStaffId: input.actorStaffId,
      capability: "notice.manage",
      action: "announcement.update_draft",
      targetType: "announcement",
      targetId: current.id,
      idempotencyKey: input.idempotencyKey,
      reason: input.reason,
      metadata: {
        beforeVersion: current.currentVersion,
        afterVersion: nextVersion,
        placements: content.placements.join(","),
      },
    });
  });
}

export async function transitionAnnouncement(input: {
  id: string;
  actorStaffId: string;
  action: "publish" | "pause" | "resume" | "withdraw" | "expire";
  startsAt?: Date | null;
  endsAt?: Date | null;
  reason: string;
  idempotencyKey: string;
}) {
  const db = getDatabase();
  await db.transaction(async (tx) => {
    await tx.execute(
      sql`select id from platform_announcements where id = ${input.id} for update`,
    );
    const [current] = await tx
      .select()
      .from(platformAnnouncements)
      .where(eq(platformAnnouncements.id, input.id))
      .limit(1);
    if (!current)
      throw new ApiError(404, "announcement_not_found", "公告不存在。");
    const [duplicate] = await tx
      .select({ id: platformAuditLogs.id })
      .from(platformAuditLogs)
      .where(eq(platformAuditLogs.idempotencyKey, input.idempotencyKey))
      .limit(1);
    if (duplicate) return;
    const now = new Date();
    let status: AnnouncementStatus;
    if (input.action === "publish") {
      if (current.status !== "draft")
        throw new ApiError(409, "announcement_not_publishable", "只有草稿可以发布或排期。");
      if (input.endsAt && input.startsAt && input.endsAt <= input.startsAt)
        throw new ApiError(400, "announcement_time_invalid", "结束时间必须晚于开始时间。");
      status = input.startsAt && input.startsAt > now ? "scheduled" : "published";
    } else if (input.action === "pause") {
      if (!["published", "scheduled"].includes(current.status))
        throw new ApiError(409, "announcement_not_pausable", "只有已发布或已排期公告可以暂停。");
      status = "paused";
    } else if (input.action === "resume") {
      if (current.status !== "paused")
        throw new ApiError(409, "announcement_not_resumable", "只有已暂停公告可以恢复。");
      status =
        current.startsAt && current.startsAt > now ? "scheduled" : "published";
    } else if (input.action === "withdraw") {
      if (!["scheduled", "published", "paused"].includes(current.status))
        throw new ApiError(409, "announcement_not_withdrawable", "当前公告无法撤回。");
      status = "withdrawn";
    } else {
      if (current.status !== "published")
        throw new ApiError(409, "announcement_not_expirable", "只有已发布公告可以手动过期。");
      status = "expired";
    }
    await tx
      .update(platformAnnouncements)
      .set({
        status,
        startsAt:
          input.action === "publish" ? input.startsAt ?? now : current.startsAt,
        endsAt:
          input.action === "publish" ? input.endsAt ?? null : current.endsAt,
        publishedAt:
          input.action === "publish" ? now : current.publishedAt,
        withdrawnAt:
          input.action === "withdraw" ? now : current.withdrawnAt,
        updatedByStaffId: input.actorStaffId,
        updatedAt: now,
      })
      .where(eq(platformAnnouncements.id, current.id));
    await tx.insert(platformAuditLogs).values({
      actorStaffId: input.actorStaffId,
      capability: "notice.manage",
      action: `announcement.${input.action}`,
      targetType: "announcement",
      targetId: current.id,
      idempotencyKey: input.idempotencyKey,
      reason: input.reason,
      metadata: {
        beforeStatus: current.status,
        afterStatus: status,
        startsAt: input.startsAt?.toISOString() ?? null,
        endsAt: input.endsAt?.toISOString() ?? null,
      },
    });
  });
}

export async function recordAnnouncementReceipt(input: {
  announcementId: string;
  userId: string;
  action: "read" | "dismiss" | "confirm";
}) {
  const db = getDatabase();
  const [announcement] = await db
    .select({
      id: platformAnnouncements.id,
      version: platformAnnouncements.currentVersion,
      kind: platformAnnouncements.kind,
      requireAck: platformAnnouncements.requireAck,
      status: platformAnnouncements.status,
      publishedAt: platformAnnouncements.publishedAt,
    })
    .from(platformAnnouncements)
    .where(eq(platformAnnouncements.id, input.announcementId))
    .limit(1);
  if (!announcement?.publishedAt || announcement.status === "withdrawn")
    throw new ApiError(404, "announcement_not_found", "公告不存在或尚未发布。");
  if (
    input.action === "confirm" &&
    announcement.kind !== "required" &&
    !announcement.requireAck
  )
    throw new ApiError(400, "announcement_confirmation_not_required", "该公告不需要强制确认。");
  const now = new Date();
  const values = {
    announcementId: announcement.id,
    userId: input.userId,
    version: announcement.version,
    readAt: now,
    dismissedAt: input.action === "dismiss" ? now : null,
    confirmedAt: input.action === "confirm" ? now : null,
    updatedAt: now,
  };
  const [existing] = await db
    .select()
    .from(platformAnnouncementReceipts)
    .where(
      and(
        eq(platformAnnouncementReceipts.announcementId, announcement.id),
        eq(platformAnnouncementReceipts.userId, input.userId),
      ),
    )
    .limit(1);
  await db
    .insert(platformAnnouncementReceipts)
    .values(values)
    .onConflictDoUpdate({
      target: [
        platformAnnouncementReceipts.announcementId,
        platformAnnouncementReceipts.userId,
      ],
      set: {
        version: announcement.version,
        readAt: existing?.version === announcement.version ? existing.readAt ?? now : now,
        dismissedAt:
          input.action === "dismiss"
            ? now
            : existing?.version === announcement.version
              ? existing.dismissedAt
              : null,
        confirmedAt:
          input.action === "confirm"
            ? now
            : existing?.version === announcement.version
              ? existing.confirmedAt
              : null,
        updatedAt: now,
      },
    });
  return {
    announcementId: announcement.id,
    version: announcement.version,
    readAt: now.toISOString(),
    dismissedAt: input.action === "dismiss" ? now.toISOString() : null,
    confirmedAt: input.action === "confirm" ? now.toISOString() : null,
  };
}
