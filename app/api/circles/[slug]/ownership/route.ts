import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import {
  requireCommunityMutation,
  requireVerifiedAccount,
} from "@/lib/server/auth/session";
import { getServerCircleCreationEligibility } from "@/lib/server/circle-governance";
import { getDatabase } from "@/lib/server/db/client";
import {
  circleMembers,
  circleOwnershipInvitations,
  circleOwnershipTransfers,
  circles,
  conversationMembers,
  conversations,
  notifications,
} from "@/lib/server/db/schema";
import { activeCircleCondition } from "@/lib/server/circle-lifecycle";

const inviteSchema = z.object({ candidateUserIds: z.array(z.string().uuid()).min(1).max(10) });
const responseSchema = z.object({ invitationId: z.string().uuid(), accept: z.boolean() });

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  return withApi(async () => {
    const viewer = await requireVerifiedAccount();
    const { slug } = await params;
    return getDatabase()
      .select({ invitation: circleOwnershipInvitations, transfer: circleOwnershipTransfers })
      .from(circleOwnershipInvitations)
      .innerJoin(circleOwnershipTransfers, eq(circleOwnershipTransfers.id, circleOwnershipInvitations.transferId))
      .innerJoin(circles, eq(circles.id, circleOwnershipTransfers.circleId))
      .where(and(
        eq(circles.slug, slug),
        activeCircleCondition,
        eq(circleOwnershipInvitations.candidateUserId, viewer.user.id),
        eq(circleOwnershipInvitations.status, "pending"),
        eq(circleOwnershipTransfers.status, "pending"),
      ));
  });
}

export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  return withApi(async () => {
    const viewer = await requireCommunityMutation("circle.manage");
    const { slug } = await params;
    const input = inviteSchema.parse(await request.json());
    const db = getDatabase();
    const [circle] = await db.select().from(circles).where(eq(circles.slug, slug)).limit(1);
    if (!circle) throw new ApiError(404, "circle_not_found", "圈子不存在。");
    if (circle.lifecycleStatus !== "active")
      throw new ApiError(409, "circle_archived", "圈子已关闭，不能发起圈主交接。");
    if (circle.ownerId !== viewer.user.id) throw new ApiError(403, "owner_required", "只有圈主可以发起交接。");
    const candidateIds = Array.from(new Set(input.candidateUserIds)).filter((id) => id !== viewer.user.id);
    const members = candidateIds.length
      ? await db.select({ userId: circleMembers.userId }).from(circleMembers).where(and(
          eq(circleMembers.circleId, circle.id),
          inArray(circleMembers.userId, candidateIds),
        ))
      : [];
    const memberIds = new Set(members.map((item) => item.userId));
    const eligibleIds: string[] = [];
    for (const candidateId of candidateIds) {
      if (!memberIds.has(candidateId)) continue;
      const eligibility = await getServerCircleCreationEligibility(candidateId);
      if (eligibility.canCreate) eligibleIds.push(candidateId);
    }
    if (!eligibleIds.length) throw new ApiError(400, "no_eligible_candidates", "所选成员没有可用圈子名额。");

    const result = await db.transaction(async (tx) => {
      const previous = await tx.select({ id: circleOwnershipTransfers.id }).from(circleOwnershipTransfers).where(and(
        eq(circleOwnershipTransfers.circleId, circle.id),
        eq(circleOwnershipTransfers.status, "pending"),
      ));
      if (previous.length) {
        const ids = previous.map((item) => item.id);
        await tx.update(circleOwnershipTransfers).set({ status: "cancelled" }).where(inArray(circleOwnershipTransfers.id, ids));
        await tx.update(circleOwnershipInvitations).set({ status: "cancelled", respondedAt: new Date() }).where(and(
          inArray(circleOwnershipInvitations.transferId, ids),
          eq(circleOwnershipInvitations.status, "pending"),
        ));
      }
      const [transfer] = await tx.insert(circleOwnershipTransfers).values({ circleId: circle.id, fromOwnerId: viewer.user.id }).returning();
      if (!transfer) throw new ApiError(500, "transfer_create_failed", "交接邀请创建失败。");
      const invitations = await tx.insert(circleOwnershipInvitations).values(
        eligibleIds.map((candidateUserId) => ({ transferId: transfer.id, candidateUserId })),
      ).returning();
      await tx.insert(notifications).values(invitations.map((invitation) => ({
        recipientId: invitation.candidateUserId,
        actorId: viewer.user.id,
        category: "system",
        eventKey: `circle-owner-invite:${invitation.id}`,
        entityType: "circle",
        entityId: circle.slug,
        title: "圈主交接邀请",
        body: `邀请你接任「${circle.name}」圈主，请前往圈子详情处理。`,
      }))).onConflictDoNothing();
      return { transfer, invitations };
    });
    return result;
  });
}

