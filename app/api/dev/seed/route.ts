import { timingSafeEqual } from "node:crypto";

import { and, eq } from "drizzle-orm";

import { ApiError, withApi } from "@/lib/server/api-response";
import { hashPassword } from "@/lib/server/auth/password";
import { getDatabase } from "@/lib/server/db/client";
import { ensureDirectConversation } from "@/lib/server/direct-conversation-service";
import {
  accountFollows,
  circleMembers,
  circles as circleTable,
  comments,
  communityAccounts,
  conversationAccountMembers,
  conversationMembers,
  conversations as conversationTable,
  follows,
  messages,
  notifications,
  postLikes,
  posts,
  profiles,
  savedPosts,
  staffAccounts,
  userPreferences,
  users,
} from "@/lib/server/db/schema";
import { syncBadgeDefinitions } from "@/lib/server/badge-engine";
import {
  circles as mockCircles,
  conversations as mockConversations,
  homeFeed,
  postDetails,
  profiles as mockProfiles,
} from "@/lib/mock-data";

function authorize(request: Request) {
  if (process.env.NODE_ENV === "production")
    throw new ApiError(404, "not_found", "接口不存在。");
  const expected = process.env.MIGRATION_SECRET ?? "";
  const actual = request.headers.get("x-migration-secret") ?? "";
  const a = Buffer.from(expected);
  const b = Buffer.from(actual);
  if (a.length < 32 || a.length !== b.length || !timingSafeEqual(a, b))
    throw new ApiError(403, "forbidden", "初始化密钥不正确。");
}

