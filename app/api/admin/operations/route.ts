import {
  and,
  desc,
  eq,
  gt,
  ilike,
  inArray,
  isNotNull,
  isNull,
  not,
  or,
  sql,
  type SQLWrapper,
} from "drizzle-orm";
import { z } from "zod";

import {
  createAdminListPage,
  parseAdminListPagination,
} from "@/lib/admin-pagination";
import {
  adminCircleVisibilityLabel,
  adminPostTypeLabel,
  adminVisibilityLabel,
  type AdminOperationItemViewModel,
  type AdminOperationTargetType,
} from "@/lib/management";
import type { ModerationActionType } from "@/lib/moderation";
import { withApi } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import {
  circles,
  comments,
  moderationActions,
  moderationCases,
  mediaAssets,
  posts,
  profiles,
  users,
} from "@/lib/server/db/schema";
import { requirePlatformCapability } from "@/lib/server/management-authorization";

const sectionSchema = z.enum([
  "content",
  "users",
  "circles",
  "system",
]);

type OperationSection = z.infer<typeof sectionSchema>;

function capabilityForSection(section: OperationSection) {
  if (section === "content") return "content.review" as const;
  if (section === "users") return "user.read" as const;
  if (section === "system") return "system.read" as const;
  return "circle.archive" as const;
}

function sortAndPage(
  items: AdminOperationItemViewModel[],
  offset: number,
  limit: number,
  prioritizeReview = false,
) {
  const reviewPriority = (status: string) => {
    if (status === "pending") return 0;
    if (status === "hidden" || status === "rejected") return 1;
    if (status === "platform_removed") return 2;
    if (status === "author_deleted") return 3;
    return 4;
  };
  items.sort((left, right) => {
    if (prioritizeReview) {
      const byPriority =
        reviewPriority(left.status) - reviewPriority(right.status);
      if (byPriority !== 0) return byPriority;
    }
    const byUpdatedAt = (right.updatedAt ?? "").localeCompare(
      left.updatedAt ?? "",
    );
    if (byUpdatedAt !== 0) return byUpdatedAt;
    return `${right.targetType}:${right.id}`.localeCompare(
      `${left.targetType}:${left.id}`,
    );
  });
  return createAdminListPage(
    items.slice(offset, offset + limit + 1),
    offset,
    limit,
  );
}

function hasActiveAction(
  targetType: AdminOperationTargetType,
  targetId: SQLWrapper,
  actionType?: ModerationActionType,
) {
  return sql<boolean>`exists (
    select 1
    from "moderation_actions" as "active_action"
    where "active_action"."target_type" = ${targetType}
      and "active_action"."target_id" = cast(${targetId} as text)
      ${actionType ? sql`and "active_action"."action_type" = ${actionType}` : sql``}
      and "active_action"."status" = 'active'
      and (
        "active_action"."expires_at" is null
        or "active_action"."expires_at" > now()
      )
  )`;
}

async function attachGovernance(
  items: AdminOperationItemViewModel[],
): Promise<AdminOperationItemViewModel[]> {
  if (!items.length) return items;
  const db = getDatabase();
  const now = new Date();
  const ids = items.map((item) => item.id);
  const [actionRows, caseRows] = await Promise.all([
    db
      .select({
        targetType: moderationActions.targetType,
        targetId: moderationActions.targetId,
        actionType: moderationActions.actionType,
      })
      .from(moderationActions)
      .where(
        and(
          inArray(moderationActions.targetId, ids),
          eq(moderationActions.status, "active"),
          or(
            isNull(moderationActions.expiresAt),
            gt(moderationActions.expiresAt, now),
          ),
        ),
      ),
    db
      .select({
        id: moderationCases.id,
        targetType: moderationCases.targetType,
        targetId: moderationCases.targetId,
      })
      .from(moderationCases)
      .where(
        and(
          inArray(moderationCases.targetId, ids),
          inArray(moderationCases.status, ["open", "in_review"]),
        ),
      ),
  ]);
  const actions = new Map<string, string[]>();
  for (const action of actionRows) {
    const key = `${action.targetType}:${action.targetId}`;
    actions.set(key, [
      ...(actions.get(key) ?? []),
      action.actionType,
    ]);
  }
  const cases = new Map(
    caseRows.map((item) => [`${item.targetType}:${item.targetId}`, item.id]),
  );
  return items.map((item) => {
    const key = `${item.targetType}:${item.id}`;
    const activeActionTypes = actions.get(key) ?? [];
    let status = item.status;
    if (
      status === "deleted" &&
      activeActionTypes.includes("content_remove")
    ) {
      status = "platform_removed";
    } else if (status === "deleted") {
      status = "author_deleted";
    } else if (
      item.targetType === "circle" &&
      activeActionTypes.includes("circle_freeze")
    ) {
      status = "frozen";
    } else if (
      item.targetType === "organization" &&
      activeActionTypes.includes("organization_freeze")
    ) {
      status = "frozen";
    }
    return {
      ...item,
      status,
      openCaseId: cases.get(key) ?? null,
      activeActionTypes,
    };
  });
}

