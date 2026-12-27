import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  ilike,
  inArray,
  or,
  sql,
} from "drizzle-orm";

import { ApiError } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import {
  platformAuditLogs,
  profiles,
  staffAccounts,
  userFeedback,
  userFeedbackEvents,
  users,
} from "@/lib/server/db/schema";
import type {
  FeedbackCategory,
  FeedbackDetailViewModel,
  FeedbackEventViewModel,
  FeedbackListItemViewModel,
  FeedbackPriority,
  FeedbackStatus,
  MyFeedbackViewModel,
} from "@/lib/feedback";

const CATEGORIES: FeedbackCategory[] = [
  "bug",
  "ux",
  "suggestion",
  "content",
  "other",
];
const STATUSES: FeedbackStatus[] = ["open", "in_progress", "resolved"];
const PRIORITIES: FeedbackPriority[] = ["low", "normal", "high"];

function clampPageSize(value: number | undefined) {
  if (!value || Number.isNaN(value)) return 25;
  return Math.min(Math.max(Math.trunc(value), 1), 100);
}

export async function createFeedback(input: {
  userId: string;
  category: FeedbackCategory;
  body: string;
  path: string | null;
  release: string | null;
  context: Record<string, string>;
  mediaKey: string | null;
}) {
  const db = getDatabase();
  return db.transaction(async (tx) => {
    // A per-user transaction lock makes the hourly check and insert atomic
    // across concurrent requests, without serializing different users.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`feedback:${input.userId}`}))`);
    const since = new Date(Date.now() - 60 * 60 * 1000);
    const [recent] = await tx
      .select({ value: count() })
      .from(userFeedback)
      .where(and(eq(userFeedback.userId, input.userId), gt(userFeedback.createdAt, since)));
    if (Number(recent?.value ?? 0) >= 20)
      throw new ApiError(429, "rate_limited", "反馈提交过于频繁，请稍后再试。");
    const [row] = await tx
      .insert(userFeedback)
      .values({
        userId: input.userId,
        category: input.category,
        body: input.body,
        path: input.path,
        release: input.release,
        context: input.context,
        mediaKey: input.mediaKey,
        updatedAt: new Date(),
      })
      .returning({ id: userFeedback.id, createdAt: userFeedback.createdAt });
    if (!row)
      throw new ApiError(500, "feedback_create_failed", "反馈提交失败，请稍后重试。");
    await tx.insert(userFeedbackEvents).values({ feedbackId: row.id, type: "create" });
    return { id: row.id, createdAt: row.createdAt.toISOString() };
  });
}

export async function listMyFeedback(input: {
  userId: string;
  page: number;
  pageSize: number;
}): Promise<{ items: MyFeedbackViewModel[]; total: number; page: number }> {
  const db = getDatabase();
  const limit = clampPageSize(input.pageSize);
  const page = Math.max(1, Math.trunc(input.page) || 1);
  const where = eq(userFeedback.userId, input.userId);
  const [totalRow] = await db
    .select({ value: count() })
    .from(userFeedback)
    .where(where);
  const rows = await db
    .select()
    .from(userFeedback)
    .where(where)
    .orderBy(desc(userFeedback.createdAt))
    .limit(limit)
    .offset((page - 1) * limit);
  return {
    total: Number(totalRow?.value ?? 0),
    page,
    items: rows.map((row) => ({
      id: row.id,
      category: row.category,
      body: row.body,
      status: row.status,
      userReply: row.userReply,
      userRepliedAt: row.userRepliedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    })),
  };
}

async function attachReporters(
  rows: Array<typeof userFeedback.$inferSelect>,
): Promise<Map<string, { id: string; handle: string; displayName: string }>> {
  const ids = Array.from(new Set(rows.map((row) => row.userId)));
  if (!ids.length) return new Map();
  const people = await getDatabase()
    .select({
      id: users.id,
      handle: users.handle,
      nickname: profiles.nickname,
    })
    .from(users)
    .leftJoin(profiles, eq(profiles.userId, users.id))
    .where(inArray(users.id, ids));
  return new Map(
    people.map((person) => [
      person.id,
      { id: person.id, handle: person.handle, displayName: person.nickname ?? person.handle },
    ]),
  );
}