export async function PATCH(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  return withApi(async () => {
    const viewer = await requireCommunityMutation("circle.manage");
    const { slug } = await params;
    const input = responseSchema.parse(await request.json());
    const db = getDatabase();
    const [row] = await db.select({ invitation: circleOwnershipInvitations, transfer: circleOwnershipTransfers, circle: circles })
      .from(circleOwnershipInvitations)
      .innerJoin(circleOwnershipTransfers, eq(circleOwnershipTransfers.id, circleOwnershipInvitations.transferId))
      .innerJoin(circles, eq(circles.id, circleOwnershipTransfers.circleId))
      .where(and(eq(circleOwnershipInvitations.id, input.invitationId), eq(circles.slug, slug)))
      .limit(1);
    if (!row || row.invitation.candidateUserId !== viewer.user.id) throw new ApiError(404, "invitation_not_found", "交接邀请不存在。");
    if (row.circle.lifecycleStatus !== "active")
      throw new ApiError(409, "circle_archived", "圈子已关闭，不能继续完成圈主交接。");
    if (row.invitation.status !== "pending" || row.transfer.status !== "pending") throw new ApiError(409, "invitation_closed", "该邀请已处理。");
    if (!input.accept) {
      await db.update(circleOwnershipInvitations).set({ status: "declined", respondedAt: new Date() }).where(eq(circleOwnershipInvitations.id, input.invitationId));
      return { accepted: false };
    }
    const eligibility = await getServerCircleCreationEligibility(viewer.user.id);
    if (!eligibility.canCreate)
      throw new ApiError(403, "circle_owner_ineligible", eligibility.reason);

    await db.transaction(async (tx) => {
      await tx.execute(sql`select id from circle_ownership_transfers where id = ${row.transfer.id} for update`);
      const [locked] = await tx.select().from(circleOwnershipTransfers).where(eq(circleOwnershipTransfers.id, row.transfer.id)).limit(1);
      if (!locked || locked.status !== "pending") throw new ApiError(409, "transfer_already_completed", "已有其他成员完成接任。");
      await tx.update(circles).set({ ownerId: viewer.user.id, updatedAt: new Date() }).where(eq(circles.id, row.circle.id));
      await tx.delete(circleMembers).where(and(eq(circleMembers.circleId, row.circle.id), eq(circleMembers.userId, row.transfer.fromOwnerId)));
      await tx.insert(circleMembers).values({ circleId: row.circle.id, userId: viewer.user.id, role: "owner" }).onConflictDoUpdate({
        target: [circleMembers.circleId, circleMembers.userId],
        set: { role: "owner" },
      });
      const groups = await tx.select({ id: conversations.id }).from(conversations).where(and(eq(conversations.circleId, row.circle.id), eq(conversations.type, "group")));
      for (const group of groups) {
        await tx.delete(conversationMembers).where(and(eq(conversationMembers.conversationId, group.id), eq(conversationMembers.userId, row.transfer.fromOwnerId)));
        await tx.insert(conversationMembers).values({ conversationId: group.id, userId: viewer.user.id }).onConflictDoNothing();
      }
      await tx.update(circleOwnershipTransfers).set({ status: "completed", acceptedById: viewer.user.id, completedAt: new Date() }).where(eq(circleOwnershipTransfers.id, row.transfer.id));
      await tx.update(circleOwnershipInvitations).set({ status: "cancelled", respondedAt: new Date() }).where(and(
        eq(circleOwnershipInvitations.transferId, row.transfer.id),
        eq(circleOwnershipInvitations.status, "pending"),
      ));
      await tx.update(circleOwnershipInvitations).set({ status: "accepted", respondedAt: new Date() }).where(eq(circleOwnershipInvitations.id, input.invitationId));
      await tx.insert(notifications).values({
        recipientId: row.transfer.fromOwnerId,
        actorId: viewer.user.id,
        category: "system",
        eventKey: `circle-owner-complete:${row.transfer.id}`,
        entityType: "circle",
        entityId: row.circle.slug,
        title: "圈主交接已完成",
        body: `${viewer.profile.nickname} 已接任「${row.circle.name}」，你已退出该圈子。`,
      }).onConflictDoNothing();
    });
    return { accepted: true };
  });
}
