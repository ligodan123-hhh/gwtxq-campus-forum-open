import { and, eq, gt, isNull, or } from "drizzle-orm";

import { getDatabase } from "@/lib/server/db/client";
import { accountDesignations } from "@/lib/server/db/schema";

/**
 * 平台官方账号（account_designations.type = 'platform_official'）是运营方自己维护的账号，
 * 它不应该被「在校生身份认证」挡住：否则会出现「平台官方」和「未认证」两个标签同时出现，
 * 官方账号也不能建圈、报名活动。
 *
 * 这里只做「是否豁免」的判断；数据库里的 campus_access_status 保持真实值，
 * 不把豁免写成一次性的数据修改，避免以后换官方账号又要手动改库。
 */
export async function hasActiveOfficialDesignation(
  userId: string | null | undefined,
): Promise<boolean> {
  if (!userId) return false;
  const [row] = await getDatabase()
    .select({ id: accountDesignations.id })
    .from(accountDesignations)
    .where(
      and(
        eq(accountDesignations.userId, userId),
        eq(accountDesignations.type, "platform_official"),
        eq(accountDesignations.status, "active"),
        or(
          isNull(accountDesignations.endsAt),
          gt(accountDesignations.endsAt, new Date()),
        ),
      ),
    )
    .limit(1);
  return Boolean(row);
}

/** 平台官方账号视为已具备校园访问权限；其他账号仍然只看真实认证状态。 */
export function isCampusAccessGranted(
  user: { campusAccessStatus?: string | null },
  officialAccount?: boolean,
): boolean {
  return officialAccount === true || user.campusAccessStatus === "approved";
}