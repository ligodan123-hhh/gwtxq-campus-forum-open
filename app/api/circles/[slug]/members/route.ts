import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import {
  requireCommunityMutation,
  requireVerifiedAccount,
} from "@/lib/server/auth/session";
import { getDatabase } from "@/lib/server/db/client";
import { circlePageLimit, readCircleCursor, writeCircleCursor } from "@/lib/server/circle-read";
import {
  circleMembers,
  circles,
  conversationMembers,
  conversations,
  notifications,
  profiles,
} from "@/lib/server/db/schema";
import { hasActiveCampusIdentity } from "@/lib/server/identity";

const updateMemberSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("set_admin"), userId: z.string().uuid(), enabled: z.boolean() }),
  z.object({ action: z.literal("remove"), userId: z.string().uuid() }),
]);

async function findCircleAndMembership(slug: string, viewerId: string) {
  const db = getDatabase();
  const [circle] = await db.select().from(circles).where(eq(circles.slug, slug)).limit(1);
  if (!circle) throw new ApiError(404, "circle_not_found", "圈子不存在。");
  if (circle.lifecycleStatus !== "active")
    throw new ApiError(409, "circle_archived", "圈子已关闭，成员列表仅保留历史记录。");
  const [membership] = await db.select().from(circleMembers).where(and(
    eq(circleMembers.circleId, circle.id),
    eq(circleMembers.userId, viewerId),
  )).limit(1);
  return { circle, membership };
}

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  return withApi(async () => {
    const viewer = await requireVerifiedAccount();
    const { slug } = await params;
    const { circle, membership } = await findCircleAndMembership(slug, viewer.user.id);
    if (!membership) throw new ApiError(403, "membership_required", "加入圈子后才能查看成员。");
    const search = new URL(request.url).searchParams;
    const paginated = search.has('limit') || search.has('cursor');
    const limit = paginated ? circlePageLimit(search) : null;
    const cursor = paginated ? readCircleCursor(search.get('cursor'), circle.id, 'members') : null;
    const query = getDatabase().select({
      userId: circleMembers.userId,
      role: circleMembers.role,
      joinedAt: circleMembers.joinedAt,
      nickname: profiles.nickname,
      initials: profiles.initials,
      avatarMediaId: profiles.avatarMediaId,
      cursorAt: sql<string>`to_char(${circleMembers.joinedAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
    }).from(circleMembers)
      .innerJoin(profiles, eq(profiles.userId, circleMembers.userId))
      .where(and(eq(circleMembers.circleId, circle.id), cursor
        ? sql`(${circleMembers.joinedAt}, ${circleMembers.userId}) > (${cursor.at}::timestamptz, ${cursor.id}::uuid)` : undefined))
      .orderBy(asc(circleMembers.joinedAt), asc(circleMembers.userId));
    const rows = limit ? await query.limit(limit + 1) : await query;
    const selected = limit ? rows.slice(0, limit) : rows;
    const items = selected.map(({ cursorAt: _cursorAt, ...member }) => member);
    if (!limit) return items;
    const last = selected.at(-1);
    return { items, nextCursor: rows.length > limit && last ? writeCircleCursor(circle.id, 'members', last.cursorAt, last.userId) : null };
  });
}

export async function PATCH(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  return withApi(async () => {
    const viewer = await requireCommunityMutation("circle.manage");
    const { slug } = await params;
    const input = updateMemberSchema.parse(await request.json());
    const db = getDatabase();
    const { circle, membership } = await findCircleAndMembership(slug, viewer.user.id);
    if (!membership || (membership.role !== "owner" && membership.role !== "admin")) {
      throw new ApiError(403, "manager_required", "只有圈主或管理员可以管理成员。");
    }
    const [target] = await db.select().from(circleMembers).where(and(
      eq(circleMembers.circleId, circle.id),
      eq(circleMembers.userId, input.userId),
    )).limit(1);
    if (!target) throw new ApiError(404, "member_not_found", "成员不存在。");
    if (target.role === "owner") throw new ApiError(403, "owner_protected", "圈主不能被移除或改为管理员。");

    if (input.action === "set_admin") {
      if (membership.role !== "owner") throw new ApiError(403, "owner_required", "只有圈主可以任命或移除管理员。");
      if (input.enabled && !(await hasActiveCampusIdentity(input.userId))) {
        throw new ApiError(
          403,
          "campus_identity_required",
          "只有已完成有效校园身份认证的成员才能担任圈管理员。",
        );
      }
      await db.update(circleMembers).set({ role: input.enabled ? "admin" : "member" }).where(and(
        eq(circleMembers.circleId, circle.id),
        eq(circleMembers.userId, input.userId),
      ));
      return { userId: input.userId, role: input.enabled ? "admin" : "member" };
    }

    if (membership.role === "admin" && target.role !== "member") {
      throw new ApiError(403, "admin_boundary", "管理员只能移除普通成员。");
    }
    await db.transaction(async (tx) => {
      await tx.delete(circleMembers).where(and(
        eq(circleMembers.circleId, circle.id),
        eq(circleMembers.userId, input.userId),
      ));
      const groups = await tx.select({ id: conversations.id }).from(conversations).where(and(
        eq(conversations.circleId, circle.id),
        eq(conversations.type, "group"),
      ));
      for (const group of groups) {
        await tx.delete(conversationMembers).where(and(
          eq(conversationMembers.conversationId, group.id),
          eq(conversationMembers.userId, input.userId),
        ));
      }
      await tx.insert(notifications).values({
        recipientId: input.userId,
        actorId: viewer.user.id,
        category: "system",
        eventKey: `circle-member-removed:${circle.id}:${input.userId}:${Date.now()}`,
        entityType: "circle",
        entityId: circle.slug,
        title: "圈子成员关系更新",
        body: `你已被移出「${circle.name}」，对应圈子群聊也已退出。`,
      });
    });
    return { userId: input.userId, removed: true };
  });
}
