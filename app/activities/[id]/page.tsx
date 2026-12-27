import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ActivityDetailPanel, type ActivityDetailProps } from "@/components/activity-detail";
import { ApiError } from "@/lib/server/api-response";
import {
  getActivityDetail,
  listActivitySignups,
  loadActivityViewerAccess,
} from "@/lib/server/activities";
import { requireVerifiedAccountOrRedirect } from "@/lib/server/auth/session";
import { getDatabase } from "@/lib/server/db/client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "活动详情 - 校园同学圈",
};

export default async function ActivityDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const viewer = await requireVerifiedAccountOrRedirect(`/activities/${id}`);
  const db = getDatabase();
  const access = await loadActivityViewerAccess(db, viewer.user.id);

  let detail: Awaited<ReturnType<typeof getActivityDetail>>;
  try {
    detail = await getActivityDetail(db, {
      activityId: id,
      access,
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }

  const roster = detail.canManage
    ? await listActivitySignups(db, {
        activityId: id,
        actorUserId: viewer.user.id,
      })
    : null;

  const props: ActivityDetailProps = {
    activity: {
      id: detail.activity.id,
      title: detail.activity.title,
      summary: detail.activity.summary,
      body: detail.activity.body,
      category: detail.activity.category,
      mode: detail.activity.mode,
      locationName: detail.activity.locationName,
      startAt: detail.activity.startAt.toISOString(),
      endAt: detail.activity.endAt.toISOString(),
      capacity: detail.activity.capacity,
      waitlistEnabled: detail.activity.waitlistEnabled,
      requireVerified: detail.activity.requireVerified,
      status: detail.activity.status,
      cancelReason: detail.activity.cancelReason,
    },
    organizer: detail.organizer
      ? {
          userId: detail.organizer.userId,
          nickname: detail.organizer.nickname,
          handle: detail.organizer.handle,
        }
      : null,
    signupCount: detail.signupCount,
    waitlistCount: detail.waitlistCount,
    viewerSignup: detail.viewerSignup
      ? {
          status: detail.viewerSignup.status,
          waitlistPosition: detail.viewerSignup.waitlistPosition,
          note: detail.viewerSignup.note,
        }
      : null,
    canManage: detail.canManage,
    canSignup: detail.canSignup,
    locationDetail: detail.locationDetail,
    updates: detail.updates.map((update) => ({
      id: update.id,
      kind: update.kind,
      body: update.body,
      createdAt: update.createdAt.toISOString(),
    })),
    phase: detail.phase,
    roster: roster
      ? roster.map((row) => ({
          userId: row.userId,
          status: row.status,
          nickname: row.nickname,
          handle: row.handle,
          waitlistPosition: row.waitlistPosition,
        }))
      : null,
  };

  return <ActivityDetailPanel detail={props} />;
}