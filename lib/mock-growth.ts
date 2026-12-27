import {
  growthSummary,
  type GrowthEventViewModel,
} from "@/lib/identity-recognition";
import { getAllUsers } from "@/lib/mock-data";
import type { MockStoreState } from "@/lib/mock-store";

export function readMockGrowth(state: MockStoreState, userId: string) {
  const events: GrowthEventViewModel[] = [];
  const profile = state.viewerStateByUser[userId]?.profile ?? state.profile;
  const now = new Date().toISOString();
  if (profile.nickname && profile.bio && profile.college && profile.year)
    events.push({
      id: `mock-profile-${userId}`,
      eventKey: `growth:profile-complete:${userId}`,
      type: "profile_complete",
      points: 5,
      description: "完善个人资料",
      sourceType: "profile",
      sourceId: userId,
      occurredAt: now,
      revokedAt: null,
      revokedReason: "",
    });
  if (getAllUsers().find((user) => user.id === userId)?.campusAccessStatus === "approved")
    events.push({
      id: `mock-identity-${userId}`,
      eventKey: `growth:identity:${userId}`,
      type: "identity_verified",
      points: 20,
      description: "完成有效身份认证",
      sourceType: "identity_claim",
      sourceId: userId,
      occurredAt: now,
      revokedAt: null,
      revokedReason: "",
    });
  const firstPost = state.myPosts.find((post) => post.authorId === userId);
  if (firstPost)
    events.push({
      id: `mock-first-post-${userId}`,
      eventKey: `growth:first-post:${userId}`,
      type: "first_post_created",
      points: 5,
      description: "发布第一条内容",
      sourceType: "post",
      sourceId: firstPost.detailId,
      occurredAt: firstPost.createdAtIso ?? now,
      revokedAt: null,
      revokedReason: "",
    });
  for (const event of state.circleContributionEvents.filter(
    (item) => item.userId === userId && !item.revokedAt,
  ))
    events.push({
      id: `mock-circle-${event.id}`,
      eventKey: `growth:circle-contribution:${event.id}`,
      type: "circle_contribution",
      points: event.points,
      description: "完成一次有效圈子贡献",
      sourceType: "circle_contribution",
      sourceId: event.id,
      occurredAt: event.occurredAt,
      revokedAt: null,
      revokedReason: "",
    });
  const workflowCountByDay = new Map<string, number>();
  for (const workflow of state.workflows.filter(
    (item) =>
      item.status === "completed" &&
      (item.ownerId === userId || item.participantId === userId),
  )) {
    const day = workflow.updatedAt.slice(0, 10);
    const used = workflowCountByDay.get(day) ?? 0;
    if (used >= 2) continue;
    workflowCountByDay.set(day, used + 1);
    events.push({
      id: `mock-workflow-${workflow.id}-${userId}`,
      eventKey: `growth:workflow:${workflow.id}:${userId}`,
      type: "workflow_completed",
      points: 10,
      description: "完成一次双方确认的校园协作",
      sourceType: "workflow",
      sourceId: workflow.id,
      occurredAt: workflow.updatedAt,
      revokedAt: null,
      revokedReason: "",
    });
  }
  const score = events.reduce((total, event) => total + event.points, 0);
  return { summary: growthSummary(score, now), events };
}
