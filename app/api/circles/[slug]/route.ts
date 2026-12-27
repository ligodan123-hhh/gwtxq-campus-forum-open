import { and, count, desc, eq, inArray, ne } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import { enqueueAutomatedReviewCase } from "@/lib/server/automated-moderation";
import { contentRiskUserMessage } from "@/lib/content-risk";
import { evaluateContentRiskWithActiveRules } from "@/lib/server/content-risk";
import {
  requireCampusMember,
  requireCommunityMutation,
} from "@/lib/server/auth/session";
import { hydratePosts } from "@/lib/server/data/posts";
import { activeContentOperationPostIds } from "@/lib/server/community-ops";
import { findVisibleCircle, publicCircleContent } from "@/lib/server/circle-read";
import { getDatabase } from "@/lib/server/db/client";
import { circleMembers, circles, conversationMembers, conversations, posts, profiles, users } from "@/lib/server/db/schema";
import {
  assertMediaOwnedAndReady,
  cleanupUnreferencedMedia,
} from "@/lib/server/media-lifecycle";
import {
  circleAvatarFromMap,
  loadCircleAvatarMap,
} from "@/lib/server/circle-avatar";
import {
  activeCircleCondition,
  circleAllowsNewActivity,
} from "@/lib/server/circle-lifecycle";

const findCircle = findVisibleCircle;

const updateCircleSchema = z.object({
  name: z.string().trim().min(2).max(40).optional(),
  description: z.string().trim().max(300).optional(),
  avatarMediaId: z.string().uuid().nullable().optional(),
});

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  return withApi(async () => {
    const viewer = await requireCampusMember();
    const { slug } = await params;
    const circle = await findCircle(slug, viewer?.user.id);
    if (!circle) throw new ApiError(404, "not_found", "圈子不存在或不可见。" );
    const db = getDatabase();
    const [membership] = viewer ? await db.select().from(circleMembers).where(and(eq(circleMembers.circleId, circle.id), eq(circleMembers.userId, viewer.user.id))).limit(1) : [];
    const summaryOnly = new URL(request.url).searchParams.get('view') === 'summary';
    const rows = summaryOnly ? [] : await db.select({ post: posts, profile: profiles, user: users, circle: circles })
      .from(posts)
      .innerJoin(users, eq(users.id, posts.authorId))
      .innerJoin(profiles, eq(profiles.userId, users.id))
      .leftJoin(circles, eq(circles.id, posts.circleId))
      .where(and(eq(posts.circleId, circle.id), publicCircleContent(viewer.user.id)))
      .orderBy(desc(posts.createdAt));

    // 相似圈子：同分类的其他公开圈子，排除当前，limit 4
    const relatedRows = await db
      .select({
        id: circles.id,
        slug: circles.slug,
        name: circles.name,
        description: circles.description,
        category: circles.category,
        avatarMediaId: circles.avatarMediaId,
      })
      .from(circles)
      .where(and(
        eq(circles.category, circle.category),
        ne(circles.id, circle.id),
        activeCircleCondition,
        eq(circles.visibility, "public"),
        eq(circles.auditStatus, "approved"),
      ))
      .orderBy(desc(circles.createdAt))
      .limit(4);
    const relatedIds = relatedRows.map((row) => row.id);
    const memberRowsQuery = db.select({
      userId: circleMembers.userId,
      role: circleMembers.role,
      joinedAt: circleMembers.joinedAt,
      nickname: profiles.nickname,
      initials: profiles.initials,
    })
      .from(circleMembers)
      .innerJoin(profiles, eq(profiles.userId, circleMembers.userId))
      .where(eq(circleMembers.circleId, circle.id))
      .orderBy(circleMembers.joinedAt)
      .limit(30);
    const memberTotalQuery = db.select({ total: count() }).from(circleMembers).where(eq(circleMembers.circleId, circle.id));
    const postTotalQuery = db.select({ total: count() }).from(posts).where(and(eq(posts.circleId, circle.id), publicCircleContent(viewer.user.id)));
    const [relatedStats, memberTotal, postTotal, memberRows] = await Promise.all([
      relatedIds.length
        ? Promise.all([
            db.select({ circleId: circleMembers.circleId, total: count() }).from(circleMembers).where(inArray(circleMembers.circleId, relatedIds)).groupBy(circleMembers.circleId),
            db.select({ circleId: posts.circleId, total: count() }).from(posts).where(and(inArray(posts.circleId, relatedIds), publicCircleContent(viewer.user.id))).groupBy(posts.circleId),
          ])
        : Promise.resolve([[], []] as const),
      memberTotalQuery,
      postTotalQuery,
      memberRowsQuery,
    ]);
    const [relatedMembers, relatedPosts] = relatedStats;
    const mediaMap = await loadCircleAvatarMap([
      circle.avatarMediaId,
      ...relatedRows.map((row) => row.avatarMediaId),
    ]);
    const relatedCircles = relatedRows.map((row) => ({
      ...row,
      avatarUrl:
        circleAvatarFromMap(row.avatarMediaId, mediaMap)?.publicUrl ?? null,
      stats: {
        members: Number(relatedMembers.find((item) => item.circleId === row.id)?.total ?? 0),
        posts: Number(relatedPosts.find((item) => item.circleId === row.id)?.total ?? 0),
      },
    }));

    const avatar = circleAvatarFromMap(circle.avatarMediaId, mediaMap);
    const slots = summaryOnly ? { circle_pinned: [] } : await activeContentOperationPostIds(["circle_pinned"], circle.id);
    const hydrated = await hydratePosts(rows, viewer.user.id);
    const orderedPins = slots.circle_pinned ?? [];
    const pinned = orderedPins.flatMap(id => hydrated.filter(item => item.id === id)).slice(0, 3);
    const pinnedIds = new Set(pinned.map(item => item.id));

    return {
      ...circle,
      avatar,
      viewer: { joined: Boolean(membership), role: membership?.role ?? null, owner: circle.ownerId === viewer?.user.id },
      stats: {
        members: Number(memberTotal[0]?.total ?? 0),
        posts: Number(postTotal[0]?.total ?? 0),
      },
      members: memberRows.map((member) => ({
        ...member,
        joinedAt: member.joinedAt.toISOString(),
      })),
      items: [...pinned, ...hydrated.filter(item => !pinnedIds.has(item.id))],
      pinnedPostIds: [...pinnedIds],
      relatedCircles,
    };
  });
}

