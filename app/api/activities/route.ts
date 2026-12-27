import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import { requireCommunityMutation, getAnySessionViewer } from "@/lib/server/auth/session";
import {
  ACTIVITY_CATEGORIES,
  ACTIVITY_MODES,
  ACTIVITY_VISIBILITIES,
  createActivity,
  listActivities,
  loadActivityViewerAccess,
  resolveActivityPhase,
} from "@/lib/server/activities";
import { getDatabase } from "@/lib/server/db/client";

const dateField = z.coerce.date();

const createSchema = z.object({
  title: z.string().trim().min(2).max(80),
  summary: z.string().trim().min(1).max(200),
  body: z.string().trim().max(5_000).default(""),
  category: z.enum(ACTIVITY_CATEGORIES).default("other"),
  mode: z.enum(ACTIVITY_MODES).default("offline"),
  locationName: z.string().trim().max(120).default(""),
  locationDetail: z.string().trim().max(200).optional(),
  circleId: z.string().uuid().optional(),
  coverMediaId: z.string().uuid().optional(),
  startAt: dateField,
  endAt: dateField,
  signupOpenAt: dateField,
  signupCloseAt: dateField,
  capacity: z.number().int().positive().max(5_000).nullable().optional(),
  waitlistEnabled: z.boolean().optional(),
  requireVerified: z.boolean().optional(),
  visibility: z.enum(ACTIVITY_VISIBILITIES).optional(),
  submit: z.boolean().optional(),
});

export async function GET(request: Request) {
  return withApi(async () => {
    const search = new URL(request.url).searchParams;
    const viewer = await getAnySessionViewer().catch(() => null);
    const filterParam = search.get("filter") ?? "upcoming";
    const filter =
      filterParam === "mine" || filterParam === "organized"
        ? filterParam
        : "upcoming";
    const categoryParam = search.get("category");
    const category = categoryParam
      ? z.enum(ACTIVITY_CATEGORIES).parse(categoryParam)
      : undefined;
    const cursorParam = search.get("cursor");
    const cursor = cursorParam ? new Date(cursorParam) : null;
    if (cursorParam && Number.isNaN(cursor?.getTime())) {
      throw new ApiError(400, "invalid_cursor", "分页游标无效。");
    }
    const limitParam = Number(search.get("limit") ?? 20);
    const db = getDatabase();
    const access = await loadActivityViewerAccess(db, viewer?.user.id ?? null);
    const { items, nextCursor } = await listActivities(db, {
      access,
      filter,
      category,
      cursor,
      limit: Number.isFinite(limitParam) ? limitParam : 20,
    });
    return {
      items: items.map((item) => ({
        ...item,
        phase: resolveActivityPhase(item, new Date()),
      })),
      nextCursor,
    };
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const viewer = await requireCommunityMutation("activity.publish");
    const body = createSchema.parse(await request.json());
    const created = await createActivity(getDatabase(), {
      ...body,
      organizerUserId: viewer.user.id,
    });
    return { activity: { ...created, phase: resolveActivityPhase(created, new Date()) } };
  });
}