export async function POST(request: Request) {
  return withApi(async () => {
    authorize(request);
    const db = getDatabase();
    const seedPassword = process.env.DEV_SEED_PASSWORD ?? "";
    if (seedPassword.length < 8) {
      throw new ApiError(
        503,
        "seed_password_missing",
        "DEV_SEED_PASSWORD must contain at least 8 characters.",
      );
    }
    const passwordHash = await hashPassword(seedPassword);
    const userMap = new Map<string, string>();
    const accountByUserId = new Map<string, string>();
    for (const profile of mockProfiles.slice(0, 5)) {
      const handle = profile.handle.replace(/^@/, "");
      const email = `${handle}@campus.gdufs.mock`;
      let [user] = await db
        .select()
        .from(users)
        .where(eq(users.legacyId, profile.id))
        .limit(1);
      if (!user)
        [user] = await db
          .insert(users)
          .values({
            legacyId: profile.id,
            email,
            handle,
            passwordHash,
            emailVerified: true,
            campusEmailVerified: true,
            campusAccessStatus: "approved",
          })
          .returning();
      else
        [user] = await db
          .update(users)
          .set({
            passwordHash,
            emailVerified: true,
            campusEmailVerified: true,
            campusAccessStatus: "approved",
            updatedAt: new Date(),
          })
          .where(eq(users.id, user.id))
          .returning();
      userMap.set(profile.id, user.id);
      await db
        .insert(profiles)
        .values({
          userId: user.id,
          nickname: profile.nickname,
          initials: profile.initials,
          bio: profile.bio,
          college: profile.college,
          year: profile.year,
          major: profile.major,
          gender:
            profile.gender === "男"
              ? "male"
              : profile.gender === "女"
                ? "female"
                : "unspecified",
          hometown: profile.hometown,
          mbti: profile.mbti,
          interests: profile.campusInterests ?? profile.hobbies ?? [],
          canHelp: profile.canHelp ?? [],
          currentStatus: profile.currentStatus,
        })
        .onConflictDoNothing();
      await db
        .insert(userPreferences)
        .values({ userId: user.id })
        .onConflictDoNothing();
      await db
        .insert(communityAccounts)
        .values({ kind: "person", userId: user.id })
        .onConflictDoNothing();
      const [account] = await db
        .select({ id: communityAccounts.id })
        .from(communityAccounts)
        .where(eq(communityAccounts.userId, user.id))
        .limit(1);
      if (account) accountByUserId.set(user.id, account.id);
    }
    const circleMap = new Map<string, string>();
    for (const item of mockCircles) {
      let [circle] = await db
        .select()
        .from(circleTable)
        .where(eq(circleTable.legacyId, item.slug))
        .limit(1);
      if (!circle)
        [circle] = await db
          .insert(circleTable)
          .values({
            legacyId: item.slug,
            slug: item.slug,
            name: item.name,
            description: item.description,
            ownerId: item.ownerId ? (userMap.get(item.ownerId) ?? null) : null,
            category: item.category,
            official: item.isOfficial,
            visibility: item.visibility === "private" ? "private" : "public",
            auditStatus: item.auditStatus,
          })
          .returning();
      circleMap.set(item.slug, circle.id);
      for (const legacyUserId of item.memberIds ?? []) {
        const userId = userMap.get(legacyUserId);
        if (userId)
          await db
            .insert(circleMembers)
            .values({
              circleId: circle.id,
              userId,
              role:
                item.ownerId === legacyUserId
                  ? "owner"
                  : (item.adminIds ?? []).includes(legacyUserId)
                    ? "admin"
                    : "member",
            })
            .onConflictDoNothing();
      }
    }
    await syncBadgeDefinitions(db);
    await db
      .insert(staffAccounts)
      .values({
        email: "owner@campus.gdufs.mock",
        displayName: "平台创始人",
        passwordHash,
        role: "owner",
        status: "active",
        requiresPasswordReset: false,
      })
      .onConflictDoUpdate({
        target: staffAccounts.email,
        set: {
          passwordHash,
          role: "owner",
          status: "active",
          requiresPasswordReset: false,
          updatedAt: new Date(),
        },
      });
    const postMap = new Map<string, string>();
    const postAuthorMap = new Map<string, string>();
    let postCount = 0;
    for (const item of homeFeed) {
      const authorId = userMap.get(item.authorId);
      if (!authorId) continue;
      const publishedAt = item.createdAtIso
        ? new Date(item.createdAtIso)
        : new Date(Date.now() - postCount * 3_600_000);
      let [post] = await db
        .select()
        .from(posts)
        .where(eq(posts.legacyId, item.detailId))
        .limit(1);
      if (!post)
        [post] = await db
          .insert(posts)
          .values({
            legacyId: item.detailId,
            authorId,
            authorAccountId: accountByUserId.get(authorId) ?? null,
            circleId: item.sourceSlug
              ? (circleMap.get(item.sourceSlug) ?? null)
              : null,
            type:
              item.featureType ??
              (item.sourceType === "circle"
                ? "circle"
                : item.kind === "treehole"
                  ? "treehole"
                  : "daily"),
            title: item.title,
            summary: item.excerpt,
            body: item.excerpt,
            tags: item.tags,
            featureData: item.badgeActionKey
              ? { badgeActionKey: item.badgeActionKey }
              : {},
            status: item.status ?? "active",
            auditStatus: "approved",
            anonymous: Boolean(item.anonymous),
            publicationState: "published",
            publishedAt,
            createdAt: publishedAt,
          })
          .returning();
      if (!post) continue;
      [post] = await db
        .update(posts)
        .set({
          authorAccountId: accountByUserId.get(authorId) ?? null,
          publicationState: "published",
          publishedAt: post.publishedAt ?? post.createdAt,
        })
        .where(eq(posts.id, post.id))
        .returning();
      if (
        item.badgeActionKey &&
        post.featureData.badgeActionKey !== item.badgeActionKey
      )
        await db
          .update(posts)
          .set({
            featureData: {
              ...post.featureData,
              badgeActionKey: item.badgeActionKey,
            },
          })
          .where(eq(posts.id, post.id));
      postMap.set(item.detailId, post.id);
      postAuthorMap.set(post.id, authorId);
      postCount += 1;
    }

    let commentCount = 0;
    for (const detail of postDetails) {
      const postId = postMap.get(detail.id);
      if (!postId) continue;
      const commentMap = new Map<string, string>();
      for (const [index, item] of detail.comments.entries()) {
        const authorId = userMap.get(item.authorId);
        if (!authorId) continue;
        let [comment] = await db
          .select()
          .from(comments)
          .where(eq(comments.legacyId, item.id))
          .limit(1);
        if (!comment)
          [comment] = await db
            .insert(comments)
            .values({
              legacyId: item.id,
              postId,
              authorId,
              parentId: item.parentId
                ? (commentMap.get(item.parentId) ?? null)
                : null,
              replyToUserId: item.replyToUserId
                ? (userMap.get(item.replyToUserId) ?? null)
                : null,
              body: item.text,
              auditStatus: "approved",
              createdAt: new Date(
                Date.now() - (commentCount + index + 1) * 7 * 60_000,
              ),
            })
            .returning();
        if (!comment) continue;
        commentMap.set(item.id, comment.id);
        commentCount += 1;
      }
    }

    const userIds = [...userMap.values()];
    const postIds = [...new Set(postMap.values())];
    let likeCount = 0;
    let saveCount = 0;
    for (const [postIndex, postId] of postIds.entries()) {
      const authorId = postAuthorMap.get(postId);
      const eligibleUsers = userIds.filter((userId) => userId !== authorId);
      for (const userId of eligibleUsers.slice(0, 1 + (postIndex % 3))) {
        await db
          .insert(postLikes)
          .values({ postId, userId })
          .onConflictDoNothing();
        likeCount += 1;
      }
      const saverId = eligibleUsers.at((postIndex + 1) % eligibleUsers.length);
      if (saverId && postIndex % 2 === 0) {
        await db
          .insert(savedPosts)
          .values({ postId, userId: saverId })
          .onConflictDoNothing();
        saveCount += 1;
      }
    }

    let followCount = 0;
    for (const [index, followerId] of userIds.entries()) {
      const followedId = userIds[(index + 1) % userIds.length];
      if (!followedId || followedId === followerId) continue;
      await db
        .insert(follows)
        .values({ followerId, followedId })
        .onConflictDoNothing();
      const followerAccountId = accountByUserId.get(followerId);
      const followedAccountId = accountByUserId.get(followedId);
      if (followerAccountId && followedAccountId)
        await db
          .insert(accountFollows)
          .values({
            followerAccountId,
            followedAccountId,
            operatedByUserId: followerId,
          })
          .onConflictDoNothing();
      followCount += 1;
    }

    const primaryUserId = userMap.get("u-lin") ?? userIds[0];
    let conversationCount = 0;
    let messageCount = 0;
    if (primaryUserId) {
      for (const [conversationIndex, item] of mockConversations.entries()) {
        const otherUserId = userMap.get(item.personId);
        if (!otherUserId) continue;
        const conversation = await ensureDirectConversation({
          userA: primaryUserId,
          userB: otherUserId,
          requestStatus: "accepted",
          reopenForUserIds: [primaryUserId, otherUserId],
        });
        conversationCount += 1;
        await db
          .insert(conversationMembers)
          .values([
            { conversationId: conversation.id, userId: primaryUserId },
            { conversationId: conversation.id, userId: otherUserId },
          ])
          .onConflictDoNothing();
        const primaryAccountId = accountByUserId.get(primaryUserId);
        const otherAccountId = accountByUserId.get(otherUserId);
        if (primaryAccountId && otherAccountId)
          await db
            .insert(conversationAccountMembers)
            .values([
              {
                conversationId: conversation.id,
                accountId: primaryAccountId,
                addedByUserId: primaryUserId,
              },
              {
                conversationId: conversation.id,
                accountId: otherAccountId,
                addedByUserId: primaryUserId,
              },
            ])
            .onConflictDoNothing();

        const seededMessages: Array<{ id: string; createdAt: Date }> = [];
        for (const [messageIndex, itemMessage] of item.messages.entries()) {
          let [message] = await db
            .select()
            .from(messages)
            .where(eq(messages.legacyId, itemMessage.id))
            .limit(1);
          if (!message)
            [message] = await db
              .insert(messages)
              .values({
                legacyId: itemMessage.id,
                conversationId: conversation.id,
                senderId:
                  itemMessage.from === "me" ? primaryUserId : otherUserId,
                senderAccountId: accountByUserId.get(
                  itemMessage.from === "me" ? primaryUserId : otherUserId,
                ) ?? null,
                body: itemMessage.text,
                auditStatus: itemMessage.auditStatus,
                createdAt: new Date(
                  Date.now() -
                    conversationIndex * 86_400_000 -
                    (item.messages.length - messageIndex) * 5 * 60_000,
                ),
              })
              .returning();
          if (!message) continue;
          [message] = await db
            .update(messages)
            .set({
              senderAccountId:
                accountByUserId.get(message.senderId) ?? message.senderAccountId,
            })
            .where(eq(messages.id, message.id))
            .returning();
          seededMessages.push({ id: message.id, createdAt: message.createdAt });
          messageCount += 1;
        }
        const latest = seededMessages.at(-1);
        if (latest) {
          await db
            .update(conversationMembers)
            .set({ lastReadMessageId: latest.id })
            .where(
              and(
                eq(conversationMembers.conversationId, conversation.id),
                eq(conversationMembers.userId, otherUserId),
              ),
            );
          const primaryReadIndex = Math.max(
            0,
            seededMessages.length - Math.max(0, item.unread) - 1,
          );
          const primaryRead =
            item.unread > 0
              ? seededMessages[primaryReadIndex]
              : seededMessages.at(-1);
          if (primaryRead)
            await db
              .update(conversationMembers)
              .set({ lastReadMessageId: primaryRead.id })
              .where(
                and(
                  eq(conversationMembers.conversationId, conversation.id),
                  eq(conversationMembers.userId, primaryUserId),
                ),
              );
        }
      }

      const groupCircle = mockCircles.find((item) => !item.isOfficial);
      const groupCircleId = groupCircle
        ? circleMap.get(groupCircle.slug)
        : undefined;
      if (groupCircle && groupCircleId) {
        let [groupConversation] = await db
          .select()
          .from(conversationTable)
          .where(eq(conversationTable.legacyId, "seed-circle-group"))
          .limit(1);
        if (!groupConversation)
          [groupConversation] = await db
            .insert(conversationTable)
            .values({
              legacyId: "seed-circle-group",
              type: "group",
              circleId: groupCircleId,
              title: `${groupCircle.name}讨论群`,
            })
            .returning();
        if (groupConversation) {
          conversationCount += 1;
          await db
            .insert(conversationMembers)
            .values(
              userIds.slice(0, 3).map((userId) => ({
                conversationId: groupConversation.id,
                userId,
              })),
            )
            .onConflictDoNothing();
          const groupAccountMembers = userIds
            .slice(0, 3)
            .flatMap((userId) => {
              const accountId = accountByUserId.get(userId);
              return accountId
                ? [{
                    conversationId: groupConversation.id,
                    accountId,
                    addedByUserId: primaryUserId,
                  }]
                : [];
            });
          if (groupAccountMembers.length)
            await db
              .insert(conversationAccountMembers)
              .values(groupAccountMembers)
              .onConflictDoNothing();
          const groupSenderId = userIds[1] ?? primaryUserId;
          const [groupMessage] = await db
            .insert(messages)
            .values({
              legacyId: "seed-circle-group-message",
              conversationId: groupConversation.id,
              senderId: groupSenderId,
              senderAccountId: accountByUserId.get(groupSenderId) ?? null,
              body: "欢迎加入圈子讨论群，最近的活动和资料可以在这里交流。",
              auditStatus: "approved",
              createdAt: new Date(Date.now() - 18 * 60_000),
            })
            .onConflictDoNothing()
            .returning();
          if (groupMessage) messageCount += 1;
          else
            await db
              .update(messages)
              .set({ senderAccountId: accountByUserId.get(groupSenderId) ?? null })
              .where(eq(messages.legacyId, "seed-circle-group-message"));
        }
      }

      const firstPostId = postIds[0];
      const notificationSeeds = [
        {
          category: "likes",
          eventKey: "seed:post-liked",
          actorId: userIds[1] ?? null,
          entityType: "post",
          entityId: firstPostId ?? null,
          title: "有同学赞了你的动态",
          body: "你发布的校园动态收到了新的点赞。",
        },
        {
          category: "comments",
          eventKey: "seed:post-commented",
          actorId: userIds[2] ?? null,
          entityType: "post",
          entityId: firstPostId ?? null,
          title: "有同学评论了你的动态",
          body: "这个角度很有共鸣，我也遇到过类似的情况。",
        },
        {
          category: "follows",
          eventKey: "seed:user-followed",
          actorId: userIds[3] ?? null,
          entityType: "profile",
          entityId: userIds[3] ?? null,
          title: "有同学关注了你",
          body: "去看看对方最近分享的校园日常。",
        },
        {
          category: "system",
          eventKey: "seed:welcome",
          actorId: null,
          entityType: null,
          entityId: null,
          title: "欢迎来到校园同学圈",
          body: "完善资料后，就可以开始发布、评论和加入圈子。",
        },
      ];
      for (const item of notificationSeeds)
        await db
          .insert(notifications)
          .values({ recipientId: primaryUserId, ...item })
          .onConflictDoNothing();
    }

    return {
      users: userMap.size,
      circles: circleMap.size,
      posts: postMap.size,
      comments: commentCount,
      likes: likeCount,
      saves: saveCount,
      follows: followCount,
      conversations: conversationCount,
      messages: messageCount,
      notifications: primaryUserId ? 4 : 0,
    };
  });
}
