import { and, count, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";

import type {
  AccountActorViewModel,
  CommunityAccountViewModel,
} from "@/lib/community-accounts";
import { ApiError } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import {
  communityAccounts,
  accountBlocks,
  accountFollows,
  blocks,
  conversationMembers,
  conversations,
  follows,
  identityClaims,
  mediaAssets,
  organizationMembers,
  organizations,
  posts,
  profiles,
  users,
} from "@/lib/server/db/schema";
import { getPublicIdentitySummary } from "@/lib/server/identity";
import {
  identityLabel,
  identityShortLabel,
  isEntityIdentityType,
} from "@/lib/identity-recognition";
import { mutatePersonRelationship } from "@/lib/server/relationship-service";

export type ActingAccountCapability = "publish" | "manage_inbox" | "follow";

export type ResolvedActingAccount = {
  id: string;
  kind: "person";
  userId: string;
  organizationId: null;
  role: "self";
};

async function ensurePersonAccount(userId: string) {
  const db = getDatabase();
  await db
    .insert(communityAccounts)
    .values({ kind: "person", userId })
    .onConflictDoNothing();
  const [account] = await db
    .select()
    .from(communityAccounts)
    .where(eq(communityAccounts.userId, userId))
    .limit(1);
  if (!account)
    throw new ApiError(500, "account_missing", "个人账号主体尚未建立，请稍后重试。");
  return account;
}

export async function resolveActingAccount(input: {
  viewerId: string;
  actingAccountId?: string | null;
  organizationId?: string | null;
  capability: ActingAccountCapability;
}): Promise<ResolvedActingAccount> {
  const db = getDatabase();
  let account = input.actingAccountId
    ? (
        await db
          .select()
          .from(communityAccounts)
          .where(eq(communityAccounts.id, input.actingAccountId))
          .limit(1)
      )[0]
    : null;

  if (input.actingAccountId && !account)
    throw new ApiError(404, "acting_account_not_found", "发布账号不存在或已停用。");
  if (!account && input.organizationId)
    throw new ApiError(
      410,
      "legacy_entity_account_read_only",
      "多人组织账号已停止写入。请使用独立普通账号并申请对应的主体认证。",
    );
  if (!account) account = await ensurePersonAccount(input.viewerId);
  if (account.status !== "active")
    throw new ApiError(403, "account_unavailable", "该账号当前不可用于此操作。");

  if (account.kind === "entity")
    throw new ApiError(
      410,
      "legacy_entity_account_read_only",
      "多人组织账号已停止写入。请使用独立普通账号并申请对应的主体认证。",
    );

  if (account.userId !== input.viewerId)
    throw new ApiError(403, "acting_account_forbidden", "不能以其他个人账号执行操作。");
  if (input.organizationId)
    throw new ApiError(400, "acting_account_mismatch", "发布身份与实体账号不一致。");
  return {
    id: account.id,
    kind: "person",
    userId: account.userId,
    organizationId: null,
    role: "self",
  };
}

export async function listAccountActorsForUser(
  userId: string,
): Promise<AccountActorViewModel[]> {
  const db = getDatabase();
  await ensurePersonAccount(userId);
  const rows = await db
    .select({
      account: communityAccounts,
      user: users,
      profile: profiles,
      organization: organizations,
      role: organizationMembers.role,
    })
    .from(communityAccounts)
    .leftJoin(users, eq(users.id, communityAccounts.userId))
    .leftJoin(profiles, eq(profiles.userId, users.id))
    .leftJoin(organizations, eq(organizations.id, communityAccounts.organizationId))
    .leftJoin(
      organizationMembers,
      and(
        eq(organizationMembers.organizationId, communityAccounts.organizationId),
        eq(organizationMembers.userId, userId),
      ),
    )
    .where(
      and(
        eq(communityAccounts.status, "active"),
        eq(communityAccounts.kind, "person"),
        eq(communityAccounts.userId, userId),
      ),
    );
  const mediaIds = rows
    .map((row) => row.profile?.avatarMediaId ?? row.organization?.avatarMediaId ?? null)
    .filter((id): id is string => Boolean(id));
  const media = mediaIds.length
    ? await db
        .select({ id: mediaAssets.id, url: mediaAssets.publicUrl })
        .from(mediaAssets)
        .where(and(inArray(mediaAssets.id, mediaIds), eq(mediaAssets.status, "ready")))
    : [];
  const mediaById = new Map(media.map((item) => [item.id, item.url]));

  return rows.flatMap((row): AccountActorViewModel[] => {
    if (row.account.kind === "person" && row.user && row.profile) {
      return [{
        id: row.account.id,
        kind: "person",
        subjectId: row.user.id,
        handle: row.user.handle,
        displayName: row.profile.nickname,
        initials: row.profile.initials,
        avatarUrl: row.profile.avatarMediaId
          ? mediaById.get(row.profile.avatarMediaId) ?? null
          : null,
        profileHref: `/profile/${row.user.id}`,
        identityMark: null,
        role: "self",
        canPublish: true,
        canManageInbox: true,
      }];
    }
    if (row.account.kind === "entity" && row.organization && row.role) {
      return [{
        id: row.account.id,
        kind: "entity",
        subjectId: row.organization.id,
        handle: row.organization.slug,
        displayName: row.organization.name,
        initials: row.organization.initials,
        avatarUrl: row.organization.avatarMediaId
          ? mediaById.get(row.organization.avatarMediaId) ?? null
          : null,
        profileHref: `/organizations/${row.organization.slug}`,
        identityMark: null,
        role: row.role,
        canPublish: true,
        canManageInbox: row.role === "owner" || row.role === "admin",
      }];
    }
    return [];
  });
}

export async function validateCoauthorAccounts(input: {
  viewerId: string;
  actingAccountId: string;
  accountIds: string[];
}) {
  const uniqueIds = [...new Set(input.accountIds)];
  if (!uniqueIds.length) return [];
  if (uniqueIds.length > 3)
    throw new ApiError(400, "too_many_coauthors", "共同创作者最多 3 人。");
  if (uniqueIds.includes(input.actingAccountId))
    throw new ApiError(400, "coauthor_is_author", "主发布账号不能同时作为共同创作者。");
  const db = getDatabase();
  const accounts = await db
    .select({
      id: communityAccounts.id,
      kind: communityAccounts.kind,
      userId: communityAccounts.userId,
      status: communityAccounts.status,
    })
    .from(communityAccounts)
    .where(inArray(communityAccounts.id, uniqueIds));
  if (
    accounts.length !== uniqueIds.length ||
    accounts.some(
      (account) =>
        account.kind !== "person" || !account.userId || account.status !== "active",
    )
  )
    throw new ApiError(
      400,
      "invalid_coauthor",
      "共同创作者必须是当前可联系的个人账号。",
    );
  for (const account of accounts) {
    const targetUserId = account.userId!;
    const relationships = await db
      .select({ followerId: follows.followerId, followedId: follows.followedId })
      .from(follows)
      .where(
        inArray(follows.followerId, [input.viewerId, targetUserId]),
      );
    const viewerFollows = relationships.some(
      (row) =>
        row.followerId === input.viewerId && row.followedId === targetUserId,
    );
    const targetFollows = relationships.some(
      (row) =>
        row.followerId === targetUserId && row.followedId === input.viewerId,
    );
    const [existingContact] =
      viewerFollows && targetFollows
        ? []
        : await db
            .select({ id: conversations.id })
            .from(conversations)
            .where(
              and(
                eq(conversations.type, "dm"),
                eq(conversations.requestStatus, "accepted"),
                sql`exists (
                  select 1 from ${conversationMembers} viewer_member
                  where viewer_member.conversation_id = ${conversations.id}
                    and viewer_member.user_id = ${input.viewerId}
                )`,
                sql`exists (
                  select 1 from ${conversationMembers} target_member
                  where target_member.conversation_id = ${conversations.id}
                    and target_member.user_id = ${targetUserId}
                )`,
              ),
            )
            .limit(1);
    if (!(viewerFollows && targetFollows) && !existingContact)
      throw new ApiError(
        403,
        "coauthor_relationship_required",
        "只能邀请互相关注或已有联系的同学共同创作。",
      );
  }
  return uniqueIds;
}

function inputAccountScope(userId: string) {
  return sql`${communityAccounts.userId} = ${userId} or exists (
    select 1 from ${organizationMembers}
    where ${organizationMembers.organizationId} = ${communityAccounts.organizationId}
      and ${organizationMembers.userId} = ${userId}
  )`;
}

export async function readCommunityAccount(
  accountId: string,
  viewerId?: string,
): Promise<CommunityAccountViewModel | null> {
  const db = getDatabase();
  const [row] = await db
    .select({
      account: communityAccounts,
      user: users,
      profile: profiles,
      organization: organizations,
    })
    .from(communityAccounts)
    .leftJoin(users, eq(users.id, communityAccounts.userId))
    .leftJoin(profiles, eq(profiles.userId, users.id))
    .leftJoin(organizations, eq(organizations.id, communityAccounts.organizationId))
    .where(eq(communityAccounts.id, accountId))
    .limit(1);
  if (!row || row.account.status !== "active") return null;
  if (row.account.kind === "person" && (!row.user || !row.profile)) return null;
  if (
    row.account.kind === "entity" &&
    (!row.organization || row.organization.status !== "active" || row.organization.deletedAt)
  )
    return null;

  const avatarMediaId =
    row.account.kind === "person"
      ? row.profile?.avatarMediaId
      : row.organization?.avatarMediaId;
  const coverMediaId =
    row.account.kind === "person"
      ? row.profile?.coverMediaId
      : row.organization?.coverMediaId;
  const mediaIds = [avatarMediaId, coverMediaId].filter(
    (id): id is string => Boolean(id),
  );
  const mediaRows = mediaIds.length
    ? await db
        .select({ id: mediaAssets.id, url: mediaAssets.publicUrl })
        .from(mediaAssets)
        .where(and(inArray(mediaAssets.id, mediaIds), eq(mediaAssets.status, "ready")))
    : [];
  const mediaById = new Map(mediaRows.map((item) => [item.id, item.url]));

  const [[followerRow], [followingRow], [postRow]] = await Promise.all([
    db
      .select({ total: count() })
      .from(accountFollows)
      .where(eq(accountFollows.followedAccountId, accountId)),
    db
      .select({ total: count() })
      .from(accountFollows)
      .where(eq(accountFollows.followerAccountId, accountId)),
    db
      .select({ total: count() })
      .from(posts)
      .where(
        and(
          or(
            eq(posts.authorAccountId, accountId),
            row.account.kind === "person" && row.user
              ? and(isNull(posts.authorAccountId), eq(posts.authorId, row.user.id))
              : row.organization
                ? and(
                    isNull(posts.authorAccountId),
                    eq(posts.organizationId, row.organization.id),
                  )
                : undefined,
          ),
          eq(posts.publicationState, "published"),
          eq(posts.auditStatus, "approved"),
          eq(posts.anonymous, false),
          ne(posts.type, "treehole"),
          isNull(posts.deletedAt),
        ),
      ),
  ]);

  let identityMark: CommunityAccountViewModel["identityMark"] = null;
  if (row.account.kind === "person" && row.user) {
    identityMark = (await getPublicIdentitySummary([row.user.id])).get(row.user.id) ?? null;
  } else if (row.organization) {
    const [claim] = await db
      .select({ type: identityClaims.type })
      .from(identityClaims)
      .where(
        and(
          eq(identityClaims.organizationId, row.organization.id),
          eq(identityClaims.status, "active"),
        ),
      )
      .limit(1);
    if (claim && isEntityIdentityType(claim.type))
      identityMark = {
        type: claim.type,
        label: identityLabel(claim.type),
        shortLabel: identityShortLabel(claim.type),
        status: "verified",
        subjectId: row.organization.id,
        subjectType: "organization",
      };
  }

  let viewerAccountId: string | null = null;
  let viewerRole: CommunityAccountViewModel["viewer"]["role"] = "visitor";
  if (viewerId) {
    const personal = await ensurePersonAccount(viewerId);
    viewerAccountId = personal.id;
    if (row.account.kind === "person" && row.account.userId === viewerId)
      viewerRole = "self";
    else if (row.organization) {
      const [membership] = await db
        .select({ role: organizationMembers.role })
        .from(organizationMembers)
        .where(
          and(
            eq(organizationMembers.organizationId, row.organization.id),
            eq(organizationMembers.userId, viewerId),
          ),
        )
        .limit(1);
      if (membership) viewerRole = membership.role;
    }
  }
  const [relationship] = viewerAccountId
    ? await db
        .select({
          following: sql<boolean>`exists (
            select 1 from ${accountFollows}
            where ${accountFollows.followerAccountId} = ${viewerAccountId}
              and ${accountFollows.followedAccountId} = ${accountId}
          )`,
          blocked: sql<boolean>`exists (
            select 1 from ${accountBlocks}
            where ${accountBlocks.blockerAccountId} = ${viewerAccountId}
              and ${accountBlocks.blockedAccountId} = ${accountId}
          )`,
        })
        .from(communityAccounts)
        .where(eq(communityAccounts.id, accountId))
        .limit(1)
    : [];

  const isPerson = row.account.kind === "person";
  const subjectId = isPerson ? row.user!.id : row.organization!.id;
  return {
    id: row.account.id,
    kind: row.account.kind,
    subjectId,
    handle: isPerson ? row.user!.handle : row.organization!.slug,
    displayName: isPerson ? row.profile!.nickname : row.organization!.name,
    initials: isPerson ? row.profile!.initials : row.organization!.initials,
    avatarUrl: avatarMediaId ? mediaById.get(avatarMediaId) ?? null : null,
    coverUrl: coverMediaId ? mediaById.get(coverMediaId) ?? null : null,
    profileHref: isPerson
      ? `/profile/${row.user!.id}`
      : `/organizations/${row.organization!.slug}`,
    identityMark,
    bio: isPerson ? row.profile!.bio : row.organization!.bio,
    followerCount: Number(followerRow?.total ?? 0),
    followingCount: Number(followingRow?.total ?? 0),
    postCount: Number(postRow?.total ?? 0),
    viewer: {
      following: Boolean(relationship?.following),
      blocked: Boolean(relationship?.blocked),
      role: viewerRole,
      canPublish:
        viewerRole === "self" ||
        viewerRole === "owner" ||
        viewerRole === "admin" ||
        viewerRole === "editor",
      canManageInbox:
        viewerRole === "self" || viewerRole === "owner" || viewerRole === "admin",
    },
  };
}

export async function mutateAccountRelationship(input: {
  viewerId: string;
  actingAccountId?: string | null;
  targetAccountId: string;
  action: "follow" | "unfollow" | "block" | "unblock";
}) {
  const db = getDatabase();
  const actor = await resolveActingAccount({
    viewerId: input.viewerId,
    actingAccountId: input.actingAccountId,
    capability: "follow",
  });
  if (actor.id === input.targetAccountId)
    throw new ApiError(400, "self_relationship", "不能对自己的账号执行该操作。");
  const [target] = await db
    .select()
    .from(communityAccounts)
    .where(
      and(
        eq(communityAccounts.id, input.targetAccountId),
        eq(communityAccounts.status, "active"),
      ),
    )
    .limit(1);
  if (!target)
    throw new ApiError(404, "account_not_found", "账号不存在或当前不可访问。");

  if (actor.userId && target.userId) {
    await mutatePersonRelationship({
      viewerId: actor.userId,
      targetUserId: target.userId,
      action: input.action,
    });
    return readCommunityAccount(target.id, input.viewerId);
  }

  await db.transaction(async (tx) => {
    if (input.action === "follow") {
      const [blocked] = await tx
        .select({ id: accountBlocks.blockerAccountId })
        .from(accountBlocks)
        .where(
          or(
            and(
              eq(accountBlocks.blockerAccountId, actor.id),
              eq(accountBlocks.blockedAccountId, target.id),
            ),
            and(
              eq(accountBlocks.blockerAccountId, target.id),
              eq(accountBlocks.blockedAccountId, actor.id),
            ),
          ),
        )
        .limit(1);
      if (blocked)
        throw new ApiError(409, "account_blocked", "存在拉黑关系，无法关注该账号。");
      await tx
        .insert(accountFollows)
        .values({
          followerAccountId: actor.id,
          followedAccountId: target.id,
          operatedByUserId: input.viewerId,
        })
        .onConflictDoNothing();
    } else if (input.action === "unfollow") {
      await tx
        .delete(accountFollows)
        .where(
          and(
            eq(accountFollows.followerAccountId, actor.id),
            eq(accountFollows.followedAccountId, target.id),
          ),
        );
    } else if (input.action === "block") {
      await tx
        .insert(accountBlocks)
        .values({
          blockerAccountId: actor.id,
          blockedAccountId: target.id,
          operatedByUserId: input.viewerId,
        })
        .onConflictDoNothing();
      await tx.delete(accountFollows).where(
        or(
          and(
            eq(accountFollows.followerAccountId, actor.id),
            eq(accountFollows.followedAccountId, target.id),
          ),
          and(
            eq(accountFollows.followerAccountId, target.id),
            eq(accountFollows.followedAccountId, actor.id),
          ),
        ),
      );
    } else {
      await tx.delete(accountBlocks).where(
        and(
          eq(accountBlocks.blockerAccountId, actor.id),
          eq(accountBlocks.blockedAccountId, target.id),
        ),
      );
    }

    if (actor.userId && target.userId) {
      if (input.action === "follow")
        await tx
          .insert(follows)
          .values({ followerId: actor.userId, followedId: target.userId })
          .onConflictDoNothing();
      if (input.action === "unfollow")
        await tx
          .delete(follows)
          .where(
            and(
              eq(follows.followerId, actor.userId),
              eq(follows.followedId, target.userId),
            ),
          );
      if (input.action === "block") {
        await tx
          .insert(blocks)
          .values({ blockerId: actor.userId, blockedId: target.userId })
          .onConflictDoNothing();
        await tx.delete(follows).where(
          or(
            and(
              eq(follows.followerId, actor.userId),
              eq(follows.followedId, target.userId),
            ),
            and(
              eq(follows.followerId, target.userId),
              eq(follows.followedId, actor.userId),
            ),
          ),
        );
      }
      if (input.action === "unblock")
        await tx
          .delete(blocks)
          .where(
            and(
              eq(blocks.blockerId, actor.userId),
              eq(blocks.blockedId, target.userId),
            ),
          );
    }
  });
  return readCommunityAccount(target.id, input.viewerId);
}
