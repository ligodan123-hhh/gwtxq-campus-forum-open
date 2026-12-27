import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lt,
  or,
  sql,
} from "drizzle-orm";

import { ApiError } from "@/lib/server/api-response";
import {
  getDatabase,
  withDatabaseReadRetry,
} from "@/lib/server/db/client";
import { queryRows } from "@/lib/server/db/query-result";
import {
  communityAccounts,
  circles,
  conversationAccountMembers,
  conversationMembers,
  conversations,
  mediaAssets,
  messageMedia,
  messageMentions,
  messageReactions,
  messages,
  organizationMembers,
  organizations,
  profiles,
  users,
  workflowRecords,
} from "@/lib/server/db/schema";
import { directConversationPairKey } from "@/lib/server/direct-conversation-service";
import { getPublicIdentitySummary } from "@/lib/server/identity";
import { peerTyping } from "@/lib/server/typing-presence";
import { publicIdentityAccessStatus } from "@/lib/identity-recognition";
import { decodeTimestampCursor, encodeTimestampCursor, type TimestampCursor } from "@/lib/server/data/timestamp-cursor";

export type MessageCursor = TimestampCursor;

export function encodeMessageCursor(cursor: MessageCursor, scope?: string) {
  return encodeTimestampCursor(cursor, scope);
}

export function decodeMessageCursor(value: string | null, scope?: string) {
  return decodeTimestampCursor(value, scope);
}

export async function requireConversationMember(
  conversationId: string,
  userId: string,
) {
  const [row] = await getDatabase()
    .select({ conversation: conversations, member: conversationMembers })
    .from(conversationMembers)
    .innerJoin(
      conversations,
      eq(conversations.id, conversationMembers.conversationId),
    )
    .where(
      and(
        eq(conversationMembers.conversationId, conversationId),
        eq(conversationMembers.userId, userId),
      ),
    )
    .limit(1);
  if (!row) throw new ApiError(403, "forbidden", "你不是该会话成员。");
  return row;
}

