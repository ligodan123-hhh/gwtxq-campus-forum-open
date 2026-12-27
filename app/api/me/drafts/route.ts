import { and, count, desc, eq, inArray } from "drizzle-orm";

import { ApiError, withApi } from "@/lib/server/api-response";
import {
  requireCommunityMutation,
  requireViewer,
} from "@/lib/server/auth/session";
import { resolveActingAccount } from "@/lib/server/community-accounts";
import { getDatabase } from "@/lib/server/db/client";
import { drafts, mediaAssets } from "@/lib/server/db/schema";
import { assertMediaOwnedAndReady } from "@/lib/server/media-lifecycle";
import { getMembershipForUser } from "@/lib/server/membership";
import { draftInputSchema } from "@/lib/server/publishing-schema";

export async function GET() {
  return withApi(async () => {
    const viewer = await requireViewer();
    const rows = await getDatabase()
      .select()
      .from(drafts)
      .where(eq(drafts.userId, viewer.user.id))
      .orderBy(desc(drafts.updatedAt));
    const mediaIds = Array.from(
      new Set(
        rows.flatMap((row) => {
          const value = row.payload.mediaIds;
          return Array.isArray(value)
            ? value.filter((id): id is string => typeof id === "string")
            : [];
        }),
      ),
    );
    const mediaRows = mediaIds.length
      ? await getDatabase()
          .select({ id: mediaAssets.id, publicUrl: mediaAssets.publicUrl })
          .from(mediaAssets)
          .where(
            and(
              inArray(mediaAssets.id, mediaIds),
              eq(mediaAssets.ownerId, viewer.user.id),
              eq(mediaAssets.status, "ready"),
            ),
          )
      : [];
    const mediaById = new Map(mediaRows.map((item) => [item.id, item]));
    return rows.map((row) => ({
      id: row.id,
      type: row.type,
      actingAccountId: row.actingAccountId,
      ...row.payload,
      media: (Array.isArray(row.payload.mediaIds)
        ? row.payload.mediaIds
        : []
      ).flatMap((id) => {
        const item = typeof id === "string" ? mediaById.get(id) : null;
        return item ? [item] : [];
      }),
      updatedAt: row.updatedAt.toISOString(),
    }));
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const viewer = await requireCommunityMutation("content.publish");
    const input = draftInputSchema.parse(await request.json());
    const actingAccount = await resolveActingAccount({
      viewerId: viewer.user.id,
      actingAccountId: input.actingAccountId,
      organizationId: input.organizationId,
      capability: "publish",
    });
    if (input.coverMediaId && !input.mediaIds.includes(input.coverMediaId))
      throw new ApiError(400, "invalid_cover", "封面必须来自已选择的图片。");
    const {
      type,
      actingAccountId: _ignored,
      clientDraftId,
      ...payload
    } = input;
    const draftPayload = {
      ...payload,
      organizationId: actingAccount.organizationId,
    };
    const legacyId = clientDraftId
      ? `publisher:${viewer.user.id}:${clientDraftId}`
      : null;
    const db = getDatabase();
    const [existingDraft, membership, draftCount] = await Promise.all([
      legacyId
        ? db
            .select({ id: drafts.id })
            .from(drafts)
            .where(eq(drafts.legacyId, legacyId))
            .limit(1)
        : Promise.resolve([]),
      getMembershipForUser(viewer.user.id),
      db
        .select({ total: count() })
        .from(drafts)
        .where(eq(drafts.userId, viewer.user.id)),
    ]);
    if (
      existingDraft.length === 0 &&
      Number(draftCount[0]?.total ?? 0) >= membership.limits.draftLimit
    ) {
      throw new ApiError(
        409,
        "draft_limit_reached",
        `当前${membership.label}最多保存 ${membership.limits.draftLimit} 个草稿，请先删除旧草稿。`,
      );
    }
    const { created, media } = await db.transaction(async (tx) => {
      // The draft payload stores media ids as JSON, so it has no foreign key to
      // make a concurrent deletion wait. Taking the asset lock inside this
      // transaction keeps the ownership check and the write in one unit.
      const media = await Promise.all(
        input.mediaIds.map((mediaId) =>
          assertMediaOwnedAndReady(mediaId, viewer.user.id, ["post"], tx),
        ),
      );
      const insert = tx.insert(drafts).values({
        legacyId,
        userId: viewer.user.id,
        actingAccountId: actingAccount.id,
        type,
        payload: draftPayload,
      });
      const [created] = legacyId
        ? await insert
            .onConflictDoUpdate({
              target: drafts.legacyId,
              set: {
                actingAccountId: actingAccount.id,
                type,
                payload: draftPayload,
                updatedAt: new Date(),
              },
            })
            .returning()
        : await insert.returning();
      return { created, media };
    });
    return {
      id: created.id,
      type: created.type,
      actingAccountId: created.actingAccountId,
      ...created.payload,
      media: media.map((item) => ({ id: item.id, publicUrl: item.publicUrl })),
      updatedAt: created.updatedAt.toISOString(),
    };
  });
}