export async function GET(request: Request) {
  return withApi(async () => {
    const search = new URL(request.url).searchParams;
    const section = sectionSchema.parse(search.get("section"));
    const query = (search.get("q") ?? "").trim();
    const queryUuid = z.string().uuid().safeParse(query);
    const status = search.get("status") ?? "all";
    const targetType = search.get("targetType") ?? "all";
    const accountState = search.get("accountState") ?? "all";
    const verification = search.get("verification") ?? "all";
    const { limit, offset } = parseAdminListPagination(search);
    const queryLimit = offset + limit + 1;
    await requirePlatformCapability(capabilityForSection(section));
    const db = getDatabase();

    if (section === "content") {
      const includePosts = targetType === "all" || targetType === "post";
      const includeComments = targetType === "all" || targetType === "comment";
      const postRemoved = hasActiveAction(
        "post",
        posts.id,
        "content_remove",
      );
      const commentRemoved = hasActiveAction(
        "comment",
        comments.id,
        "content_remove",
      );
      const postStatusCondition =
        status === "all"
          ? undefined
          : status === "platform_removed"
            ? and(isNotNull(posts.deletedAt), postRemoved)
            : status === "author_deleted"
              ? and(isNotNull(posts.deletedAt), not(postRemoved))
              : ["risk_low", "risk_medium", "risk_high"].includes(status)
                ? and(
                    isNull(posts.deletedAt),
                    eq(
                      posts.moderationRiskLevel,
                      status.replace("risk_", "").toUpperCase() as
                        | "LOW"
                        | "MEDIUM"
                        | "HIGH",
                    ),
                  )
              : ["approved", "pending", "rejected", "hidden"].includes(status)
                ? and(
                    isNull(posts.deletedAt),
                    eq(
                      posts.auditStatus,
                      status as "approved" | "pending" | "rejected" | "hidden",
                    ),
                  )
                : sql<boolean>`false`;
      const commentStatusCondition =
        status === "all"
          ? undefined
          : status === "platform_removed"
            ? and(isNotNull(comments.deletedAt), commentRemoved)
            : status === "author_deleted"
              ? and(isNotNull(comments.deletedAt), not(commentRemoved))
              : ["risk_low", "risk_medium", "risk_high"].includes(status)
                ? and(
                    isNull(comments.deletedAt),
                    eq(
                      comments.moderationRiskLevel,
                      status.replace("risk_", "").toUpperCase() as
                        | "LOW"
                        | "MEDIUM"
                        | "HIGH",
                    ),
                  )
              : ["approved", "pending", "rejected", "hidden"].includes(status)
                ? and(
                    isNull(comments.deletedAt),
                    eq(
                      comments.auditStatus,
                      status as "approved" | "pending" | "rejected" | "hidden",
                    ),
                  )
                : sql<boolean>`false`;
      const postReviewPriority = sql<number>`case
        when ${posts.deletedAt} is null and ${posts.moderationRiskLevel} = 'HIGH' then 0
        when ${posts.deletedAt} is null and ${posts.moderationRiskLevel} = 'MEDIUM' then 1
        when ${posts.deletedAt} is null and ${posts.auditStatus} = 'pending' then 2
        when ${posts.deletedAt} is null and ${posts.auditStatus} in ('hidden', 'rejected') then 3
        when ${postRemoved} then 4
        when ${posts.deletedAt} is not null then 5
        else 6
      end`;
      const commentReviewPriority = sql<number>`case
        when ${comments.deletedAt} is null and ${comments.moderationRiskLevel} = 'HIGH' then 0
        when ${comments.deletedAt} is null and ${comments.moderationRiskLevel} = 'MEDIUM' then 1
        when ${comments.deletedAt} is null and ${comments.auditStatus} = 'pending' then 2
        when ${comments.deletedAt} is null and ${comments.auditStatus} in ('hidden', 'rejected') then 3
        when ${commentRemoved} then 4
        when ${comments.deletedAt} is not null then 5
        else 6
      end`;
      const [postRows, commentRows] = await Promise.all([
        includePosts
          ? db
              .select({ post: posts, author: profiles, circle: circles })
              .from(posts)
              .innerJoin(profiles, eq(profiles.userId, posts.authorId))
              .leftJoin(circles, eq(circles.id, posts.circleId))
              .where(
                and(
                  postStatusCondition,
                  query
                    ? or(
                        ilike(posts.title, `%${query}%`),
                        ilike(posts.body, `%${query}%`),
                        ilike(profiles.nickname, `%${query}%`),
                        queryUuid.success
                          ? eq(posts.id, queryUuid.data)
                          : sql<boolean>`false`,
                      )
                    : undefined,
                ),
              )
              .orderBy(postReviewPriority, desc(posts.updatedAt), desc(posts.id))
              .limit(queryLimit)
          : Promise.resolve([]),
        includeComments
          ? db
              .select({
                comment: comments,
                author: profiles,
                post: posts,
              })
              .from(comments)
              .innerJoin(profiles, eq(profiles.userId, comments.authorId))
              .innerJoin(posts, eq(posts.id, comments.postId))
              .where(
                and(
                  commentStatusCondition,
                  query
                    ? or(
                        ilike(comments.body, `%${query}%`),
                        ilike(profiles.nickname, `%${query}%`),
                        ilike(posts.title, `%${query}%`),
                        queryUuid.success
                          ? eq(comments.id, queryUuid.data)
                          : sql<boolean>`false`,
                      )
                    : undefined,
                ),
              )
              .orderBy(
                commentReviewPriority,
                desc(comments.updatedAt),
                desc(comments.id),
              )
              .limit(queryLimit)
          : Promise.resolve([]),
      ]);
      const baseItems: AdminOperationItemViewModel[] = [
        ...postRows.map(({ post, author, circle }) => ({
          id: post.id,
          targetType: "post" as const,
          title: post.title || post.body.slice(0, 60) || "未命名内容",
          subtitle: `${author.nickname}${circle ? ` · ${circle.name}` : ""}`,
          status: post.deletedAt ? "deleted" : post.auditStatus,
          meta: `${adminPostTypeLabel(post.type)} · ${adminVisibilityLabel(
            post.visibility,
          )}`,
          updatedAt: post.updatedAt.toISOString(),
          openCaseId: null,
          activeActionTypes: [],
          risk: {
            level: post.moderationRiskLevel,
            score: post.moderationRiskScore,
            reasonCodes: post.moderationReasonCodes,
            ruleVersion: post.moderationRuleVersion,
            visibility: post.moderationVisibility,
          },
        })),
        ...commentRows.map(({ comment, author, post }) => ({
          id: comment.id,
          targetType: "comment" as const,
          title: comment.body.slice(0, 72) || "空评论",
          subtitle: `${author.nickname} · 回复《${post.title || post.body.slice(0, 24)}》`,
          status: comment.deletedAt ? "deleted" : comment.auditStatus,
          meta: comment.parentId ? "二级回复" : "一级评论",
          updatedAt: comment.updatedAt.toISOString(),
          openCaseId: null,
          activeActionTypes: [],
          risk: {
            level: comment.moderationRiskLevel,
            score: comment.moderationRiskScore,
            reasonCodes: comment.moderationReasonCodes,
            ruleVersion: comment.moderationRuleVersion,
            visibility: comment.moderationVisibility,
          },
        })),
      ];
      return {
        section,
        ...sortAndPage(
          await attachGovernance(baseItems),
          offset,
          limit,
          status === "all",
        ),
      };
    }

    if (section === "users") {
      const rows = await db
        .select({ user: users, profile: profiles })
        .from(users)
        .innerJoin(profiles, eq(profiles.userId, users.id))
        .where(
          and(
            // 仅对明确的筛选值过滤；来自其他模块残留的未知状态值
            // （如 content 的 risk_medium）一律按“不过滤”处理，避免列表误显示为空。
            status === "restricted"
              ? hasActiveAction("user", users.id)
              : undefined,
            ["active", "pending_deletion", "deleted"].includes(accountState)
              ? eq(users.lifecycleStatus, accountState as "active" | "pending_deletion" | "deleted")
              : undefined,
            verification === "approved"
              ? eq(users.campusAccessStatus, "approved")
              : verification === "pending"
                ? inArray(users.campusAccessStatus, ["pending", "needs_changes"])
                : verification === "unverified"
                  ? inArray(users.campusAccessStatus, ["unverified", "rejected", "revoked"])
                  : undefined,
            query
              ? or(
                  ilike(users.handle, `%${query}%`),
                  ilike(users.email, `%${query}%`),
                  ilike(profiles.nickname, `%${query}%`),
                  queryUuid.success
                    ? eq(users.id, queryUuid.data)
                    : sql<boolean>`false`,
                )
              : undefined,
          ),
        )
        .orderBy(desc(users.updatedAt), desc(users.id))
        .limit(queryLimit);
      const items = await attachGovernance(
        rows.map(({ user, profile }) => ({
          id: user.id,
          targetType: "user" as const,
          title: profile.nickname,
          subtitle: `@${user.handle}`,
          status: user.campusAccessStatus,
          meta: `${user.emailVerified ? "邮箱已验证" : "邮箱未验证"} · 注册 ${user.createdAt.toLocaleDateString("zh-CN")}`,
          updatedAt: user.updatedAt.toISOString(),
          openCaseId: null,
          activeActionTypes: [],
        })),
      );
      const normalized = items.map((item) => ({
        ...item,
        status: item.activeActionTypes.length ? "restricted" : item.status,
      }));
      return { section, ...sortAndPage(normalized, offset, limit) };
    }

    if (section === "circles") {
      const rows = await db
        .select({
          circle: circles,
          owner: profiles,
          avatarUrl: mediaAssets.publicUrl,
        })
        .from(circles)
        .leftJoin(profiles, eq(profiles.userId, circles.ownerId))
        .leftJoin(
          mediaAssets,
          and(
            eq(mediaAssets.id, circles.avatarMediaId),
            eq(mediaAssets.status, "ready"),
            eq(mediaAssets.purpose, "circle-avatar"),
          ),
        )
        .where(
          and(
            status === "frozen"
              ? hasActiveAction("circle", circles.id, "circle_freeze")
              : status === "active"
                ? eq(circles.lifecycleStatus, "active")
                : status === "archived"
                  ? eq(circles.lifecycleStatus, "archived")
              : status === "all"
                ? undefined
                : sql<boolean>`false`,
            query
              ? or(
                  ilike(circles.name, `%${query}%`),
                  ilike(circles.description, `%${query}%`),
                  queryUuid.success
                    ? eq(circles.id, queryUuid.data)
                    : sql<boolean>`false`,
                )
              : undefined,
          ),
        )
        .orderBy(desc(circles.updatedAt), desc(circles.id))
        .limit(queryLimit);
      const items = await attachGovernance(
        rows.map(({ circle, owner, avatarUrl }) => ({
          id: circle.id,
          targetType: "circle" as const,
          title: circle.name,
          subtitle: owner ? `圈主 ${owner.nickname}` : "系统预置圈子",
          status:
            circle.lifecycleStatus === "archived"
              ? "archived"
              : circle.auditStatus,
          meta: `${adminCircleVisibilityLabel(circle.visibility)} · ${circle.lifecycleStatus === "archived" ? "已关闭" : "可正常使用"}`,
          updatedAt: circle.updatedAt.toISOString(),
          openCaseId: null,
          activeActionTypes: [],
          avatarUrl,
        })),
      );
      return { section, ...sortAndPage(items, offset, limit) };
    }

    const [userCount, postCount, circleCount] = await Promise.all([
      db.$count(users),
      db.$count(posts, isNull(posts.deletedAt)),
      db.$count(circles),
    ]);
    const item: AdminOperationItemViewModel = {
      id: "database",
      targetType: "system",
      title: "主数据库",
      subtitle: "数据库连接可用",
      status: "healthy",
      meta: `用户 ${userCount} · 内容 ${postCount} · 圈子 ${circleCount}`,
      updatedAt: null,
      openCaseId: null,
      activeActionTypes: [],
    };
    return {
      section,
      items: [item],
      nextCursor: null,
    };
  });
}
