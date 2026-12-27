import { and, eq } from "drizzle-orm";

import { ApiError, withApi } from "@/lib/server/api-response";
import { requireCommunityMutation } from "@/lib/server/auth/session";
import { resolveActingAccount } from "@/lib/server/community-accounts";
import { getDatabase } from "@/lib/server/db/client";
import { drafts } from "@/lib/server/db/schema";
import {
  assertMediaOwnedAndReady,
  cleanupUnreferencedMedia,
} from "@/lib/server/media-lifecycle";
import { draftInputSchema } from "@/lib/server/publishing-schema";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withApi(async () => {
    const viewer = await requireCommunityMutation("content.publish");
    const { id } = await params;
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
      clientDraftId: _clientDraftId,
      ...payload
    } = input;
    const db = getDatabase();
    const { media, previous, updated } = await db.transaction(async (tx) => {
      // The draft payload stores media ids as JSON, so it has no foreign key that
      // would make a concurrent deletion wait. Holding the asset lock inside the
      // same transaction keeps the ownership check and the write atomic.
      const media = await Promise.all(
        input.mediaIds.map((mediaId) =>
          assertMediaOwnedAndReady(mediaId, viewer.user.id, ["post"], tx),
        ),
      );
      const [previous] = await tx
        .select({ payload: drafts.payload })
        .from(drafts)
        .where(and(eq(drafts.id, id), eq(drafts.userId, viewer.user.id)))
        .limit(1);
      const [updated] = await tx
        .update(drafts)
        .set({
          type,
          actingAccountId: actingAccount.id,
          payload: {
            ...payload,
            organizationId: actingAccount.organizationId,
          },
          updatedAt: new Date(),
        })
        .where(and(eq(drafts.id, id), eq(drafts.userId, viewer.user.id)))
        .returning();
      return { media, previous, updated };
    });
    if (!updated)
      throw new ApiError(404, "draft_not_found", "草稿不存在或已删除。");
    const previousMediaIds = Array.isArray(previous?.payload.mediaIds)
      ? previous.payload.mediaIds.filter(
          (mediaId): mediaId is string => typeof mediaId === "string",
        )
      : [];
    const removedMediaIds = previousMediaIds.filter(
      (mediaId) => !input.mediaIds.includes(mediaId),
    );
    if (removedMediaIds.length)
      await cleanupUnreferencedMedia(removedMediaIds);
    return {
      id: updated.id,
      type: updated.type,
      actingAccountId: updated.actingAccountId,
      ...updated.payload,
      media: media.map((item) => ({ id: item.id, publicUrl: item.publicUrl })),
      updatedAt: updated.updatedAt.toISOString(),
    };
  });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withApi(async () => {
    const viewer = await requireCommunityMutation("content.publish");
    const { id } = await params;
    const [removed] = await getDatabase()
      .delete(drafts)
      .where(and(eq(drafts.id, id), eq(drafts.userId, viewer.user.id)))
      .returning({ id: drafts.id, payload: drafts.payload });
    if (!removed)
      throw new ApiError(404, "draft_not_found", "草稿不存在或已删除。");
    const mediaIds = Array.isArray(removed.payload.mediaIds)
      ? removed.payload.mediaIds.filter(
          (mediaId): mediaId is string => typeof mediaId === "string",
        )
      : [];
    if (mediaIds.length) await cleanupUnreferencedMedia(mediaIds);
    return { id: removed.id };
  });
}
