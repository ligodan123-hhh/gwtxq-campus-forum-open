import { z } from "zod";

import { withApi } from "@/lib/server/api-response";
import { requireCommunityMutation } from "@/lib/server/auth/session";
import {
  cancelSignup,
  resolveActivityPhase,
  signupForActivity,
} from "@/lib/server/activities";
import { getDatabase } from "@/lib/server/db/client";
import { activities } from "@/lib/server/db/schema";
import { eq } from "drizzle-orm";

const signupSchema = z.object({
  note: z.string().trim().max(200).optional(),
  idempotencyKey: z.string().trim().max(120).optional(),
});

type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Params) {
  return withApi(async () => {
    const { id } = await params;
    const viewer = await requireCommunityMutation("activity.signup");
    const payload = signupSchema.parse(await request.json().catch(() => ({})));
    const db = getDatabase();
    const result = await signupForActivity(db, {
      activityId: id,
      userId: viewer.user.id,
      note: payload.note,
      idempotencyKey: payload.idempotencyKey,
    });
    const [activity] = await db
      .select()
      .from(activities)
      .where(eq(activities.id, id))
      .limit(1);
    return {
      signup: result.signup,
      promoted: result.promoted,
      phase: activity ? resolveActivityPhase(activity, new Date()) : null,
    };
  });
}

export async function DELETE(request: Request, { params }: Params) {
  return withApi(async () => {
    const { id } = await params;
    const viewer = await requireCommunityMutation("activity.signup");
    const result = await cancelSignup(getDatabase(), {
      activityId: id,
      userId: viewer.user.id,
    });
    return {
      signup: result.signup,
      promoted: result.promoted,
    };
  });
}