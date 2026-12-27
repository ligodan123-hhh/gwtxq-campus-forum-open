import { and, desc, eq, isNull, ne, or } from "drizzle-orm";

import { BADGE_DEFINITION_MAP } from "@/lib/badges";
import { resolveBadgeActionTarget } from "@/lib/badge-experience";
import { ApiError, withApi } from "@/lib/server/api-response";
import { requireViewer } from "@/lib/server/auth/session";
import { getDatabase } from "@/lib/server/db/client";
import { blocks, posts } from "@/lib/server/db/schema";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ badgeId: string }> },
) {
  return withApi(async () => {
    const viewer = await requireViewer();
    const { badgeId } = await params;
    const definition = BADGE_DEFINITION_MAP.get(badgeId);
    if (!definition)
      throw new ApiError(404, "badge_not_found", "徽章不存在或已下线。");

    if (definition.actionKind !== "comment")
      return {
        action: resolveBadgeActionTarget(definition, {
          viewerId: viewer.user.id,
          from: `/me/badges/${badgeId}`,
        }),
      };

    const db = getDatabase();
    const [blockRows, candidateRows] = await Promise.all([
      db
        .select({ blockerId: blocks.blockerId, blockedId: blocks.blockedId })
        .from(blocks)
        .where(
          or(
            eq(blocks.blockerId, viewer.user.id),
            eq(blocks.blockedId, viewer.user.id),
          ),
        ),
      db
        .select({
          id: posts.id,
          authorId: posts.authorId,
          title: posts.title,
          featureData: posts.featureData,
          createdAt: posts.createdAt,
        })
        .from(posts)
        .where(
          and(
            ne(posts.authorId, viewer.user.id),
            eq(posts.auditStatus, "approved"),
            eq(posts.visibility, "public"),
            eq(posts.status, "active"),
            isNull(posts.deletedAt),
          ),
        )
        .orderBy(desc(posts.createdAt))
        .limit(80),
    ]);
    const blockedIds = new Set(
      blockRows.map((row) =>
        row.blockerId === viewer.user.id ? row.blockedId : row.blockerId,
      ),
    );
    const candidates = candidateRows
      .filter((row) => !blockedIds.has(row.authorId))
      .map((row) => ({
        id: row.id,
        authorId: row.authorId,
        title: row.title,
        badgeActionKey:
          typeof row.featureData.badgeActionKey === "string"
            ? row.featureData.badgeActionKey
            : undefined,
        approved: true,
        deleted: false,
      }));

    return {
      action: resolveBadgeActionTarget(definition, {
        viewerId: viewer.user.id,
        candidates,
        from: `/me/badges/${badgeId}`,
      }),
    };
  });
}
