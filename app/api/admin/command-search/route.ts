import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { z } from "zod";

import { findAdminCommandActions } from "@/lib/admin-command-actions";
import type { ManagementCapability } from "@/lib/management";
import { rankSearchCandidate } from "@/lib/search-ranking";
import { withApi } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import {
  campusPlaces,
  circles,
  comments,
  moderationAppeals,
  moderationCases,
  mediaAssets,
  platformFeatureFlags,
  posts,
  profiles,
  userFeedback,
  users,
  verificationRequests,
} from "@/lib/server/db/schema";
import {
  requirePlatformCapability,
  staffCapabilities,
} from "@/lib/server/management-authorization";

type AdminCommandResult = {
  key: string;
  kind:
    | "action"
    | "user"
    | "post"
    | "circle"
    | "case"
    | "appeal"
    | "verification"
    | "comment"
    | "feedback"
    | "place"
    | "setting";
  title: string;
  subtitle: string;
  route: string;
  score: number;
  avatarUrl?: string | null;
};

function resultScore(query: string, title: string, structured: string[]) {
  return (
    rankSearchCandidate({ query, canonical: [title], structured })?.score ?? 0
  );
}

export async function GET(request: Request) {
  return withApi(async () => {
    const actor = await requirePlatformCapability("platform.analytics.read");
    const capabilities = staffCapabilities(
      actor.staffAccount.role,
    ) as ManagementCapability[];
    const query = z
      .string()
      .trim()
      .max(80)
      .parse(new URL(request.url).searchParams.get("q") ?? "");
    const actions: AdminCommandResult[] = findAdminCommandActions(
      query,
      capabilities,
    )
      .slice(0, query ? 8 : 6)
      .map(({ action, score }) => ({
        key: `action:${action.key}`,
        kind: "action",
        title: action.title,
        subtitle: action.description,
        route: action.route,
        score: query ? score : 100,
      }));
    if (!query) return { items: actions };

    const db = getDatabase();
    const pattern = `%${query}%`;
    const exactUuid = z.string().uuid().safeParse(query).success
      ? query
      : "00000000-0000-0000-0000-000000000000";
    const tasks: Array<Promise<AdminCommandResult[]>> = [];
    if (capabilities.includes("user.read")) {
      tasks.push(
        db
          .select({ user: users, profile: profiles })
          .from(users)
          .innerJoin(profiles, eq(profiles.userId, users.id))
          .where(
            or(
              ilike(users.handle, pattern),
              ilike(users.email, pattern),
              ilike(profiles.nickname, pattern),
              eq(users.id, exactUuid),
            ),
          )
          .orderBy(desc(users.updatedAt))
          .limit(6)
          .then((rows) =>
            rows.map(({ user, profile }) => ({
              key: `user:${user.id}`,
              kind: "user" as const,
              title: profile.nickname,
              subtitle: `@${user.handle} · ${user.lifecycleStatus}`,
              route: `/admin?section=users&q=${encodeURIComponent(user.handle)}&target=user:${user.id}`,
              score: resultScore(query, profile.nickname, [user.handle, user.email, user.id]),
            })),
          ),
      );
    }
    if (capabilities.includes("content.review")) {
      tasks.push(
        db
          .select({
            id: posts.id,
            title: posts.title,
            body: posts.body,
            risk: posts.moderationRiskLevel,
            auditStatus: posts.auditStatus,
          })
          .from(posts)
          .where(
            or(
              ilike(posts.title, pattern),
              ilike(posts.body, pattern),
              eq(posts.id, z.string().uuid().safeParse(query).success ? query : "00000000-0000-0000-0000-000000000000"),
            ),
          )
          .orderBy(desc(posts.updatedAt))
          .limit(8)
          .then((rows) =>
            rows.map((post) => ({
              key: `post:${post.id}`,
              kind: "post" as const,
              title: post.title || post.body.slice(0, 50) || "帖子内容",
              subtitle: `${post.auditStatus} · 风险 ${post.risk}`,
              route: `/admin?section=content&q=${post.id}&target=post:${post.id}`,
              score: resultScore(query, post.title, [post.body, post.id]),
            })),
          ),
      );
    }
    if (
      capabilities.includes("circle.archive") ||
      capabilities.includes("circle.restore")
    ) {
      tasks.push(
        db
          .select({ circle: circles, avatarUrl: mediaAssets.publicUrl })
          .from(circles)
          .leftJoin(
            mediaAssets,
            and(
              eq(mediaAssets.id, circles.avatarMediaId),
              eq(mediaAssets.status, "ready"),
              eq(mediaAssets.purpose, "circle-avatar"),
            ),
          )
          .where(
            or(
              ilike(circles.name, pattern),
              ilike(circles.description, pattern),
              ilike(circles.slug, pattern),
            ),
          )
          .orderBy(desc(circles.updatedAt))
          .limit(6)
          .then((rows) =>
            rows.map(({ circle, avatarUrl }) => ({
              key: `circle:${circle.id}`,
              kind: "circle" as const,
              title: circle.name,
              subtitle: `${circle.category} · ${
                circle.lifecycleStatus === "archived" ? "已关闭" : circle.auditStatus
              }`,
              route: `/admin?section=circles&q=${encodeURIComponent(circle.name)}&target=circle:${circle.id}`,
              score: resultScore(query, circle.name, [circle.slug, circle.description]),
              avatarUrl,
            })),
          ),
      );
    }
    if (capabilities.includes("report.read")) {
      tasks.push(
        db
          .select()
          .from(moderationCases)
          .where(
            or(
              ilike(moderationCases.targetTitle, pattern),
              ilike(moderationCases.targetId, pattern),
              eq(
                moderationCases.id,
                z.string().uuid().safeParse(query).success
                  ? query
                  : "00000000-0000-0000-0000-000000000000",
              ),
            ),
          )
          .orderBy(desc(moderationCases.updatedAt))
          .limit(6)
          .then((rows) =>
            rows.map((item) => ({
              key: `case:${item.id}`,
              kind: "case" as const,
              title: item.targetTitle,
              subtitle: `${item.targetType} · ${item.status}`,
              route: `/admin?section=cases&case=${item.id}&status=all`,
              score: resultScore(query, item.targetTitle, [item.targetId, item.id]),
            })),
          ),
      );
    }
    if (capabilities.includes("appeal.review")) {
      tasks.push(
        db
          .select({ appeal: moderationAppeals, profile: profiles })
          .from(moderationAppeals)
          .innerJoin(profiles, eq(profiles.userId, moderationAppeals.appellantId))
          .where(
            or(
              ilike(moderationAppeals.statement, pattern),
              ilike(profiles.nickname, pattern),
              eq(
                moderationAppeals.id,
                z.string().uuid().safeParse(query).success
                  ? query
                  : "00000000-0000-0000-0000-000000000000",
              ),
            ),
          )
          .orderBy(desc(moderationAppeals.submittedAt))
          .limit(6)
          .then((rows) =>
            rows.map(({ appeal, profile }) => ({
              key: `appeal:${appeal.id}`,
              kind: "appeal" as const,
              title: `${profile.nickname}的申诉`,
              subtitle: appeal.status,
              route: `/admin?section=appeals&appeal=${appeal.id}&deepLink=1`,
              score: resultScore(query, profile.nickname, [appeal.statement, appeal.id]),
            })),
          ),
      );
    }
    if (capabilities.includes("verification.review")) {
      tasks.push(
        db
          .select({ request: verificationRequests, profile: profiles })
          .from(verificationRequests)
          .innerJoin(profiles, eq(profiles.userId, verificationRequests.userId))
          .where(
            and(
              or(
                ilike(profiles.nickname, pattern),
                ilike(verificationRequests.college, pattern),
                eq(
                  verificationRequests.id,
                  z.string().uuid().safeParse(query).success
                    ? query
                    : "00000000-0000-0000-0000-000000000000",
                ),
              ),
            ),
          )
          .orderBy(desc(verificationRequests.updatedAt))
          .limit(6)
          .then((rows) =>
            rows.map(({ request, profile }) => ({
              key: `verification:${request.id}`,
              kind: "verification" as const,
              title: `${profile.nickname} · ${request.type}`,
              subtitle: `${request.method} · ${request.status}`,
              route: `/admin?section=verifications&verification=${request.id}`,
              score: resultScore(query, profile.nickname, [request.college, request.id]),
            })),
          ),
      );
    }
    if (capabilities.includes("content.review")) {
      tasks.push(
        db
          .select({ comment: comments, nickname: profiles.nickname })
          .from(comments)
          .leftJoin(profiles, eq(profiles.userId, comments.authorId))
          .where(
            or(
              ilike(comments.body, pattern),
              eq(
                comments.id,
                z.string().uuid().safeParse(query).success
                  ? query
                  : "00000000-0000-0000-0000-000000000000",
              ),
            ),
          )
          .orderBy(desc(comments.createdAt))
          .limit(6)
          .then((rows) =>
            rows.map(({ comment, nickname }) => ({
              key: `comment:${comment.id}`,
              kind: "comment" as const,
              title: comment.body.slice(0, 60) || "评论内容",
              subtitle: `${nickname ?? "用户"} · 评论 · ${comment.auditStatus}`,
              route: `/admin?section=content&q=${comment.postId}&target=comment:${comment.id}`,
              score: resultScore(query, comment.body, [comment.id]),
            })),
          ),
      );
    }
    if (capabilities.includes("feedback.read")) {
      tasks.push(
        db
          .select({ feedback: userFeedback, nickname: profiles.nickname })
          .from(userFeedback)
          .leftJoin(profiles, eq(profiles.userId, userFeedback.userId))
          .where(
            or(
              ilike(userFeedback.body, pattern),
              ilike(userFeedback.path, pattern),
              eq(
                userFeedback.id,
                z.string().uuid().safeParse(query).success
                  ? query
                  : "00000000-0000-0000-0000-000000000000",
              ),
            ),
          )
          .orderBy(desc(userFeedback.createdAt))
          .limit(6)
          .then((rows) =>
            rows.map(({ feedback, nickname }) => ({
              key: `feedback:${feedback.id}`,
              kind: "feedback" as const,
              title: feedback.body.slice(0, 60) || "用户反馈",
              subtitle: `${nickname ?? "用户"} · 反馈 · ${feedback.category} · ${feedback.status}`,
              route: `/admin?section=feedback&feedback=${feedback.id}`,
              score: resultScore(query, feedback.body, [feedback.path ?? "", feedback.id]),
            })),
          ),
      );
    }
    if (capabilities.includes("feature.configure")) {
      tasks.push(
        Promise.all([
          db
            .select()
            .from(campusPlaces)
            .where(
              or(
                ilike(campusPlaces.canonicalName, pattern),
                ilike(campusPlaces.key, pattern),
                sql<boolean>`${campusPlaces.aliases}::text ilike ${pattern}`,
              ),
            )
            .orderBy(campusPlaces.sortOrder)
            .limit(6),
          db
            .select()
            .from(platformFeatureFlags)
            .where(
              or(
                ilike(platformFeatureFlags.key, pattern),
                ilike(platformFeatureFlags.description, pattern),
              ),
            )
            .limit(6),
        ]).then(([places, flags]) => [
          ...places.map((place) => ({
            key: `place:${place.id}`,
            kind: "place" as const,
            title: place.canonicalName,
            subtitle: `${place.campus} · ${place.enabled ? "启用" : "停用"}`,
            route: `/admin?section=flags&panel=places&q=${encodeURIComponent(place.canonicalName)}`,
            score: resultScore(query, place.canonicalName, [place.key, ...place.aliases]),
          })),
          ...flags.map((flag) => ({
            key: `setting:${flag.key}`,
            kind: "setting" as const,
            title: flag.key,
            subtitle: `${flag.rolloutStatus === "PUBLIC" ? "公开" : flag.rolloutStatus === "BETA" ? "测试中" : "已关闭"} · ${flag.description}`,
            route: `/admin?section=flags&panel=features&q=${encodeURIComponent(flag.key)}`,
            score: resultScore(query, flag.key, [flag.description]),
          })),
        ]),
      );
    }
    const objects = (await Promise.all(tasks)).flat();
    return {
      items: [...actions, ...objects]
        .filter((item) => item.score > 0)
        .sort(
          (left, right) =>
            right.score - left.score || left.title.localeCompare(right.title),
        )
        .slice(0, 30),
    };
  });
}
