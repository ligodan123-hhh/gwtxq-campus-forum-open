import { and, desc, eq, gte, ilike, or } from "drizzle-orm";

import {
  createAdminListPage,
  parseAdminListPagination,
} from "@/lib/admin-pagination";
import { ApiError, withApi } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import {
  moderationAuditLogs,
  platformAuditLogs,
  profiles,
  staffAccounts,
} from "@/lib/server/db/schema";
import { requirePlatformCapability } from "@/lib/server/management-authorization";

export async function GET(request: Request) {
  return withApi(async () => {
    await requirePlatformCapability("audit.read");
    const search = new URL(request.url).searchParams;
    const query = (search.get("q") ?? "").trim();
    const requestedDays = Number(search.get("days") ?? 7);
    const since = Number.isFinite(requestedDays) && requestedDays > 0
      ? new Date(Date.now() - Math.min(requestedDays, 365) * 86_400_000)
      : null;
    const { limit, offset } = parseAdminListPagination(search);
    // 精确筛选：未提供或空串表示不筛选；提供了非法字符必须明确拒绝，
    // 不能静默丢弃条件后返回未筛选结果（fail-open）。查询本身仍走参数化。
    const parseExactFilter = (raw: string | null): string | null => {
      if (raw === null) return null;
      const value = raw.trim();
      if (value === "") return null;
      if (!/^[a-z0-9_.-]{1,64}$/i.test(value)) {
        throw new ApiError(
          400,
          "invalid_filter",
          "筛选条件只允许字母、数字、下划线、点与连字符",
        );
      }
      return value;
    };
    const eventTypeFilter = parseExactFilter(search.get("eventType"));
    const entityTypeFilter = parseExactFilter(search.get("entityType"));
    const db = getDatabase();
    const rows = await db
      .select({
        item: moderationAuditLogs,
        legacyActor: profiles,
        staffActor: staffAccounts,
      })
      .from(moderationAuditLogs)
      .leftJoin(profiles, eq(profiles.userId, moderationAuditLogs.actorId))
      .leftJoin(
        staffAccounts,
        eq(staffAccounts.id, moderationAuditLogs.actorStaffId),
      )
      .where(and(
        since ? gte(moderationAuditLogs.createdAt, since) : undefined,
        eventTypeFilter
          ? eq(moderationAuditLogs.eventType, eventTypeFilter)
          : undefined,
        entityTypeFilter
          ? eq(moderationAuditLogs.entityType, entityTypeFilter)
          : undefined,
        query
          ? or(
              ilike(moderationAuditLogs.eventType, `%${query}%`),
              ilike(moderationAuditLogs.entityType, `%${query}%`),
              ilike(moderationAuditLogs.entityId, `%${query}%`),
              ilike(moderationAuditLogs.note, `%${query}%`),
              ilike(profiles.nickname, `%${query}%`),
              ilike(staffAccounts.displayName, `%${query}%`),
            )
          : undefined,
      ))
      .orderBy(
        desc(moderationAuditLogs.createdAt),
        desc(moderationAuditLogs.id),
      )
      .limit(offset + limit + 1);
    const platformRows = await db
      .select({ item: platformAuditLogs, legacyActor: profiles, staffActor: staffAccounts })
      .from(platformAuditLogs)
      .leftJoin(profiles, eq(profiles.userId, platformAuditLogs.actorId))
      .leftJoin(staffAccounts, eq(staffAccounts.id, platformAuditLogs.actorStaffId))
      .where(and(
        since ? gte(platformAuditLogs.createdAt, since) : undefined,
        eventTypeFilter
          ? eq(platformAuditLogs.action, eventTypeFilter)
          : undefined,
        entityTypeFilter
          ? eq(platformAuditLogs.targetType, entityTypeFilter)
          : undefined,
        query
          ? or(
              ilike(platformAuditLogs.action, `%${query}%`),
              ilike(platformAuditLogs.targetType, `%${query}%`),
              ilike(platformAuditLogs.targetId, `%${query}%`),
              ilike(platformAuditLogs.reason, `%${query}%`),
              ilike(profiles.nickname, `%${query}%`),
              ilike(staffAccounts.displayName, `%${query}%`),
            )
          : undefined,
      ))
      .orderBy(desc(platformAuditLogs.createdAt), desc(platformAuditLogs.id))
      .limit(offset + limit + 1);
    const combined = [
      ...rows.map(({ item, legacyActor, staffActor }) => ({
        id: item.id,
        eventType: item.eventType,
        entityType: item.entityType,
        entityId: item.entityId,
        note: item.note,
        result: "已记录",
        actorName: staffActor?.displayName ?? legacyActor?.nickname ?? "系统",
        createdAt: item.createdAt.toISOString(),
      })),
      ...platformRows.map(({ item, legacyActor, staffActor }) => ({
        id: item.id,
        eventType: item.action,
        entityType: item.targetType,
        entityId: item.targetId,
        note: item.reason,
        result: typeof item.metadata.result === "string" ? item.metadata.result : "成功",
        actorName: staffActor?.displayName ?? legacyActor?.nickname ?? "系统",
        createdAt: item.createdAt.toISOString(),
      })),
    ].sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    const page = createAdminListPage(combined.slice(offset), offset, limit);
    return {
      items: page.items,
      nextCursor: page.nextCursor,
    };
  });
}
