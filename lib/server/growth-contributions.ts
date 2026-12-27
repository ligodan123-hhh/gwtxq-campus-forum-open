import { and, eq, inArray, isNull, ne, sql } from "drizzle-orm";

import { campusDateKey } from "@/lib/campus-time";
import {
  isQualifiedCommentBody,
  normalizeQualifiedCommentBody,
} from "@/lib/badge-rules";
import { getDatabase, type DatabaseTransaction } from "@/lib/server/db/client";
import {
  comments,
  growthContributionFacts,
  posts,
} from "@/lib/server/db/schema";

const FIRST_VOICE_RULE = "first-voice.valid-published-post.v1";
const FRIENDLY_INTERACTION_RULE = "friendly-interaction.valid-comment.v1";

function validQualifiedCommentIds(
  rows: Array<{ id: string; body: string; createdAt: Date }>,
) {
  const perDay = new Map<string, Set<string>>();
  const ids = new Set<string>();
  for (const row of rows) {
    const normalized = normalizeQualifiedCommentBody(row.body);
    if (!isQualifiedCommentBody(normalized)) continue;
    const day = campusDateKey(row.createdAt);
    if (!day) continue;
    const seen = perDay.get(day) ?? new Set<string>();
    if (seen.has(normalized) || seen.size >= 5) continue;
    seen.add(normalized);
    perDay.set(day, seen);
    ids.add(row.id);
  }
  return ids;
}

export async function reconcileGrowthContributionFacts(
  userId: string,
  db = getDatabase(),
) {
  return db.transaction(tx => reconcileGrowthContributionFactsInTransaction(userId, tx));
}

/** The caller supplies a transaction so the lock also covers all fact writes. */
export async function reconcileGrowthContributionFactsInTransaction(
  userId: string,
  db: DatabaseTransaction,
) {
  await db.execute(sql`select pg_advisory_xact_lock(hashtext('contribution-reconcile'), hashtext(${userId}))`);
  const [validPosts, commentRows, existing] = await Promise.all([
    db
      .select({ id: posts.id })
      .from(posts)
      .where(
        and(
          eq(posts.authorId, userId),
          eq(posts.publicationState, "published"),
          eq(posts.auditStatus, "approved"),
          eq(posts.moderationVisibility, "public"),
          isNull(posts.deletedAt),
        ),
      ),
    db
      .select({ id: comments.id, body: comments.body, createdAt: comments.createdAt })
      .from(comments)
      .innerJoin(posts, eq(posts.id, comments.postId))
      .where(
        and(
          eq(comments.authorId, userId),
          ne(posts.authorId, userId),
          eq(comments.auditStatus, "approved"),
          eq(comments.moderationRiskLevel, "LOW"),
          eq(comments.moderationVisibility, "public"),
          isNull(comments.deletedAt),
          eq(posts.publicationState, "published"),
          eq(posts.auditStatus, "approved"),
          eq(posts.moderationVisibility, "public"),
          isNull(posts.deletedAt),
        ),
      ),
    db
      .select()
      .from(growthContributionFacts)
      .where(
        and(
          eq(growthContributionFacts.userId, userId),
          inArray(growthContributionFacts.badgeId, ["first-post", "warm-commenter"]),
        ),
      ),
  ]);
  const qualifiedCommentIds = validQualifiedCommentIds(commentRows);
  const desired = [
    ...validPosts.map((item) => ({
      sourceType: "post" as const,
      sourceId: item.id,
      ruleKey: FIRST_VOICE_RULE,
      badgeId: "first-post",
    })),
    ...commentRows
      .filter((item) => qualifiedCommentIds.has(item.id))
      .map((item) => ({
        sourceType: "comment" as const,
        sourceId: item.id,
        ruleKey: FRIENDLY_INTERACTION_RULE,
        badgeId: "warm-commenter",
      })),
  ];
  const now = new Date();
  const desiredKeys = new Set(
    desired.map((item) => `${item.badgeId}:${item.sourceType}:${item.sourceId}`),
  );
  for (const item of desired) {
    await db
      .insert(growthContributionFacts)
      .values({ userId, ...item })
      .onConflictDoUpdate({
        target: [
          growthContributionFacts.userId,
          growthContributionFacts.badgeId,
          growthContributionFacts.sourceType,
          growthContributionFacts.sourceId,
        ],
        set: {
          ruleKey: item.ruleKey,
          status: "active",
          revokedAt: null,
          revokedReason: "",
          updatedAt: now,
        },
      });
  }
  for (const item of existing) {
    const key = `${item.badgeId}:${item.sourceType}:${item.sourceId}`;
    if (desiredKeys.has(key) || item.status === "revoked") continue;
    await db
      .update(growthContributionFacts)
      .set({
        status: "revoked",
        revokedAt: now,
        revokedReason: "来源内容已删除、隐藏、违规或不再满足有效贡献规则。",
        updatedAt: now,
      })
      .where(eq(growthContributionFacts.id, item.id));
  }
  return {
    firstVoiceCount: validPosts.length,
    friendlyInteractionCount: qualifiedCommentIds.size,
  };
}