async function attachAssignees(
  rows: Array<typeof userFeedback.$inferSelect>,
): Promise<Map<string, string>> {
  const ids = Array.from(
    new Set(
      rows.map((row) => row.assigneeStaffId).filter((v): v is string => Boolean(v)),
    ),
  );
  if (!ids.length) return new Map();
  const staff = await getDatabase()
    .select({ id: staffAccounts.id, displayName: staffAccounts.displayName })
    .from(staffAccounts)
    .where(inArray(staffAccounts.id, ids));
  return new Map(staff.map((s) => [s.id, s.displayName]));
}

function toListItem(
  row: typeof userFeedback.$inferSelect,
  reporters: Map<string, { id: string; handle: string; displayName: string }>,
  assignees: Map<string, string>,
): FeedbackListItemViewModel {
  return {
    id: row.id,
    category: row.category,
    body: row.body,
    path: row.path,
    release: row.release,
    context: row.context ?? {},
    hasMedia: Boolean(row.mediaKey),
    status: row.status,
    priority: row.priority,
    assigneeStaffName: row.assigneeStaffId
      ? (assignees.get(row.assigneeStaffId) ?? null)
      : null,
    userReply: row.userReply,
    reporter: reporters.get(row.userId) ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function adminListFeedback(input: {
  page: number;
  pageSize: number;
  query: string | null;
  category: FeedbackCategory | null;
  status: FeedbackStatus | null;
  priority: FeedbackPriority | null;
}): Promise<{
  items: FeedbackListItemViewModel[];
  total: number;
  page: number;
  pageSize: number;
  counts: Record<FeedbackStatus, number>;
}> {
  const db = getDatabase();
  const limit = clampPageSize(input.pageSize);
  const page = Math.max(1, Math.trunc(input.page) || 1);
  const filters = [];
  if (input.category && CATEGORIES.includes(input.category))
    filters.push(eq(userFeedback.category, input.category));
  if (input.status && STATUSES.includes(input.status))
    filters.push(eq(userFeedback.status, input.status));
  if (input.priority && PRIORITIES.includes(input.priority))
    filters.push(eq(userFeedback.priority, input.priority));
  if (input.query?.trim()) {
    const q = `%${input.query.trim().slice(0, 80)}%`;
    filters.push(
      or(ilike(userFeedback.body, q), ilike(userFeedback.path, q)) ??
        sql`false`,
    );
  }
  const where = filters.length ? and(...filters) : undefined;
  const [totalRow] = await db
    .select({ value: count() })
    .from(userFeedback)
    .where(where);
  const statusRows = await db
    .select({ status: userFeedback.status, value: count() })
    .from(userFeedback)
    .groupBy(userFeedback.status);
  const counts = { open: 0, in_progress: 0, resolved: 0 } as Record<
    FeedbackStatus,
    number
  >;
  for (const row of statusRows) counts[row.status] = Number(row.value);
  const rows = await db
    .select()
    .from(userFeedback)
    .where(where)
    .orderBy(
      sql`CASE WHEN ${userFeedback.priority} = 'high' THEN 1 ELSE 0 END DESC`,
      desc(userFeedback.createdAt),
    )
    .limit(limit)
    .offset((page - 1) * limit);
  const reporters = await attachReporters(rows);
  const assignees = await attachAssignees(rows);
  return {
    total: Number(totalRow?.value ?? 0),
    page,
    pageSize: limit,
    counts,
    items: rows.map((row) => toListItem(row, reporters, assignees)),
  };
}

export async function adminGetFeedback(
  feedbackId: string,
): Promise<FeedbackDetailViewModel | null> {
  const db = getDatabase();
  const rows = await db
    .select()
    .from(userFeedback)
    .where(eq(userFeedback.id, feedbackId))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  const reporters = await attachReporters([row]);
  const assignees = await attachAssignees([row]);
  const eventRows = await db
    .select({
      event: userFeedbackEvents,
      staffName: staffAccounts.displayName,
    })
    .from(userFeedbackEvents)
    .leftJoin(
      staffAccounts,
      eq(staffAccounts.id, userFeedbackEvents.actorStaffId),
    )
    .where(eq(userFeedbackEvents.feedbackId, row.id))
    .orderBy(asc(userFeedbackEvents.createdAt));
  const events: FeedbackEventViewModel[] = eventRows.map(({ event, staffName }) => ({
    id: event.id,
    type: event.type,
    body: event.body,
    fromValue: event.fromValue,
    toValue: event.toValue,
    actorStaffName: staffName ?? null,
    createdAt: event.createdAt.toISOString(),
  }));
  return { ...toListItem(row, reporters, assignees), events };
}

export async function adminUpdateFeedback(input: {
  feedbackId: string;
  actorStaffId: string;
  action: "note" | "reply" | "status" | "priority" | "assign";
  note: string | null;
  reply: string | null;
  status: FeedbackStatus | null;
  priority: FeedbackPriority | null;
  assigneeStaffId: string | null;
  idempotencyKey: string;
}) {
  const db = getDatabase();
  await db.transaction(async (tx) => {
    await tx.execute(
      sql`select id from user_feedback where id = ${input.feedbackId} for update`,
    );
    const [current] = await tx
      .select()
      .from(userFeedback)
      .where(eq(userFeedback.id, input.feedbackId))
      .limit(1);
    if (!current)
      throw new ApiError(404, "feedback_not_found", "反馈不存在。");
    const [duplicate] = await tx
      .select({ id: platformAuditLogs.id })
      .from(platformAuditLogs)
      .where(eq(platformAuditLogs.idempotencyKey, input.idempotencyKey))
      .limit(1);
    if (duplicate) return;
    const now = new Date();
    const patch: Partial<typeof userFeedback.$inferInsert> = { updatedAt: now };
    const events: Array<{
      type: "note" | "reply" | "status" | "priority" | "assign";
      body: string | null;
      fromValue: string | null;
      toValue: string | null;
    }> = [];

    if (input.action === "note") {
      const note = input.note?.trim();
      if (!note)
        throw new ApiError(400, "feedback_note_required", "内部备注不能为空。");
      events.push({ type: "note", body: note.slice(0, 2000), fromValue: null, toValue: null });
    } else if (input.action === "reply") {
      const reply = input.reply?.trim();
      if (!reply)
        throw new ApiError(400, "feedback_reply_required", "回复内容不能为空。");
      patch.userReply = reply.slice(0, 2000);
      patch.userRepliedAt = now;
      events.push({ type: "reply", body: patch.userReply, fromValue: null, toValue: null });
    } else if (input.action === "status") {
      if (!input.status || !STATUSES.includes(input.status))
        throw new ApiError(400, "feedback_status_invalid", "状态无效。");
      events.push({ type: "status", body: null, fromValue: current.status, toValue: input.status });
      patch.status = input.status;
      patch.resolvedAt = input.status === "resolved" ? now : null;
    } else if (input.action === "priority") {
      if (!input.priority || !PRIORITIES.includes(input.priority))
        throw new ApiError(400, "feedback_priority_invalid", "优先级无效。");
      events.push({ type: "priority", body: null, fromValue: current.priority, toValue: input.priority });
      patch.priority = input.priority;
    } else if (input.action === "assign") {
      events.push({
        type: "assign",
        body: null,
        fromValue: current.assigneeStaffId,
        toValue: input.assigneeStaffId,
      });
      patch.assigneeStaffId = input.assigneeStaffId;
    }

    await tx
      .update(userFeedback)
      .set(patch)
      .where(eq(userFeedback.id, current.id));
    for (const event of events) {
      await tx.insert(userFeedbackEvents).values({
        feedbackId: current.id,
        actorStaffId: input.actorStaffId,
        ...event,
      });
    }
    await tx.insert(platformAuditLogs).values({
      actorStaffId: input.actorStaffId,
      capability: "feedback.manage",
      action: `feedback.${input.action}`,
      targetType: "feedback",
      targetId: current.id,
      idempotencyKey: input.idempotencyKey,
      metadata: {
        from: events[0]?.fromValue ?? "",
        to: events[0]?.toValue ?? "",
      },
    });
  });
  return adminGetFeedback(input.feedbackId);
}

export function isFeedbackCategory(value: unknown): value is FeedbackCategory {
  return typeof value === "string" && CATEGORIES.includes(value as FeedbackCategory);
}
export function isFeedbackStatus(value: unknown): value is FeedbackStatus {
  return typeof value === "string" && STATUSES.includes(value as FeedbackStatus);
}
export function isFeedbackPriority(value: unknown): value is FeedbackPriority {
  return typeof value === "string" && PRIORITIES.includes(value as FeedbackPriority);
}
