import { desc, eq, inArray } from "drizzle-orm";

import { withApi } from "@/lib/server/api-response";
import { requireViewer } from "@/lib/server/auth/session";
import { getDatabase } from "@/lib/server/db/client";
import {
  verificationEvidence,
  verificationRequests,
} from "@/lib/server/db/schema";

export async function GET() {
  return withApi(async () => {
    const viewer = await requireViewer();
    const db = getDatabase();
    const requests = await db
      .select()
      .from(verificationRequests)
      .where(eq(verificationRequests.userId, viewer.user.id))
      .orderBy(desc(verificationRequests.createdAt));
    if (!requests.length) return [];
    const evidence = await db
      .select()
      .from(verificationEvidence)
      .where(
        inArray(
          verificationEvidence.requestId,
          requests.map((item) => item.id),
        ),
      );
    return requests.map((item) => ({
      ...item,
      mediaIds: evidence
        .filter((entry) => entry.requestId === item.id)
        .sort((a, b) => a.position - b.position)
        .map((entry) => entry.mediaId),
    }));
  });
}
