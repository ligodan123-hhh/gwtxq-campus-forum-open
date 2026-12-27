import { and, count, eq, gte, isNull, lt, sql, sum } from "drizzle-orm";

import {
  MISSION_DEFINITIONS,
  rewardLabel,
  type MissionDefinition,
  type MissionProgressViewModel,
} from "@/lib/missions";
import { getDatabase, type DatabaseTransaction } from "@/lib/server/db/client";
import {
  growthEvents,
  missionDefinitions,
  notifications,
  rewardGrants,
  userMissionProgress,
} from "@/lib/server/db/schema";
import { timestampParam } from "@/lib/server/db/sql-params";
import { isPlatformFeatureEnabled } from "@/lib/server/feature-flags";
import { campusWeekRange } from "@/lib/campus-time";

function missionPeriod(definition: MissionDefinition, now: Date) {
  if (definition.cadence === "one_time")
    return { key: "lifetime", start: null, end: null };
  const period = campusWeekRange(now);
  return {
    key: period.key,
    start: period.start,
    end: period.end,
  };
}

async function metricProgress(
  userId: string,
  definition: MissionDefinition,
  now: Date,
  db: DatabaseTransaction,
) {
  const period = missionPeriod(definition, now);
  const filters = [
    eq(growthEvents.userId, userId),
    eq(growthEvents.type, definition.metricType),
    isNull(growthEvents.revokedAt),
    period.start ? gte(growthEvents.occurredAt, period.start) : undefined,
    period.end ? lt(growthEvents.occurredAt, period.end) : undefined,
  ];
  if (definition.metricType === "circle_contribution") {
    const [row] = await db
      .select({ value: sum(growthEvents.points) })
      .from(growthEvents)
      .where(and(...filters));
    return Number(row?.value ?? 0);
  }
  const [row] = await db
    .select({ value: count() })
    .from(growthEvents)
    .where(and(...filters));
  return Number(row?.value ?? 0);
}

export async function syncMissionDefinitions() {
  const db = getDatabase();
  await db
    .insert(missionDefinitions)
    .values(
      MISSION_DEFINITIONS.map((definition) => ({
        code: definition.code,
        title: definition.title,
        description: definition.description,
        cadence: definition.cadence,
        metricType: definition.metricType,
        target: definition.target,
        rewardKey: definition.rewardKey,
      })),
    )
    .onConflictDoUpdate({
      target: missionDefinitions.code,
      set: {
        title: sql`excluded.title`,
        description: sql`excluded.description`,
        cadence: sql`excluded.cadence`,
        metricType: sql`excluded.metric_type`,
        rewardKey: sql`excluded.reward_key`,
        updatedAt: new Date(),
      },
    });
}

export async function syncUserMissions(
  userId: string,
  now = new Date(),
): Promise<MissionProgressViewModel[]> {
  if (!(await isPlatformFeatureEnabled("missions"))) return [];
  await syncMissionDefinitions();
  const db = getDatabase();
  const rewardsEnabled = await isPlatformFeatureEnabled("badgeRewards");
  return db.transaction(async (tx) => {
    // A delayed evaluation must not overwrite a newer revocation or reward.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('mission-reconcile'), hashtext(${userId}))`);
    return syncUserMissionsInTransaction(tx, userId, now, rewardsEnabled);
  });
}

async function syncUserMissionsInTransaction(
  tx: DatabaseTransaction,
  userId: string,
  now: Date,
  rewardsEnabled: boolean,
): Promise<MissionProgressViewModel[]> {
  const results: MissionProgressViewModel[] = [];
  for (const definition of MISSION_DEFINITIONS) {
    const period = missionPeriod(definition, now);
    const progress = await metricProgress(userId, definition, now, tx);
    const completed = progress >= definition.target;
    const [saved] = await tx
      .insert(userMissionProgress)
      .values({
        userId,
        missionCode: definition.code,
        periodKey: period.key,
        progress,
        target: definition.target,
        status: completed ? "completed" : "active",
        completedAt: completed ? now : null,
      })
      .onConflictDoUpdate({
        target: [
          userMissionProgress.userId,
          userMissionProgress.missionCode,
          userMissionProgress.periodKey,
        ],
        set: {
          progress,
          target: definition.target,
          status: completed ? "completed" : "active",
          completedAt: completed
            ? sql`coalesce(
                ${userMissionProgress.completedAt},
                ${timestampParam(now, userMissionProgress.completedAt)}
              )`
            : null,
          updatedAt: now,
        },
      })
      .returning();
    let granted = false;
    if (definition.rewardKey) {
      const eventKey = `mission-reward:${userId}:${definition.code}:${period.key}`;
      if (completed && rewardsEnabled) {
        const [grant] = await tx
          .insert(rewardGrants)
          .values({
            userId,
            rewardKey: definition.rewardKey,
            sourceType: "mission",
            sourceId: `${definition.code}:${period.key}`,
            eventKey,
            metadata: {
              missionCode: definition.code,
              periodKey: period.key,
            },
          })
          .onConflictDoUpdate({
            target: rewardGrants.eventKey,
            set: { status: "active", revokedAt: null },
          })
          .returning();
        if (grant) {
          await tx
            .insert(notifications)
            .values({
              recipientId: userId,
              category: "system",
              eventKey,
              entityType: "mission",
              entityId: definition.code,
              title: `成长目标已完成：${definition.title}`,
              body: `已记录${rewardLabel(definition.rewardKey)}。奖励不包含身份认证或管理权限。`,
            })
            .onConflictDoNothing();
        }
        granted = Boolean(grant);
      } else if (!completed) {
        await tx
          .update(rewardGrants)
          .set({ status: "revoked", revokedAt: now })
          .where(
            and(
              eq(rewardGrants.eventKey, eventKey),
              eq(rewardGrants.status, "active"),
            ),
          );
      } else {
        const [existing] = await tx
          .select({ id: rewardGrants.id })
          .from(rewardGrants)
          .where(
            and(
              eq(rewardGrants.eventKey, eventKey),
              eq(rewardGrants.status, "active"),
            ),
          )
          .limit(1);
        granted = Boolean(existing);
      }
    }
    results.push({
      code: definition.code,
      title: definition.title,
      description: definition.description,
      cadence: definition.cadence,
      periodKey: period.key,
      progress,
      target: definition.target,
      percent: Math.min(
        100,
        Math.round((progress / Math.max(1, definition.target)) * 100),
      ),
      status: completed ? "completed" : "active",
      completedAt: saved?.completedAt?.toISOString() ?? null,
      reward: definition.rewardKey
        ? {
            key: definition.rewardKey,
            label: rewardLabel(definition.rewardKey),
            granted,
          }
        : null,
    });
  }
  return results;
}
