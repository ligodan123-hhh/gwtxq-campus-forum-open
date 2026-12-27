import {
  and,
  asc,
  count,
  eq,
  gt,
  gte,
  inArray,
  isNull,
  ne,
  or,
  sql,
} from "drizzle-orm";

import {
  DEFAULT_CONTENT_SAFETY_RULES,
  evaluateContentRisk,
  mergeContentSafetyRules,
  normalizeRiskText,
  type ContentRiskInput,
  type ContentRiskScope,
  type ContentSafetyRule,
} from "@/lib/content-risk";
import { getDatabase } from "@/lib/server/db/client";
import {
  comments,
  contentSafetyRules,
  moderationActions,
  moderationCases,
  posts,
  users,
} from "@/lib/server/db/schema";

export async function loadContentSafetyRules(): Promise<ContentSafetyRule[]> {
  const rows = await getDatabase()
    .select({
      key: contentSafetyRules.key,
      literal: contentSafetyRules.literal,
      matchMode: contentSafetyRules.matchMode,
      severity: contentSafetyRules.severity,
      allowlist: contentSafetyRules.allowlist,
      scopes: contentSafetyRules.scopes,
      category: contentSafetyRules.category,
      effect: contentSafetyRules.effect,
      reasonCode: contentSafetyRules.reasonCode,
      enabled: contentSafetyRules.enabled,
      version: contentSafetyRules.version,
    })
    .from(contentSafetyRules)
    .orderBy(asc(contentSafetyRules.key));
  return mergeContentSafetyRules(DEFAULT_CONTENT_SAFETY_RULES, rows).filter(
    (rule) => rule.enabled,
  );
}

function textSimilarity(left: string, right: string) {
  const grams = (value: string) => {
    const normalized = normalizeRiskText(value).replace(/\s/g, "");
    const output = new Set<string>();
    for (let index = 0; index < normalized.length - 1; index += 1)
      output.add(normalized.slice(index, index + 2));
    return output;
  };
  const a = grams(left);
  const b = grams(right);
  if (!a.size || !b.size) return 0;
  let overlap = 0;
  for (const item of a) if (b.has(item)) overlap += 1;
  return overlap / (a.size + b.size - overlap);
}

export async function evaluateContentRiskWithActiveRules(
  input: ContentRiskInput,
  context?: {
    authorId: string;
    targetType: ContentRiskScope;
    excludeTargetId?: string;
  },
) {
  const db = getDatabase();
  const now = new Date();
  const sinceHour = new Date(now.getTime() - 3_600_000);
  const sinceThirtyDays = new Date(now.getTime() - 30 * 86_400_000);
  const contextualInput = { ...input };
  const contentScope =
    context && (context.targetType === "post" || context.targetType === "comment")
      ? context.targetType
      : null;

  if (context) {
    contextualInput.scope = context.targetType;
    const [accountRows, sanctionRows, caseRows, activityRows, duplicateRows, recentRows] =
      await Promise.all([
        db
          .select({ createdAt: users.createdAt })
          .from(users)
          .where(eq(users.id, context.authorId))
          .limit(1),
        db
          .select({ value: count() })
          .from(moderationActions)
          .where(
            and(
              eq(moderationActions.subjectUserId, context.authorId),
              eq(moderationActions.status, "active"),
              inArray(moderationActions.actionType, [
                "posting_restrict",
                "dm_restrict",
                "account_suspend",
              ]),
              or(
                isNull(moderationActions.expiresAt),
                gt(moderationActions.expiresAt, now),
              ),
            ),
          ),
        db
          .select({ value: count() })
          .from(moderationCases)
          .where(
            and(
              eq(moderationCases.targetOwnerId, context.authorId),
              gte(moderationCases.createdAt, sinceThirtyDays),
            ),
          ),
        contentScope === null
          ? Promise.resolve([{ value: 0 }])
          : contentScope === "post"
            ? db
                .select({ value: count() })
                .from(posts)
                .where(
                  and(
                    eq(posts.authorId, context.authorId),
                    isNull(posts.deletedAt),
                    gte(posts.createdAt, sinceHour),
                    context.excludeTargetId
                      ? ne(posts.id, context.excludeTargetId)
                      : undefined,
                  ),
                )
            : db
                .select({ value: count() })
                .from(comments)
                .where(
                  and(
                    eq(comments.authorId, context.authorId),
                    isNull(comments.deletedAt),
                    gte(comments.createdAt, sinceHour),
                    context.excludeTargetId
                      ? ne(comments.id, context.excludeTargetId)
                      : undefined,
                  ),
                ),
        contentScope === null
          ? Promise.resolve([{ value: 0 }])
          : contentScope === "post"
            ? db
                .select({ value: count() })
                .from(posts)
                .where(
                  and(
                    eq(posts.authorId, context.authorId),
                    isNull(posts.deletedAt),
                    gte(posts.createdAt, sinceThirtyDays),
                    context.excludeTargetId
                      ? ne(posts.id, context.excludeTargetId)
                      : undefined,
                    or(
                      input.title
                        ? eq(posts.title, input.title)
                        : sql<boolean>`false`,
                      input.body
                        ? eq(posts.body, input.body)
                        : sql<boolean>`false`,
                    ),
                  ),
                )
            : db
                .select({ value: count() })
                .from(comments)
                .where(
                  and(
                    eq(comments.authorId, context.authorId),
                    isNull(comments.deletedAt),
                    gte(comments.createdAt, sinceThirtyDays),
                    context.excludeTargetId
                      ? ne(comments.id, context.excludeTargetId)
                      : undefined,
                    input.body
                      ? eq(comments.body, input.body)
                      : sql<boolean>`false`,
                  ),
                ),
        contentScope === null
          ? Promise.resolve([] as Array<{ title: string; body: string }>)
          : contentScope === "post"
            ? db
                .select({ title: posts.title, body: posts.body })
                .from(posts)
                .where(
                  and(
                    eq(posts.authorId, context.authorId),
                    isNull(posts.deletedAt),
                    gte(posts.createdAt, sinceThirtyDays),
                    context.excludeTargetId ? ne(posts.id, context.excludeTargetId) : undefined,
                  ),
                )
                .limit(20)
            : db
                .select({ title: sql<string>`''`, body: comments.body })
                .from(comments)
                .where(
                  and(
                    eq(comments.authorId, context.authorId),
                    isNull(comments.deletedAt),
                    gte(comments.createdAt, sinceThirtyDays),
                    context.excludeTargetId ? ne(comments.id, context.excludeTargetId) : undefined,
                  ),
                )
                .limit(20),
      ]);
    const accountCreatedAt = accountRows[0]?.createdAt;
    contextualInput.accountAgeDays = accountCreatedAt
      ? Math.max(0, (now.getTime() - accountCreatedAt.getTime()) / 86_400_000)
      : undefined;
    contextualInput.activeSanctionCount = Number(sanctionRows[0]?.value ?? 0);
    contextualInput.priorModerationCaseCount = Number(caseRows[0]?.value ?? 0);
    contextualInput.recentPublishCount = Number(activityRows[0]?.value ?? 0);
    contextualInput.recentDuplicateCount = Number(duplicateRows[0]?.value ?? 0);
    const currentText = [input.title, input.summary, input.body]
      .filter(Boolean)
      .join("\n");
    contextualInput.recentNearDuplicateCount = recentRows.filter((row) =>
      textSimilarity(currentText, [row.title, row.body].filter(Boolean).join("\n")) >= 0.88,
    ).length;
  }

  return evaluateContentRisk(contextualInput, await loadContentSafetyRules());
}
