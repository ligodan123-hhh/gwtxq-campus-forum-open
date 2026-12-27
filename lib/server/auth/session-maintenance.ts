import { and, isNotNull, lt, or } from "drizzle-orm";

import { getDatabase, type Database } from "@/lib/server/db/client";
import { rateLimitBuckets, sessions, staffSessions } from "@/lib/server/db/schema";

/**
 * 过期会话与限流桶不会自动消失，长期只增不减。
 * 每次登录都会新增一行 session；限流桶按 (作用域, 键) upsert 后也不会被删除。
 * 这里每天清一次，保留 3 天缓冲，方便排障时仍能回看刚过期的记录。
 */
const EXPIRED_SESSION_GRACE_MS = 3 * 24 * 60 * 60 * 1_000;

export async function pruneExpiredAuthRows(
  db: Database = getDatabase(),
  input: { now?: Date } = {},
): Promise<{ sessions: number; staffSessions: number; rateLimitBuckets: number }> {
  const now = input.now ?? new Date();
  const sessionCutoff = new Date(now.getTime() - EXPIRED_SESSION_GRACE_MS);

  const [expiredSessions, expiredStaffSessions, expiredBuckets] = await Promise.all([
    db
      .delete(sessions)
      .where(lt(sessions.expiresAt, sessionCutoff))
      .returning({ id: sessions.id }),
    db
      .delete(staffSessions)
      .where(
        and(
          lt(staffSessions.expiresAt, sessionCutoff),
          or(
            isNotNull(staffSessions.revokedAt),
            lt(staffSessions.idleExpiresAt, sessionCutoff),
          ),
        ),
      )
      .returning({ id: staffSessions.id }),
    db
      .delete(rateLimitBuckets)
      .where(lt(rateLimitBuckets.resetAt, sessionCutoff))
      .returning({ key: rateLimitBuckets.key }),
  ]);

  return {
    sessions: expiredSessions.length,
    staffSessions: expiredStaffSessions.length,
    rateLimitBuckets: expiredBuckets.length,
  };
}