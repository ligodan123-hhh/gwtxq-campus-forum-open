import { and, count, desc, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import { requireCampusMember } from "@/lib/server/auth/session";
import { decodeTimestampCursor, encodeTimestampCursor } from "@/lib/server/data/timestamp-cursor";
import { getDatabase } from "@/lib/server/db/client";
import {
  comments,
  notifications,
  follows,
  mediaAssets,
  postCoauthors,
  posts,
  profiles,
} from "@/lib/server/db/schema";
import { visibleNotificationCondition } from "@/lib/server/data/notification-visibility";
import { resolveNotificationTarget } from "@/lib/notification-target";
import {
  listAnnouncementArchive,
  recordAnnouncementReceipt,
} from "@/lib/server/announcements";
import { getPublicIdentitySummary } from "@/lib/server/identity";
import { publicIdentityAccessStatus } from "@/lib/identity-recognition";
import { inferSocialNotificationEvent } from "@/lib/notification-presentation";

function commentNotificationTargetId(notification: typeof notifications.$inferSelect) {
  const [kind, id, ...rest] = notification.eventKey.split(":");
  return notification.entityType === "post" && notification.category === "comments" &&
    (kind === "comment" || kind === "reply") && id && rest.length === 0 ? id : null;
}

export async function GET(request: Request) {
  return withApi(async () => {
    const viewer = await requireCampusMember();
    const url = new URL(request.url);
    const cursor = decodeTimestampCursor(url.searchParams.get("cursor"), `notifications:${viewer.user.id}`);
    const limit = Math.min(z.coerce.number().int().positive().parse(url.searchParams.get("limit") ?? 30), 50);
    const [rows, [unread], announcementItems] = await Promise.all([
      getDatabase()
        .select({
          notification: notifications,
          actor: profiles,
          avatarUrl: mediaAssets.publicUrl,
          cursorTimestamp: sql<string>`to_char(${notifications.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
        })
        .from(notifications)
        .leftJoin(profiles, eq(profiles.userId, notifications.actorId))
        .leftJoin(mediaAssets, eq(mediaAssets.id, profiles.avatarMediaId))
        .where(
          and(
            eq(notifications.recipientId, viewer.user.id),
            visibleNotificationCondition,
            cursor
              ? or(
                  sql`${notifications.createdAt} < ${cursor.createdAt}::timestamptz`,
                  and(
                    sql`${notifications.createdAt} = ${cursor.createdAt}::timestamptz`,
                    lt(notifications.id, cursor.id),
                  ),
                )
              : undefined,
          ),
        )
        .orderBy(desc(notifications.createdAt), desc(notifications.id))
        .limit(limit + 1),
      getDatabase()
        .select({ value: count() })
        .from(notifications)
        .where(
          and(
            eq(notifications.recipientId, viewer.user.id),
            isNull(notifications.readAt),
            visibleNotificationCondition,
          ),
        ),
      listAnnouncementArchive({
            userId: viewer.user.id,
            verified: viewer.user.campusAccessStatus === "approved",
            limit: 100,
          }),
    ]);
    const page = rows.slice(0, limit);
    const commentPostIds = [...new Set(page
      .filter(({ notification }) => notification.entityType === "post" &&
        notification.category === "comments")
      .map(({ notification }) => notification.entityId)
      .filter((id): id is string => Boolean(id)))];
    const anonymousCommentPosts = commentPostIds.length
      ? await getDatabase().select({ id: posts.id }).from(posts).where(and(
          inArray(sql`${posts.id}::text`, commentPostIds),
          eq(posts.type, "treehole"),
        ))
      : [];
    const anonymousCommentPostIds = new Set(anonymousCommentPosts.map(post => post.id));
    function isAnonymousComment(notification: typeof notifications.$inferSelect) {
      return notification.entityType === "post" && notification.category === "comments" &&
        anonymousCommentPostIds.has(notification.entityId ?? "");
    }
    const commentTargetIds = [...new Set(page.map(({ notification }) => commentNotificationTargetId(notification)).filter((id): id is string => Boolean(id)))];
    const commentTargets = commentTargetIds.length
      ? await getDatabase().select({ id: comments.id, parentId: comments.parentId, deletedAt: comments.deletedAt }).from(comments).where(inArray(comments.id, commentTargetIds))
      : [];
    const commentTargetById = new Map(commentTargets.map((item) => [item.id, item]));
    const parentIds = [...new Set(commentTargets.map((item) => item.parentId).filter((id): id is string => Boolean(id) && !commentTargetById.has(id!)))];
    const parentTargets = parentIds.length
      ? await getDatabase().select({ id: comments.id, deletedAt: comments.deletedAt }).from(comments).where(inArray(comments.id, parentIds))
      : [];
    const parentTargetById = new Map(parentTargets.map((item) => [item.id, item]));
    const deletedCommentIds = new Set(commentTargetIds.filter((id) => {
      const target = commentTargetById.get(id);
      if (!target || target.deletedAt) return true;
      if (!target.parentId) return false;
      const parent = commentTargetById.get(target.parentId) ?? parentTargetById.get(target.parentId);
      return !parent || Boolean(parent.deletedAt);
    }));
    const actorIds = [
      ...new Set(
        page
          .map(({ notification }) => isAnonymousComment(notification) ? null : notification.actorId)
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    const [actorIdentityMap, actorRelationshipRows] = await Promise.all([
      getPublicIdentitySummary(actorIds),
      actorIds.length
        ? getDatabase()
            .select({
              followerId: follows.followerId,
              followedId: follows.followedId,
            })
            .from(follows)
            .where(
              or(
                and(
                  eq(follows.followerId, viewer.user.id),
                  inArray(follows.followedId, actorIds),
                ),
                and(
                  inArray(follows.followerId, actorIds),
                  eq(follows.followedId, viewer.user.id),
                ),
              ),
            )
        : Promise.resolve([]),
    ]);
    const followingActorIds = new Set(
      actorRelationshipRows
        .filter((row) => row.followerId === viewer.user.id)
        .map((row) => row.followedId),
    );
    const actorIdsFollowingViewer = new Set(
      actorRelationshipRows
        .filter((row) => row.followedId === viewer.user.id)
        .map((row) => row.followerId),
    );
    const last = page.at(-1);
    const invitationRefs = page.flatMap(({ notification }) => {
      const parts = notification.eventKey.split(":");
      return parts.length === 3 && parts[0] === "coauthor-invitation"
        ? [{ postId: parts[1], accountId: parts[2] }]
        : [];
    });
    const invitationRows = invitationRefs.length
      ? await getDatabase()
          .select({
            postId: postCoauthors.postId,
            accountId: postCoauthors.accountId,
            status: postCoauthors.status,
          })
          .from(postCoauthors)
          .where(
            and(
              inArray(
                postCoauthors.postId,
                [...new Set(invitationRefs.map((item) => item.postId))],
              ),
              inArray(
                postCoauthors.accountId,
                [...new Set(invitationRefs.map((item) => item.accountId))],
              ),
            ),
          )
      : [];
    const invitationByKey = new Map(
      invitationRows.map((item) => [
        `${item.postId}:${item.accountId}`,
        item,
      ]),
    );
    const regularItems = page.map(({ notification, actor, avatarUrl }) => {
        const targetId = commentNotificationTargetId(notification);
        const targetDeleted = targetId ? deletedCommentIds.has(targetId) : false;
        const body = targetDeleted ? "该评论已删除" : isAnonymousComment(notification) ? "点击查看匿名回应。" : notification.body;
        return {
        ...notification,
        body,
        ...(isAnonymousComment(notification) ? {
          actorId: null,
          title: notification.eventKey.startsWith("reply:") ? "匿名同学回复了你的评论" : "匿名同学评论了你的帖子",
        } : {}),
        interaction: inferSocialNotificationEvent({
          eventKey: notification.eventKey,
          category: notification.category,
          title: notification.title,
          body,
        }),
        target: targetDeleted ? null : resolveNotificationTarget(
          notification.entityType,
          notification.entityId,
          notification.category,
        ),
        actor: actor && !isAnonymousComment(notification)
          ? {
              id: actor.userId,
              nickname: actor.nickname,
              initials: actor.initials,
              avatarMediaId: actor.avatarMediaId,
              avatarUrl,
              following: followingActorIds.has(actor.userId),
              followsYou: actorIdsFollowingViewer.has(actor.userId),
              campusAccessStatus: publicIdentityAccessStatus(
                actorIdentityMap.get(actor.userId),
              ),
              identityMark: actorIdentityMap.get(actor.userId) ?? null,
            }
          : null,
        coauthorInvitation: (() => {
          const parts = notification.eventKey.split(":");
          if (parts.length !== 3 || parts[0] !== "coauthor-invitation")
            return null;
          const invitation = invitationByKey.get(`${parts[1]}:${parts[2]}`);
          return invitation
            ? {
                postId: invitation.postId,
                accountId: invitation.accountId,
                status: invitation.status,
              }
            : null;
        })(),
        };
      });
    const platformItems = (cursor ? [] : announcementItems).map((item) => ({
      id: item.id,
      category: "announcements",
      eventKey: `announcement:${item.id}:${item.version}`,
      entityType: "announcement",
      entityId: item.id,
      title: item.title,
      body: item.body,
      readAt:
        item.receipt?.version === item.version ? item.receipt.readAt : null,
      createdAt: item.publishedAt ?? item.updatedAt,
      target: {
        href: `/announcements/${item.id}`,
        label: "查看公告详情",
      },
      announcementStatus: item.status,
      actor: null,
      interaction: null,
      coauthorInvitation: null,
    }));
    return {
      items: [...platformItems, ...regularItems].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      ),
      nextCursor:
        rows.length > limit && last
          ? encodeTimestampCursor({
              createdAt: last.cursorTimestamp,
              id: last.notification.id,
            }, `notifications:${viewer.user.id}`)
          : null,
      unreadTotal:
        Number(unread?.value ?? 0) +
        announcementItems.filter(
          (item) =>
            item.receipt?.version !== item.version || !item.receipt?.readAt,
        ).length,
    };
  });
}

const readSchema = z
  .object({ id: z.string().uuid().optional(), all: z.boolean().optional() })
  .refine(
    (value) => Boolean(value.id) !== Boolean(value.all),
    "请选择一条通知或全部通知。",
  );

export async function POST(request: Request) {
  return withApi(async () => {
    const viewer = await requireCampusMember();
    const input = readSchema.parse(await request.json());
    const now = new Date();
    if (input.all) {
      await getDatabase()
        .update(notifications)
        .set({ readAt: now })
        .where(
          and(
            eq(notifications.recipientId, viewer.user.id),
            isNull(notifications.readAt),
            visibleNotificationCondition,
          ),
        );
      const announcementItems = await listAnnouncementArchive({
        userId: viewer.user.id,
        verified: viewer.user.campusAccessStatus === "approved",
        limit: 100,
      });
      await Promise.all(
        announcementItems
          .filter(
            (item) =>
              item.receipt?.version !== item.version || !item.receipt?.readAt,
          )
          .map((item) =>
            recordAnnouncementReceipt({
              announcementId: item.id,
              userId: viewer.user.id,
              action: "read",
            }),
          ),
      );
      return { all: true, readAt: now };
    }
    const [updated] = await getDatabase()
      .update(notifications)
      .set({ readAt: now })
      .where(
        and(
          eq(notifications.id, input.id!),
          eq(notifications.recipientId, viewer.user.id),
        ),
      )
      .returning({ id: notifications.id });
    if (!updated) {
      await recordAnnouncementReceipt({
        announcementId: input.id!,
        userId: viewer.user.id,
        action: "read",
      });
      return { id: input.id, readAt: now };
    }
    return { id: updated.id, readAt: now };
  });
}
