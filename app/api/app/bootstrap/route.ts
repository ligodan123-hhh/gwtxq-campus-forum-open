import { and, asc, eq, isNull } from "drizzle-orm";

import type { AppBootstrapViewModel } from "@/lib/app-bootstrap";
import { emptyUnreadSummary } from "@/lib/app-bootstrap";
import { getCampusCapabilities } from "@/lib/campus-capabilities";
import { withApi } from "@/lib/server/api-response";
import { getSessionViewer } from "@/lib/server/auth/session";
import { getServerUnreadSummary } from "@/lib/server/data/unread";
import { visibleNotificationCondition } from "@/lib/server/data/notification-visibility";
import { getPlatformFeatureRollouts } from "@/lib/server/feature-flags";
import { listActiveAnnouncements } from "@/lib/server/announcements";
import { getCurrentPlatformPoliciesForUser } from "@/lib/server/platform-policies";
import { resolveNotificationTarget } from "@/lib/notification-target";
import { getDatabase } from "@/lib/server/db/client";
import {
  mediaAssets,
  notifications,
  profiles,
  userPreferences,
} from "@/lib/server/db/schema";

export async function GET() {
  return withApi(async (timing): Promise<AppBootstrapViewModel> => {
    const [viewer, features] = await timing.measure("auth", () =>
      Promise.all([getSessionViewer(), getPlatformFeatureRollouts()]),
    );
    if (!viewer) {
      return {
        authenticated: false,
        viewer: null,
        capabilities: null,
        features,
        preferences: {
          feedLayout: "comfortable",
          theme: "sunrise",
          privacy: {},
          mutedSources: [],
          mutedTypes: [],
        },
        unread: emptyUnreadSummary,
        announcements: { items: [] },
        policies: { policy: null, acknowledged: true, policies: [] },
        importantPresentation: { item: null },
      };
    }

    const db = getDatabase();
    const [
      profileRuntime,
      unread,
      activeAnnouncements,
      policyItems,
      importantNotification,
    ] = await timing.measure(
      "bootstrap",
      () =>
        Promise.all([
          db
            .select({
              avatarUrl: mediaAssets.publicUrl,
              feedLayout: userPreferences.feedLayout,
              theme: userPreferences.theme,
              privacy: userPreferences.privacy,
              mutedSources: userPreferences.mutedSources,
              mutedTypes: userPreferences.mutedTypes,
            })
            .from(profiles)
            .leftJoin(
              userPreferences,
              eq(userPreferences.userId, profiles.userId),
            )
            .leftJoin(mediaAssets, eq(mediaAssets.id, profiles.avatarMediaId))
            .where(eq(profiles.userId, viewer.user.id))
            .limit(1)
            .then((rows) => rows[0] ?? null),
          getServerUnreadSummary(viewer.user.id),
          listActiveAnnouncements({
            userId: viewer.user.id,
            verified: viewer.user.campusAccessStatus === "approved",
          }),
          getCurrentPlatformPoliciesForUser(viewer.user.id),
          db
            .select()
            .from(notifications)
            .where(
              and(
                eq(notifications.recipientId, viewer.user.id),
                eq(notifications.presentation, "important"),
                isNull(notifications.presentedAt),
                visibleNotificationCondition,
              ),
            )
            .orderBy(asc(notifications.createdAt))
            .limit(1)
            .then((rows) => rows[0] ?? null),
        ]),
    );
    const communityGuidelines = policyItems.find(
      (item) => item.policyKey === "community_guidelines",
    ) ?? { policy: null, acknowledged: true };

    return {
      authenticated: true,
      viewer: {
        id: viewer.user.id,
        email: viewer.user.email,
        handle: viewer.user.handle,
        nickname: viewer.profile.nickname,
        initials: viewer.profile.initials,
        avatarMediaId: viewer.profile.avatarMediaId,
        avatarUrl: profileRuntime?.avatarUrl ?? null,
        emailVerified: viewer.user.emailVerified,
        campusEmailVerified: viewer.user.campusEmailVerified,
        campusAccessStatus: viewer.user.campusAccessStatus,
      },
      capabilities: getCampusCapabilities(viewer.user),
      features,
      preferences: {
        feedLayout: profileRuntime?.feedLayout ?? "comfortable",
        theme: profileRuntime?.theme ?? "sunrise",
        privacy: profileRuntime?.privacy ?? {},
        mutedSources: profileRuntime?.mutedSources ?? [],
        mutedTypes: profileRuntime?.mutedTypes ?? [],
      },
      unread,
      announcements: { items: activeAnnouncements },
      policies: {
        policy: communityGuidelines.policy
          ? {
              id: communityGuidelines.policy.id,
              version: communityGuidelines.policy.version,
              title: communityGuidelines.policy.title,
              summary: communityGuidelines.policy.summary,
              requiresAcknowledgement:
                communityGuidelines.policy.requiresAcknowledgement,
              publishedAt:
                communityGuidelines.policy.publishedAt?.toISOString() ?? null,
            }
          : null,
        acknowledged: communityGuidelines.acknowledged,
        policies: policyItems.flatMap((item) =>
          item.policy
            ? [
                {
                  policyKey: item.policyKey,
                  id: item.policy.id,
                  version: item.policy.version,
                  title: item.policy.title,
                  summary: item.policy.summary,
                  requiresAcknowledgement:
                    item.policy.requiresAcknowledgement,
                  acknowledged: item.acknowledged,
                  publishedAt: item.policy.publishedAt?.toISOString() ?? null,
                },
              ]
            : [],
        ),
      },
      importantPresentation: {
        item: importantNotification
          ? {
              id: importantNotification.id,
              title: importantNotification.title,
              body: importantNotification.body,
              createdAt: importantNotification.createdAt.toISOString(),
              target: resolveNotificationTarget(
                importantNotification.entityType,
                importantNotification.entityId,
                importantNotification.category,
              ),
            }
          : null,
      },
    };
  });
}