export async function POST(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  return withApi(async () => {
    const viewer = await requireCommunityMutation("circle.join");
    const { slug } = await params;
    const circle = await findCircle(slug, viewer.user.id);
    if (!circle || !circleAllowsNewActivity(circle)) throw new ApiError(404, "not_found", "圈子不存在、已关闭或暂不可加入。" );
    await getDatabase().transaction(async (tx) => {
      await tx.insert(circleMembers).values({ circleId: circle.id, userId: viewer.user.id }).onConflictDoNothing();
      let [conversation] = await tx.select().from(conversations).where(and(eq(conversations.circleId, circle.id), eq(conversations.type, "group"))).limit(1);
      if (!conversation) {
        const inserted = await tx.insert(conversations).values({ type: "group", circleId: circle.id, title: circle.name }).onConflictDoNothing().returning();
        [conversation] = inserted;
        if (!conversation) [conversation] = await tx.select().from(conversations).where(eq(conversations.circleId, circle.id)).limit(1);
      }
      if (conversation) await tx.insert(conversationMembers).values({ conversationId: conversation.id, userId: viewer.user.id }).onConflictDoNothing();
    });
    return { joined: true };
  });
}

export async function PATCH(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  return withApi(async () => {
    const viewer = await requireCommunityMutation("circle.manage");
    const input = updateCircleSchema.parse(await request.json());
    const { slug } = await params;
    const db = getDatabase();
    const circle = await findCircle(slug, viewer.user.id);
    if (!circle) throw new ApiError(404, "not_found", "圈子不存在。");
    if (circle.lifecycleStatus !== "active")
      throw new ApiError(409, "circle_archived", "圈子已关闭，不能继续修改资料。");
    const [membership] = await db
      .select()
      .from(circleMembers)
      .where(
        and(
          eq(circleMembers.circleId, circle.id),
          eq(circleMembers.userId, viewer.user.id),
          inArray(circleMembers.role, ["owner", "admin"]),
        ),
      )
      .limit(1);
    if (!membership) {
      throw new ApiError(
        403,
        "manager_required",
        "只有圈主或圈子管理员可以修改圈子资料。",
      );
    }
    // 校验新头像属于当前操作者且用途正确，防止拿别人的图当圈子头像。
    if (input.avatarMediaId) {
      await assertMediaOwnedAndReady(input.avatarMediaId, viewer.user.id, [
        "circle-avatar",
      ]);
    }
    const updates: Partial<{
      name: string;
      description: string;
      avatarMediaId: string | null;
      updatedAt: Date;
    }> = { updatedAt: new Date() };
    if (typeof input.name === "string") updates.name = input.name;
    if (typeof input.description === "string") updates.description = input.description;
    if (input.avatarMediaId !== undefined) {
      updates.avatarMediaId = input.avatarMediaId;
    }
    // C1: 圈子名称/简介对外可见，修改时同样过风险规则。
    let circleRisk: Awaited<ReturnType<typeof evaluateContentRiskWithActiveRules>> | null = null;
    if (typeof input.name === "string" || typeof input.description === "string") {
      circleRisk = await evaluateContentRiskWithActiveRules(
        {
          scope: "circle",
          title: input.name ?? circle.name,
          body: input.description ?? circle.description,
        },
        { authorId: viewer.user.id, targetType: "circle" },
      );
      if (circleRisk.riskLevel === "HIGH") {
        throw new ApiError(422, "content_blocked", contentRiskUserMessage("circle"));
      }
    }
    const [updated] = await db
      .update(circles)
      .set(updates)
      .where(eq(circles.id, circle.id))
      .returning();
    if (circleRisk?.riskLevel === "MEDIUM") {
      await db.transaction(async (tx) => {
        await enqueueAutomatedReviewCase(tx, {
          targetType: "circle",
          targetId: circle.id,
          ownerId: circle.ownerId ?? viewer.user.id,
          title: `圈子：${updated.name}`,
          risk: circleRisk,
        });
      });
    }
    // 替换头像后清理旧 media（若旧头像不再被任何对象引用）。
    if (
      input.avatarMediaId !== undefined &&
      circle.avatarMediaId &&
      circle.avatarMediaId !== input.avatarMediaId
    ) {
      await cleanupUnreferencedMedia([circle.avatarMediaId]);
    }
    const mediaMap = await loadCircleAvatarMap([updated.avatarMediaId]);
    return {
      ...updated,
      avatar: circleAvatarFromMap(updated.avatarMediaId, mediaMap),
      avatarUrl:
        circleAvatarFromMap(updated.avatarMediaId, mediaMap)?.publicUrl ?? null,
    };
  });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  return withApi(async () => {
    const viewer = await requireCampusMember();
    const { slug } = await params;
    const circle = await findCircle(slug, viewer.user.id);
    if (!circle) throw new ApiError(404, "not_found", "圈子不存在。" );
    if (circle.lifecycleStatus !== "active")
      throw new ApiError(409, "circle_archived", "圈子已关闭，不能继续操作。");
    if (circle.ownerId === viewer.user.id) throw new ApiError(400, "owner_cannot_leave", "圈主不能直接退出自己的圈子。" );
    await getDatabase().transaction(async (tx) => {
      await tx.delete(circleMembers).where(and(eq(circleMembers.circleId, circle.id), eq(circleMembers.userId, viewer.user.id)));
      const groups = await tx.select({ id: conversations.id }).from(conversations).where(and(eq(conversations.circleId, circle.id), eq(conversations.type, "group")));
      for (const group of groups) {
        await tx.delete(conversationMembers).where(and(eq(conversationMembers.conversationId, group.id), eq(conversationMembers.userId, viewer.user.id)));
      }
    });
    return { joined: false };
  });
}
