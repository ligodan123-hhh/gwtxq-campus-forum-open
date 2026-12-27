import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import { getAnySessionViewer, requireCommunityMutation } from "@/lib/server/auth/session";
import {
  ACTIVITY_CATEGORIES,
  ACTIVITY_MODES,
  ACTIVITY_VISIBILITIES,
  cancelActivity,
  completeActivity,
  getActivityDetail,
  loadActivityViewerAccess,
  resolveActivityPhase,
  updateActivity,
} from "@/lib/server/activities";
import { requirePlatformCapability } from "@/lib/server/management-authorization";
import { getDatabase } from "@/lib/server/db/client";

const dateField = z.coerce.date();

const patchSchema = z.object({
  title: z.string().trim().min(2).max(80).optional(),
  summary: z.string().trim().min(1).max(200).optional(),
  body: z.string().trim().max(5_000).optional(),
  category: z.enum(ACTIVITY_CATEGORIES).optional(),
  mode: z.enum(ACTIVITY_MODES).optional(),
  locationName: z.string().trim().max(120).optional(),
  locationDetail: z.string().trim().max(200).nullable().optional(),
  circleId: z.string().uuid().nullable().optional(),
  coverMediaId: z.string().uuid().nullable().optional(),
  startAt: dateField.optional(),
  endAt: dateField.optional(),
  signupOpenAt: dateField.optional(),
  signupCloseAt: dateField.optional(),
  capacity: z.number().int().positive().max(5_000).nullable().optional(),
  waitlistEnabled: z.boolean().optional(),
  requireVerified: z.boolean().optional(),
  visibility: z.enum(ACTIVITY_VISIBILITIES).optional(),
  submit: z.boolean().optional(),
});

type Params = { params: Promise<{ id: string }> };

async function readStaff(): Promise<boolean> {
  try {
    await requirePlatformCapability("report.read");
    return true;
  } catch {
    return false;
  }
}

export async function GET(request: Request, { params }: Params) {
  return withApi(async () => {
    const { id } = await params;
    const viewer = await getAnySessionViewer().catch(() => null);
    const isStaff = await readStaff();
    const db = getDatabase();
    const access = await loadActivityViewerAccess(db, viewer?.user.id ?? null, isStaff);
    const detail = await getActivityDetail(db, {
      activityId: id,
      access,
    });
    return {
      ...detail,
      phase: resolveActivityPhase(detail.activity, new Date()),
    };
  });
}

export async function PATCH(request: Request, { params }: Params) {
  return withApi(async () => {
    const { id } = await params;
    const viewer = await requireCommunityMutation("activity.publish");
    const patch = patchSchema.parse(await request.json());
    const updated = await updateActivity(getDatabase(), {
      activityId: id,
      organizerUserId: viewer.user.id,
      patch,
      submit: patch.submit,
    });
    return { activity: { ...updated, phase: resolveActivityPhase(updated, new Date()) } };
  });
}

export async function DELETE(request: Request, { params }: Params) {
  return withApi(async () => {
    const { id } = await params;
    const viewer = await requireCommunityMutation("activity.publish");
    const payload = z
      .object({ reason: z.string().trim().min(1).max(200) })
      .parse(await request.json().catch(() => ({})));
    const updated = await cancelActivity(getDatabase(), {
      activityId: id,
      actorUserId: viewer.user.id,
      reason: payload.reason,
    });
    return { activity: { ...updated, phase: resolveActivityPhase(updated, new Date()) } };
  });
}

export async function POST(request: Request, { params }: Params) {
  return withApi(async () => {
    const { id } = await params;
    const viewer = await requireCommunityMutation("activity.publish");
    const url = new URL(request.url);
    if (url.searchParams.get("action") !== "complete") {
      throw new ApiError(400, "unknown_action", "不支持的操作。");
    }
    const updated = await completeActivity(getDatabase(), {
      activityId: id,
      actorUserId: viewer.user.id,
    });
    return { activity: { ...updated, phase: resolveActivityPhase(updated, new Date()) } };
  });
}