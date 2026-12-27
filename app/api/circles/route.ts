import { and, count, desc, eq, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";

import { withApi } from "@/lib/server/api-response";
import { ApiError } from "@/lib/server/api-response";
import { enqueueAutomatedReviewCase } from "@/lib/server/automated-moderation";
import { contentRiskUserMessage } from "@/lib/content-risk";
import { evaluateContentRiskWithActiveRules } from "@/lib/server/content-risk";
import {
  requireCampusMember,
  requireCommunityMutation,
} from "@/lib/server/auth/session";
import { requireCapability } from "@/lib/server/capability-policy";
import { getDatabase } from "@/lib/server/db/client";
import { circleMembers, circles, conversationMembers, conversations, posts } from "@/lib/server/db/schema";
import {
  CIRCLE_CREATION_RULES,
  validateCircleCandidate,
} from "@/lib/circle-governance";
import { getServerCircleCreationEligibility } from "@/lib/server/circle-governance";
import { isPlatformFeatureEnabled } from "@/lib/server/feature-flags";
import {
  circleAvatarFromMap,
  loadCircleAvatarMap,
} from "@/lib/server/circle-avatar";
import { activeCircleCondition } from "@/lib/server/circle-lifecycle";
import { publicCircleContent } from "@/lib/server/circle-read";

const schema = z.object({ name: z.string().trim().min(2).max(40), slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{3,40}$/), description: z.string().trim().min(1).max(1_000), category: z.string().trim().min(1).max(30) });

export async function GET() {
  return withApi(async () => {
    const viewer = await requireCampusMember();
    const db = getDatabase();
    const rows = await db.select().from(circles)
      .where(and(
        activeCircleCondition,
        eq(circles.visibility, "public"),
        or(eq(circles.auditStatus, "approved"), eq(circles.ownerId, viewer.user.id)),
      ))
      .orderBy(desc(circles.official), desc(circles.createdAt));
    const ids = rows.map((row) => row.id);
    const [members, postCounts, viewerMemberships] = ids.length ? await Promise.all([
      db.select({ circleId: circleMembers.circleId, total: count() }).from(circleMembers).where(inArray(circleMembers.circleId, ids)).groupBy(circleMembers.circleId),
      db.select({ circleId: posts.circleId, total: count() }).from(posts).where(and(inArray(posts.circleId, ids), publicCircleContent(viewer.user.id))).groupBy(posts.circleId),
      db.select({ circleId: circleMembers.circleId, role: circleMembers.role }).from(circleMembers).where(and(eq(circleMembers.userId, viewer.user.id), inArray(circleMembers.circleId, ids))),
    ]) : [[], [], []];
    const avatarMap = await loadCircleAvatarMap(
      rows.map((circle) => circle.avatarMediaId),
    );
    return rows.map((circle) => ({
      ...circle,
      avatar: circleAvatarFromMap(circle.avatarMediaId, avatarMap),
      avatarUrl:
        circleAvatarFromMap(circle.avatarMediaId, avatarMap)?.publicUrl ?? null,
      stats: {
        members: Number(members.find((item) => item.circleId === circle.id)?.total ?? 0),
        posts: Number(postCounts.find((item) => item.circleId === circle.id)?.total ?? 0),
      },
      viewer: {
        joined: viewerMemberships.some((item) => item.circleId === circle.id),
        role: viewerMemberships.find((item) => item.circleId === circle.id)?.role ?? null,
        owner: circle.ownerId === viewer.user.id,
      },
    }));
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const viewer = await requireCommunityMutation("circle.create");
    if (!(await isPlatformFeatureEnabled("circleCreation")))
      throw new ApiError(
        409,
        "circle_creation_paused",
        "圈子创建当前已暂停，已有圈子和历史申请不受影响。",
      );
    await requireCapability(viewer, "circle.create");
    const eligibility = await getServerCircleCreationEligibility(viewer.user.id);
    if (!eligibility.canCreate) throw new ApiError(403, "circle_creation_not_eligible", eligibility.reason);
    const input = schema.parse(await request.json());
    // C1: 圈子名称与简介对外可见，先过风险规则再建圈。
    const risk = await evaluateContentRiskWithActiveRules(
      { scope: "circle", title: input.name, body: input.description },
      { authorId: viewer.user.id, targetType: "circle" },
    );
    if (risk.riskLevel === "HIGH") {
      throw new ApiError(422, "content_blocked", contentRiskUserMessage("circle"));
    }
    const existing = await getDatabase()
      .select({
        name: circles.name,
        slug: circles.slug,
        category: circles.category,
        lifecycleStatus: circles.lifecycleStatus,
      })
      .from(circles);
    if (existing.some((circle) => circle.slug === input.slug)) {
      throw new ApiError(409, "slug_reserved", "这个圈子链接已经使用过，请更换链接。");
    }
    const validation = validateCircleCandidate(
      input,
      existing.filter((circle) => circle.lifecycleStatus === "active"),
    );
    if (!validation.allowed)
      throw new ApiError(409, validation.code, validation.message);
    const [circle] = await getDatabase().transaction(async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext(${`circle-owner:${viewer.user.id}`}))`,
      );
      const activeOwnedCount = await tx.$count(
        circles,
        and(
          eq(circles.ownerId, viewer.user.id),
          eq(circles.lifecycleStatus, "active"),
          inArray(circles.auditStatus, ["pending", "approved"]),
        ),
      );
      if (activeOwnedCount >= CIRCLE_CREATION_RULES.maxOwned) {
        throw new ApiError(
          409,
          "circle_creation_quota_conflict",
          "当前圈子名额已使用，请刷新后重试。",
        );
      }
      const rows = await tx.insert(circles).values({
        ...input,
        ownerId: viewer.user.id,
        auditStatus: "approved",
      }).returning();
      if (rows[0]) {
        await tx.insert(circleMembers).values({ circleId: rows[0].id, userId: viewer.user.id, role: "owner" });
        const [conversation] = await tx.insert(conversations).values({ type: "group", circleId: rows[0].id, title: rows[0].name }).returning();
        if (conversation) await tx.insert(conversationMembers).values({ conversationId: conversation.id, userId: viewer.user.id });
        if (risk.riskLevel === "MEDIUM") {
          await enqueueAutomatedReviewCase(tx, {
            targetType: "circle",
            targetId: rows[0].id,
            ownerId: viewer.user.id,
            title: `圈子：${rows[0].name}`,
            risk,
          });
        }
      }
      return rows;
    });
    return circle;
  });
}
