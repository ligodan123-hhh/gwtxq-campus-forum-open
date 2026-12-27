import { withApi } from "@/lib/server/api-response";
import { evaluateBadgesForUser } from "@/lib/server/badge-engine";
import { getDatabase } from "@/lib/server/db/client";
import { users } from "@/lib/server/db/schema";
import { authorizeInternalJob } from "@/lib/server/internal-jobs";

export async function POST(request: Request) {
  return withApi(async () => {
    authorizeInternalJob(request);
    const rows = await getDatabase().select({ id: users.id }).from(users);
    let unlocked = 0;
    for (const user of rows)
      unlocked += (
        await evaluateBadgesForUser(user.id, { allowDowngrade: true })
      ).length;
    return { users: rows.length, unlocked };
  });
}

export const GET = POST;
