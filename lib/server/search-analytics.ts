import { createHash, createHmac } from "node:crypto";

import { lt, sql } from "drizzle-orm";

import { normalizeSearchTerm } from "@/lib/search-ranking";
import { getDatabase } from "@/lib/server/db/client";
import { searchQueryAggregates } from "@/lib/server/db/schema";

const SEARCH_ANALYTICS_RETENTION_DAYS = 30;
const SENSITIVE_QUERY = /(?:[\w.+-]+@[\w.-]+\.[a-z]{2,}|1[3-9]\d{9}|\b\d{15,18}[\dxX]?\b|\b[a-z0-9]{16}\b|password|密码|验证码|身份证)/i;

function analyticsKey() {
  return (
    process.env.SEARCH_ANALYTICS_HMAC_SECRET ||
    process.env.AUTH_SECRET ||
    "local-search-analytics-only"
  );
}

function queryFingerprint(query: string) {
  return createHmac("sha256", analyticsKey()).update(query).digest("hex");
}

function safeDisplayQuery(query: string) {
  if (SENSITIVE_QUERY.test(query)) {
    return `[敏感查询:${createHash("sha256").update(query).digest("hex").slice(0, 8)}]`;
  }
  return query.slice(0, 80);
}

function utcDayStart(now: Date) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

export async function recordAnonymousSearchAggregate(input: {
  query: string;
  resultCount: number;
  topResultType?: string | null;
  actionHit: boolean;
}) {
  const normalized = normalizeSearchTerm(input.query);
  if (!normalized) return;
  const now = new Date();
  const bucketStart = utcDayStart(now);
  const fingerprint = queryFingerprint(normalized);
  const expiresAt = new Date(
    bucketStart.getTime() + SEARCH_ANALYTICS_RETENTION_DAYS * 86_400_000,
  );
  const db = getDatabase();
  await db
    .insert(searchQueryAggregates)
    .values({
      bucketStart,
      queryFingerprint: fingerprint,
      displayQuery: safeDisplayQuery(normalized),
      resultCount: input.resultCount,
      noResultCount: input.resultCount === 0 ? 1 : 0,
      actionHitCount: input.actionHit ? 1 : 0,
      topResultType: input.topResultType ?? null,
      expiresAt,
    })
    .onConflictDoUpdate({
      target: [
        searchQueryAggregates.bucketStart,
        searchQueryAggregates.queryFingerprint,
      ],
      set: {
        queryCount: sql`${searchQueryAggregates.queryCount} + 1`,
        resultCount: sql`${searchQueryAggregates.resultCount} + ${input.resultCount}`,
        noResultCount: sql`${searchQueryAggregates.noResultCount} + ${input.resultCount === 0 ? 1 : 0}`,
        actionHitCount: sql`${searchQueryAggregates.actionHitCount} + ${input.actionHit ? 1 : 0}`,
        topResultType: input.topResultType ?? null,
        updatedAt: now,
        expiresAt,
      },
    });
  await db
    .delete(searchQueryAggregates)
    .where(lt(searchQueryAggregates.expiresAt, now));
}

export const SEARCH_ANALYTICS_RETENTION = {
  days: SEARCH_ANALYTICS_RETENTION_DAYS,
  userLinked: false,
  sensitiveQueryStorage: "redacted_hash_label",
} as const;
