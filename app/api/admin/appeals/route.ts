import { and, desc, eq, ilike, or } from "drizzle-orm";
import { z } from "zod";

import {
  createAdminListPage,
  parseAdminListPagination,
} from "@/lib/admin-pagination";
import { withApi } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import {
  moderationActions,
  moderationAppeals,
  profiles,
} from "@/lib/server/db/schema";
import { toAppealViewModel } from "@/lib/server/moderation-service";
import { requirePlatformCapability } from "@/lib/server/management-authorization";

const statusSchema = z.enum([
  "submitted",
  "in_review",
  "upheld",
  "adjusted",
  "overturned",
]);

export async function GET(request: Request) {
  return withApi(async () => {
    await requirePlatformCapability("appeal.review");
    const search = new URL(request.url).searchParams;
    const rawStatus = search.get("status");
    const status = rawStatus && rawStatus !== "all" ? statusSchema.parse(rawStatus) : null;
    const query = (search.get("q") ?? "").trim();
    const { limit, offset } = parseAdminListPagination(search);
    const rows = await getDatabase()
      .select({ appeal: moderationAppeals, action: moderationActions, appellant: profiles })
      .from(moderationAppeals)
      .innerJoin(moderationActions, eq(moderationActions.id, moderationAppeals.actionId))
      .innerJoin(profiles, eq(profiles.userId, moderationAppeals.appellantId))
      .where(
        and(
          status ? eq(moderationAppeals.status, status) : undefined,
          query
            ? or(
                ilike(moderationAppeals.statement, `%${query}%`),
                ilike(profiles.nickname, `%${query}%`),
              )
            : undefined,
        ),
      )
      .orderBy(
        desc(moderationAppeals.submittedAt),
        desc(moderationAppeals.id),
      )
      .limit(limit + 1)
      .offset(offset);
    const page = createAdminListPage(rows, offset, limit);
    return {
      items: page.items.map(({ appeal, action, appellant }) => ({
        ...toAppealViewModel(appeal, action),
        appellant: { id: appellant.userId, nickname: appellant.nickname },
      })),
      nextCursor: page.nextCursor,
    };
  });
}