export async function listMessages(
  conversationId: string,
  input: {
    before?: MessageCursor | null;
    after?: MessageCursor | null;
    limit?: number;
    viewerId?: string;
  } = {},
) {
  const db = getDatabase();
  const limit = Math.min(Math.max(input.limit ?? 40, 1), 100);
  const cursorCondition = input.after
    ? or(
        sql`${messages.createdAt} > ${input.after.createdAt}::timestamptz`,
        and(
          sql`${messages.createdAt} = ${input.after.createdAt}::timestamptz`,
          gt(messages.id, input.after.id),
        ),
      )
    : input.before
      ? or(
          sql`${messages.createdAt} < ${input.before.createdAt}::timestamptz`,
          and(
            sql`${messages.createdAt} = ${input.before.createdAt}::timestamptz`,
            lt(messages.id, input.before.id),
          ),
        )
      : undefined;
  const rows = await withDatabaseReadRetry(() =>
    db
      .select({ message: messages, sender: profiles, senderUser: users,
        cursorTimestamp: sql<string>`to_char(${messages.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
      })
      .from(messages)
      .innerJoin(profiles, eq(profiles.userId, messages.senderId))
      .innerJoin(users, eq(users.id, messages.senderId))
      .where(
        and(
          eq(messages.conversationId, conversationId),
          isNull(messages.deletedAt),
          cursorCondition,
        ),
      )
      .orderBy(
        input.after ? asc(messages.createdAt) : desc(messages.createdAt),
        input.after ? asc(messages.id) : desc(messages.id),
      )
      .limit(limit + 1),
  );
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  if (!input.after) page.reverse();
  const ids = page.map((row) => row.message.id);
  const senderAccountIds = Array.from(
    new Set(
      page
        .map((row) => row.message.senderAccountId)
        .filter((id): id is string => Boolean(id)),
    ),
  );
  const senderAvatarIds = Array.from(
    new Set(
      page
        .map((row) => row.sender.avatarMediaId)
        .filter((id): id is string => Boolean(id)),
    ),
  );
  const [mediaRows, mentionRows, reactionRows, avatarRows, accountSenderRows] = ids.length
    ? await withDatabaseReadRetry(() => Promise.all([
        db
          .select({
            messageId: messageMedia.messageId,
            position: messageMedia.position,
            media: mediaAssets,
          })
          .from(messageMedia)
          .innerJoin(mediaAssets, eq(mediaAssets.id, messageMedia.mediaId))
          .where(inArray(messageMedia.messageId, ids))
          .orderBy(messageMedia.position),
        db
          .select({
            messageId: messageMentions.messageId,
            userId: messageMentions.userId,
          })
          .from(messageMentions)
          .where(inArray(messageMentions.messageId, ids)),
        db
          .select()
          .from(messageReactions)
          .where(inArray(messageReactions.messageId, ids)),
        senderAvatarIds.length
          ? db
              .select({ id: mediaAssets.id, publicUrl: mediaAssets.publicUrl })
              .from(mediaAssets)
              .where(inArray(mediaAssets.id, senderAvatarIds))
          : Promise.resolve([]),
        senderAccountIds.length
          ? db
              .select({
                accountId: communityAccounts.id,
                kind: communityAccounts.kind,
                userId: communityAccounts.userId,
                handle: users.handle,
                nickname: profiles.nickname,
                initials: profiles.initials,
                organizationSlug: organizations.slug,
                organizationName: organizations.name,
                organizationInitials: organizations.initials,
                avatarMediaId: mediaAssets.id,
                avatarUrl: mediaAssets.publicUrl,
              })
              .from(communityAccounts)
              .leftJoin(users, eq(users.id, communityAccounts.userId))
              .leftJoin(profiles, eq(profiles.userId, users.id))
              .leftJoin(
                organizations,
                eq(organizations.id, communityAccounts.organizationId),
              )
              .leftJoin(
                mediaAssets,
                or(
                  eq(mediaAssets.id, profiles.avatarMediaId),
                  eq(mediaAssets.id, organizations.avatarMediaId),
                ),
              )
              .where(inArray(communityAccounts.id, senderAccountIds))
          : Promise.resolve([]),
      ]))
    : [[], [], [], [], []];
  const accountSenderById = new Map(
    accountSenderRows.map((row) => [row.accountId, row]),
  );
  const senderIdentityMap = await getPublicIdentitySummary(
    page.map((row) => row.senderUser.id),
  );
  const items = page.map(({ message, sender, senderUser }) => {
    const accountSender = message.senderAccountId
      ? accountSenderById.get(message.senderAccountId)
      : null;
    const entitySender = accountSender?.kind === "entity";
    const senderIdentity = entitySender
      ? null
      : senderIdentityMap.get(accountSender?.userId ?? senderUser.id) ?? null;
    const reactions = reactionRows.filter(
      (reaction) => reaction.messageId === message.id,
    );
    const reactionByEmoji = new Map<
      string,
      { emoji: string; count: number; reacted: boolean }
    >();
    for (const reaction of reactions) {
      const current = reactionByEmoji.get(reaction.emoji) ?? {
        emoji: reaction.emoji,
        count: 0,
        reacted: false,
      };
      current.count += 1;
      current.reacted ||= reaction.userId === input.viewerId;
      reactionByEmoji.set(reaction.emoji, current);
    }
    return {
      ...message,
      body: message.recalledAt ? "" : message.body,
      metadata: message.recalledAt ? {} : message.metadata,
      sender: {
        id: accountSender?.accountId ?? sender.userId,
        accountId: accountSender?.accountId ?? null,
        nickname: entitySender
          ? accountSender.organizationName ?? "校园账号"
          : accountSender?.nickname ?? sender.nickname,
        initials: entitySender
          ? accountSender.organizationInitials ?? "校"
          : accountSender?.initials ?? sender.initials,
        avatarMediaId: accountSender?.avatarMediaId ?? sender.avatarMediaId,
        avatarUrl:
          accountSender?.avatarUrl ??
          avatarRows.find((asset) => asset.id === sender.avatarMediaId)
            ?.publicUrl ??
          null,
        profileHref: entitySender
          ? accountSender.organizationSlug
            ? `/organizations/${accountSender.organizationSlug}`
            : null
          : `/profile/${accountSender?.userId ?? sender.userId}`,
        campusAccessStatus: publicIdentityAccessStatus(senderIdentity),
        identityMark: senderIdentity,
      },
      media: message.recalledAt
        ? []
        : mediaRows
            .filter((row) => row.messageId === message.id)
            .map((row) => row.media),
      mentionUserIds: message.recalledAt
        ? []
        : mentionRows
            .filter((row) => row.messageId === message.id)
            .map((row) => row.userId),
      reactions: message.recalledAt
        ? []
        : Array.from(reactionByEmoji.values()),
    };
  });
  const oldest = page.at(0);
  const memberRows = await withDatabaseReadRetry(() =>
    db
      .select({
        userId: conversationMembers.userId,
        lastReadMessageId: conversationMembers.lastReadMessageId,
      })
      .from(conversationMembers)
      .where(eq(conversationMembers.conversationId, conversationId)),
  );
  const peers = memberRows.filter((row) => row.userId !== input.viewerId);
  return {
    items,
    // 单聊才展示「已读」；群聊不暴露个别成员阅读位置。
    peerReadMessageId: peers.length === 1 ? peers[0].lastReadMessageId : null,
    peerTyping: peerTyping(conversationId, input.viewerId ?? ""),
    olderCursor:
      hasMore && oldest
        ? encodeMessageCursor({
            createdAt: oldest.cursorTimestamp,
            id: oldest.message.id,
          }, conversationId)
        : null,
  };
}

export async function findDirectConversation(userA: string, userB: string) {
  const [conversation] = await getDatabase()
    .select({ id: conversations.id })
    .from(conversations)
    .where(
      and(
        eq(conversations.type, "dm"),
        eq(
          conversations.dmPairKey,
          directConversationPairKey(userA, userB),
        ),
      ),
    )
    .limit(1);
  return conversation?.id ?? null;
}

export async function listConversations(userId: string, options: { archived?: boolean } = {}) {
  const db = getDatabase();
  const rows = await withDatabaseReadRetry(() =>
    db
      .select({ conversation: conversations, membership: conversationMembers })
      .from(conversationMembers)
      .innerJoin(
        conversations,
        eq(conversations.id, conversationMembers.conversationId),
      )
      .where(
        and(
          eq(conversationMembers.userId, userId),
          options.archived ? isNotNull(conversationMembers.archivedAt) : isNull(conversationMembers.archivedAt),
        ),
      )
      .orderBy(desc(conversations.updatedAt)),
  );
  if (!rows.length) return [];

  const conversationIds = rows.map(({ conversation }) => conversation.id);
  const circleIds = rows
    .map(({ conversation }) => conversation.circleId)
    .filter((id): id is string => Boolean(id));
  const [
    latestRows,
    memberRows,
    accountMemberRows,
    viewerEntityAccountRows,
    unreadResult,
    activeWorkflowRows,
    circleRows,
  ] = await withDatabaseReadRetry(() => Promise.all([
    db
      .selectDistinctOn([messages.conversationId])
      .from(messages)
      .where(
        and(
          inArray(messages.conversationId, conversationIds),
          isNull(messages.deletedAt),
        ),
      )
      .orderBy(messages.conversationId, desc(messages.createdAt), desc(messages.id)),
    db
      .select({
        member: conversationMembers,
        profile: profiles,
        user: users,
        avatarUrl: mediaAssets.publicUrl,
      })
      .from(conversationMembers)
      .innerJoin(profiles, eq(profiles.userId, conversationMembers.userId))
      .innerJoin(users, eq(users.id, conversationMembers.userId))
      .leftJoin(mediaAssets, eq(mediaAssets.id, profiles.avatarMediaId))
      .where(inArray(conversationMembers.conversationId, conversationIds)),
    db
      .select({
        conversationId: conversationAccountMembers.conversationId,
        account: communityAccounts,
        profile: profiles,
        user: users,
        organization: organizations,
      })
      .from(conversationAccountMembers)
      .innerJoin(
        communityAccounts,
        eq(communityAccounts.id, conversationAccountMembers.accountId),
      )
      .leftJoin(users, eq(users.id, communityAccounts.userId))
      .leftJoin(profiles, eq(profiles.userId, users.id))
      .leftJoin(
        organizations,
        eq(organizations.id, communityAccounts.organizationId),
      )
      .where(inArray(conversationAccountMembers.conversationId, conversationIds)),
    db
      .select({ accountId: communityAccounts.id })
      .from(communityAccounts)
      .innerJoin(
        organizationMembers,
        eq(organizationMembers.organizationId, communityAccounts.organizationId),
      )
      .where(
        and(
          eq(organizationMembers.userId, userId),
          inArray(organizationMembers.role, ["owner", "admin"]),
        ),
      ),
    db.execute<{ conversationId: string; unread: number | string }>(sql`
      select cm.conversation_id as "conversationId", count(m.id)::int as unread
      from conversation_members cm
      left join messages last_read on last_read.id = cm.last_read_message_id
      left join messages m
        on m.conversation_id = cm.conversation_id
        and m.sender_id <> ${userId}
        and m.deleted_at is null
        and (
          last_read.created_at is null
          or m.created_at > last_read.created_at
          or (m.created_at = last_read.created_at and m.id > last_read.id)
        )
      where cm.user_id = ${userId}
      group by cm.conversation_id
    `),
    db
      .selectDistinctOn([workflowRecords.conversationId], {
        conversationId: workflowRecords.conversationId,
        workflowId: workflowRecords.id,
      })
      .from(workflowRecords)
      .where(
        and(
          inArray(workflowRecords.conversationId, conversationIds),
          inArray(workflowRecords.status, [
            "pending",
            "active",
            "awaiting_confirmation",
          ]),
          or(
            eq(workflowRecords.ownerId, userId),
            eq(workflowRecords.participantId, userId),
          ),
        ),
      )
      .orderBy(
        workflowRecords.conversationId,
        desc(workflowRecords.updatedAt),
        desc(workflowRecords.id),
      ),
    circleIds.length
      ? db
      .select({
        id: circles.id,
        name: circles.name,
        avatarMediaId: circles.avatarMediaId,
        avatarUrl: mediaAssets.publicUrl,
      })
      .from(circles)
      .leftJoin(
        mediaAssets,
        and(
          eq(mediaAssets.id, circles.avatarMediaId),
          eq(mediaAssets.status, "ready"),
          eq(mediaAssets.purpose, "circle-avatar"),
        ),
      )
      .where(inArray(circles.id, circleIds))
      : Promise.resolve([]),
  ]));
  const latestByConversation = new Map(
    latestRows.map((message) => [message.conversationId, message]),
  );
  const unreadByConversation = new Map(
    queryRows<{ conversationId: string; unread: number | string }>(
      unreadResult,
    ).map((row) => [row.conversationId, Number(row.unread ?? 0)]),
  );
  const activeWorkflowByConversation = new Map(
    activeWorkflowRows
      .filter(
        (row): row is { conversationId: string; workflowId: string } =>
          Boolean(row.conversationId),
      )
      .map((row) => [row.conversationId, row.workflowId]),
  );
  const memberIdentityMap = await getPublicIdentitySummary(
    memberRows.map((row) => row.user.id),
  );
  const membersByConversation = new Map<
    string,
    typeof memberRows
  >();
  for (const row of memberRows) {
    const current = membersByConversation.get(row.member.conversationId) ?? [];
    current.push(row);
    membersByConversation.set(row.member.conversationId, current);
  }
  const accountMembersByConversation = new Map<
    string,
    typeof accountMemberRows
  >();
  for (const row of accountMemberRows) {
    const current = accountMembersByConversation.get(row.conversationId) ?? [];
    current.push(row);
    accountMembersByConversation.set(row.conversationId, current);
  }
  const viewerEntityAccountIds = new Set(
    viewerEntityAccountRows.map((row) => row.accountId),
  );
  const accountAvatarIds = Array.from(
    new Set(
      accountMemberRows
        .map((row) =>
          row.account.kind === "entity"
            ? row.organization?.avatarMediaId
            : row.profile?.avatarMediaId,
        )
        .filter((id): id is string => Boolean(id)),
    ),
  );
  const accountAvatarRows = accountAvatarIds.length
    ? await withDatabaseReadRetry(() =>
        db
          .select({ id: mediaAssets.id, publicUrl: mediaAssets.publicUrl })
          .from(mediaAssets)
          .where(inArray(mediaAssets.id, accountAvatarIds)),
      )
    : [];
  const accountAvatarById = new Map(
    accountAvatarRows.map((row) => [row.id, row.publicUrl]),
  );
  const circleById = new Map(circleRows.map((circle) => [circle.id, circle]));

  return rows.map(({ conversation, membership }) => {
    const conversationCircle = conversation.circleId
      ? circleById.get(conversation.circleId) ?? null
      : null;
    const members = membersByConversation.get(conversation.id) ?? [];
    const peer =
      conversation.type === "dm"
        ? members.find(({ member }) => member.userId !== userId)
        : null;
    const accountParticipants =
      accountMembersByConversation.get(conversation.id) ?? [];
    const viewerAccount =
      accountParticipants.find((item) => item.account.userId === userId) ??
      accountParticipants.find((item) =>
        viewerEntityAccountIds.has(item.account.id),
      );
    const peerAccount = accountParticipants.find(
      (item) => item.account.id !== viewerAccount?.account.id,
    );
    const peerAccountName = peerAccount
      ? peerAccount.account.kind === "entity"
        ? peerAccount.organization?.name
        : peerAccount.profile?.nickname
      : null;
    const peerAccountInitials = peerAccount
      ? peerAccount.account.kind === "entity"
        ? peerAccount.organization?.initials
        : peerAccount.profile?.initials
      : null;
    const peerAccountAvatarMediaId = peerAccount
      ? peerAccount.account.kind === "entity"
        ? peerAccount.organization?.avatarMediaId
        : peerAccount.profile?.avatarMediaId
      : null;
    const accountConversation = accountParticipants.length > 0;
    const latest = latestByConversation.get(conversation.id);
    const peerIdentity =
      peerAccount?.account.kind === "entity"
        ? null
        : memberIdentityMap.get(
            peerAccount?.account.userId ?? peer?.user.id ?? "",
          ) ?? null;
    return {
      ...conversation,
      title:
        conversation.type === "dm"
          ? (peerAccountName ?? peer?.profile.nickname ?? "同学")
          : conversationCircle?.name ?? conversation.title,
      avatarMediaId:
        conversationCircle?.avatarMediaId ??
        peerAccountAvatarMediaId ??
        peer?.profile.avatarMediaId ??
        null,
      avatarUrl:
        conversationCircle?.avatarUrl ??
        (peerAccountAvatarMediaId
          ? accountAvatarById.get(peerAccountAvatarMediaId)
          : null) ??
        peer?.avatarUrl ??
        null,
      initials:
        conversationCircle
          ? conversationCircle.name.slice(0, 2)
          : peerAccountInitials ??
            peer?.profile.initials ??
            conversation.title?.slice(0, 1) ??
            "群",
      peerId:
        peerAccount?.account.kind === "person"
          ? peerAccount.account.userId
          : peer?.profile.userId ?? null,
      accountConversation,
      actingAccountId: viewerAccount?.account.id ?? null,
      peerAccountId: peerAccount?.account.id ?? null,
      peerAccountKind: peerAccount?.account.kind ?? null,
      campusAccessStatus: publicIdentityAccessStatus(peerIdentity),
      identityMark: peerIdentity,
      latestMessage: latest
        ? {
            id: latest.id,
            kind: latest.kind,
            body: latest.recalledAt ? "消息已撤回" : latest.body,
            metadata: latest.recalledAt ? {} : latest.metadata,
            senderId: latest.senderId,
            createdAt: latest.createdAt,
          }
        : null,
      unread: unreadByConversation.get(conversation.id) ?? 0,
      pinned: membership.pinned,
      muted: membership.muted,
      activeWorkflowId:
        activeWorkflowByConversation.get(conversation.id) ?? null,
      requestStatus: conversation.requestStatus,
      requestDirection:
        conversation.requestStatus !== "pending"
          ? "none"
          : conversation.requestedByAccountId && viewerAccount
            ? conversation.requestedByAccountId === viewerAccount.account.id
              ? "outgoing"
              : "incoming"
            : conversation.requestedById === userId
            ? "outgoing"
            : "incoming",
    };
  });
}
