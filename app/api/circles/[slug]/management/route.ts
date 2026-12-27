import { and, desc, eq, inArray, isNull, or } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import { circleRoleSummary } from "@/lib/circle-governance";
import { requireViewer } from "@/lib/server/auth/session";
import { getDatabase } from "@/lib/server/db/client";
import {
  circleMembers,
  circles,
  moderationCases,
  posts,
  profiles,
} from "@/lib/server/db/schema";
import {
  recordPlatformAudit,
  requireManagementCapability,
} from "@/lib/server/management-authorization";
import {
  circleAvatarFromMap,
  loadCircleAvatarMap,
} from "@/lib/server/circle-avatar";

async function requireCircleManager(slug: string) {
  const viewer = await requireViewer();
  const db = getDatabase();
  const [circle] = await db
    .select()
    .from(circles)
    .where(eq(circles.slug, slug))
    .limit(1);
  if (!circle) throw new ApiError(404, "circle_not_found", "圈子不存在。");
  if (circle.lifecycleStatus !== "active")
    throw new ApiError(409, "circle_archived", "圈子已关闭，不能继续管理。");
  await requireManagementCapability(
    viewer.user.id,
    "circle.manage",
    { scopeType: "circle", scopeId: circle.id },
  );
  const [membership] = await db
    .select({ role: circleMembers.role })
    .from(circleMembers)
    .where(
      and(
        eq(circleMembers.circleId, circle.id),
        eq(circleMembers.userId, viewer.user.id),
      ),
    )
    .limit(1);
  if (!membership || !["owner", "admin"].includes(membership.role)) {
    throw new ApiError(
      403,
      "circle_manager_required",
      "当前账号没有该圈子的管理权限。",
    );
  }
  return {
    viewer,
    circle,
    role: membership.role as "owner" | "admin",
  };
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  return withApi(async () => {
    const { slug } = await params;
    const { circle, role } = await requireCircleManager(slug);
    const db = getDatabase();
    const [members, content] = await Promise.all([
      db
        .select({
          userId: circleMembers.userId,
          role: circleMembers.role,
          joinedAt: circleMembers.joinedAt,
          nickname: profiles.nickname,
          initials: profiles.initials,
          avatarMediaId: profiles.avatarMediaId,
        })
        .from(circleMembers)
        .innerJoin(profiles, eq(profiles.userId, circleMembers.userId))
        .where(eq(circleMembers.circleId, circle.id))
        .orderBy(circleMembers.joinedAt),
      db
        .select({
          id: posts.id,
          title: posts.title,
          body: posts.body,
          auditStatus: posts.auditStatus,
          createdAt: posts.createdAt,
          authorId: posts.authorId,
          authorName: profiles.nickname,
        })
        .from(posts)
        .innerJoin(profiles, eq(profiles.userId, posts.authorId))
        .where(
          and(
            eq(posts.circleId, circle.id),
            isNull(posts.deletedAt),
          ),
        )
        .orderBy(desc(posts.createdAt))
        .limit(100),
    ]);
    const contentIds = content.map((item) => item.id);
    const cases = await db
      .select({
        id: moderationCases.id,
        targetType: moderationCases.targetType,
        targetId: moderationCases.targetId,
        targetTitle: moderationCases.targetTitle,
        status: moderationCases.status,
        updatedAt: moderationCases.updatedAt,
      })
      .from(moderationCases)
      .where(
        and(
          inArray(moderationCases.status, ["open", "in_review"]),
          or(
            and(
              eq(moderationCases.targetType, "circle"),
              eq(moderationCases.targetId, circle.id),
            ),
            contentIds.length
              ? and(
                  eq(moderationCases.targetType, "post"),
                  inArray(moderationCases.targetId, contentIds),
                )
              : undefined,
          ),
        ),
      )
      .orderBy(desc(moderationCases.updatedAt));
    const avatarMap = await loadCircleAvatarMap([circle.avatarMediaId]);
    return {
      circle: {
        id: circle.id,
        slug: circle.slug,
        name: circle.name,
        description: circle.description,
        category: circle.category,
        avatarMediaId: circle.avatarMediaId,
        avatar: circleAvatarFromMap(circle.avatarMediaId, avatarMap),
        avatarUrl:
          circleAvatarFromMap(circle.avatarMediaId, avatarMap)?.publicUrl ?? null,
      },
      roleSummary: circleRoleSummary(role),
      members: members.map((member) => ({
        ...member,
        joinedAt: member.joinedAt.toISOString(),
      })),
      content: content.map((item) => ({
        ...item,
        title: item.title || item.body.slice(0, 60) || "未命名内容",
        createdAt: item.createdAt.toISOString(),
      })),
      pendingCases: cases.map((item) => ({
        ...item,
        updatedAt: item.updatedAt.toISOString(),
      })),
    };
  });
}


const contentActionSchema = z.object({
  postId: z.string().uuid(),
  action: z.enum(["hide", "restore"]),
  reason: z.string().trim().min(4).max(500),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  return withApi(async () => {
    const { slug } = await params;
    const { viewer, circle } = await requireCircleManager(slug);
    await requireManagementCapability(
      viewer.user.id,
      "circle.content.moderate",
      { scopeType: "circle", scopeId: circle.id },
    );
    const input = contentActionSchema.parse(await request.json());
    const db = getDatabase();
    const [target] = await db
      .select()
      .from(posts)
      .where(
        and(
          eq(posts.id, input.postId),
          eq(posts.circleId, circle.id),
          isNull(posts.deletedAt),
        ),
      )
      .limit(1);
    if (!target)
      throw new ApiError(404, "post_not_found", "圈内内容不存在。");
    const auditStatus = input.action === "hide" ? "hidden" : "approved";
    await db
      .update(posts)
      .set({ auditStatus, updatedAt: new Date() })
      .where(eq(posts.id, target.id));
    await recordPlatformAudit({
      actorId: viewer.user.id,
      capability: "circle.content.moderate",
      action: `circle_content.${input.action}`,
      targetType: "post",
      targetId: target.id,
      scopeType: "circle",
      scopeId: circle.id,
      reason: input.reason,
      metadata: { previousAuditStatus: target.auditStatus, auditStatus },
    });
    return { id: target.id, auditStatus };
  });
}
