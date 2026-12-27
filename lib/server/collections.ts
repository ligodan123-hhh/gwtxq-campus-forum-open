import { and, asc, count, eq, sql } from "drizzle-orm";

import type { CollectionFoldersViewModel } from "@/lib/collections";
import { ApiError } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import {
  collectionFolderItems,
  collectionFolders,
  savedPosts,
} from "@/lib/server/db/schema";
import { getMembershipForUser } from "@/lib/server/membership";

export async function listCollectionFolders(
  userId: string,
): Promise<CollectionFoldersViewModel> {
  const db = getDatabase();
  const [folders, entries, membership] = await Promise.all([
    db
      .select()
      .from(collectionFolders)
      .where(eq(collectionFolders.userId, userId))
      .orderBy(asc(collectionFolders.position), asc(collectionFolders.createdAt)),
    db
      .select({ folderId: collectionFolderItems.folderId, postId: collectionFolderItems.postId })
      .from(collectionFolderItems)
      .innerJoin(collectionFolders, eq(collectionFolders.id, collectionFolderItems.folderId))
      .where(eq(collectionFolders.userId, userId)),
    getMembershipForUser(userId),
  ]);
  const postIdsByFolder = new Map<string, string[]>();
  for (const entry of entries) {
    postIdsByFolder.set(entry.folderId, [
      ...(postIdsByFolder.get(entry.folderId) ?? []),
      entry.postId,
    ]);
  }
  return {
    membershipTier: membership.tier,
    limit: membership.limits.collectionFolderLimit,
    items: folders.map((folder) => ({
      id: folder.id,
      name: folder.name,
      position: folder.position,
      postIds: postIdsByFolder.get(folder.id) ?? [],
      createdAt: folder.createdAt.toISOString(),
      updatedAt: folder.updatedAt.toISOString(),
    })),
  };
}

export async function createCollectionFolder(input: {
  userId: string;
  name: string;
}) {
  const membership = await getMembershipForUser(input.userId);
  await getDatabase().transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`collection-folders:${input.userId}`}))`);
    const [usage] = await tx
      .select({ total: count() })
      .from(collectionFolders)
      .where(eq(collectionFolders.userId, input.userId));
    const [duplicate] = await tx
      .select({ id: collectionFolders.id })
      .from(collectionFolders)
      .where(
        and(
          eq(collectionFolders.userId, input.userId),
          sql`lower(${collectionFolders.name}) = lower(${input.name})`,
        ),
      )
      .limit(1);
    if (duplicate) {
      throw new ApiError(409, "collection_folder_name_taken", "已经有同名收藏夹。");
    }
    if (Number(usage?.total ?? 0) >= membership.limits.collectionFolderLimit) {
      throw new ApiError(
        409,
        "collection_folder_limit_reached",
        `当前会员最多可创建 ${membership.limits.collectionFolderLimit} 个收藏夹。`,
      );
    }
    const [position] = await tx
      .select({ total: count() })
      .from(collectionFolders)
      .where(eq(collectionFolders.userId, input.userId));
    await tx.insert(collectionFolders).values({
      userId: input.userId,
      name: input.name,
      position: Number(position?.total ?? 0),
    });
  });
  return listCollectionFolders(input.userId);
}

export async function renameCollectionFolder(input: {
  userId: string;
  folderId: string;
  name: string;
}) {
  const db = getDatabase();
  const [duplicate] = await db
    .select({ id: collectionFolders.id })
    .from(collectionFolders)
    .where(
      and(
        eq(collectionFolders.userId, input.userId),
        sql`${collectionFolders.id} <> ${input.folderId}`,
        sql`lower(${collectionFolders.name}) = lower(${input.name})`,
      ),
    )
    .limit(1);
  if (duplicate) throw new ApiError(409, "collection_folder_name_taken", "已经有同名收藏夹。");
  const [updated] = await db
    .update(collectionFolders)
    .set({ name: input.name, updatedAt: new Date() })
    .where(and(eq(collectionFolders.id, input.folderId), eq(collectionFolders.userId, input.userId)))
    .returning({ id: collectionFolders.id });
  if (!updated) throw new ApiError(404, "collection_folder_not_found", "收藏夹不存在。");
  return listCollectionFolders(input.userId);
}

export async function deleteCollectionFolder(input: {
  userId: string;
  folderId: string;
}) {
  const [deleted] = await getDatabase()
    .delete(collectionFolders)
    .where(and(eq(collectionFolders.id, input.folderId), eq(collectionFolders.userId, input.userId)))
    .returning({ id: collectionFolders.id });
  if (!deleted) throw new ApiError(404, "collection_folder_not_found", "收藏夹不存在。");
  return listCollectionFolders(input.userId);
}

export async function setCollectionFolderItem(input: {
  userId: string;
  folderId: string;
  postId: string;
  assigned: boolean;
}) {
  const db = getDatabase();
  const [[folder], [saved]] = await Promise.all([
    db
      .select({ id: collectionFolders.id })
      .from(collectionFolders)
      .where(and(eq(collectionFolders.id, input.folderId), eq(collectionFolders.userId, input.userId)))
      .limit(1),
    db
      .select({ postId: savedPosts.postId })
      .from(savedPosts)
      .where(and(eq(savedPosts.postId, input.postId), eq(savedPosts.userId, input.userId)))
      .limit(1),
  ]);
  if (!folder) throw new ApiError(404, "collection_folder_not_found", "收藏夹不存在。");
  if (!saved) throw new ApiError(409, "post_not_saved", "请先收藏内容，再整理到收藏夹。");
  if (input.assigned) {
    await db
      .insert(collectionFolderItems)
      .values({
        folderId: folder.id,
        postId: input.postId,
        userId: input.userId,
      })
      .onConflictDoNothing();
  } else {
    await db
      .delete(collectionFolderItems)
      .where(and(eq(collectionFolderItems.folderId, folder.id), eq(collectionFolderItems.postId, input.postId)));
  }
  return listCollectionFolders(input.userId);
}
