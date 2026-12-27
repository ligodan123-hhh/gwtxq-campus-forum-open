import { and, eq, ne } from "drizzle-orm";

import { ApiError } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import {
  conversationMembers,
  conversations,
  notifications,
  posts,
  workflowEvents,
  workflowRecords,
} from "@/lib/server/db/schema";

type Transaction = Parameters<
  Parameters<ReturnType<typeof getDatabase>["transaction"]>[0]
>[0];

function numberValue(value: unknown, fallback: number) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

async function supersedePendingApplications(input: {
  tx: Transaction;
  workflow: typeof workflowRecords.$inferSelect;
  post: typeof posts.$inferSelect;
  actorId: string;
  idempotencyKey: string;
  reason: string;
  notificationTitle: string;
}) {
  const pending = await input.tx
    .select()
    .from(workflowRecords)
    .where(
      and(
        eq(workflowRecords.entityType, input.workflow.entityType),
        eq(workflowRecords.entityId, input.post.id),
        eq(workflowRecords.stage, "request_pending"),
        ne(workflowRecords.id, input.workflow.id),
      ),
    );
  const now = new Date();
  for (const candidate of pending) {
    await input.tx
      .update(workflowRecords)
      .set({
        stage: "rejected",
        status: "cancelled",
        cancelReason: input.reason,
        cancelledAt: now,
        cancelledById: input.actorId,
        version: candidate.version + 1,
        updatedAt: now,
      })
      .where(eq(workflowRecords.id, candidate.id));
    await input.tx.insert(workflowEvents).values({
      workflowId: candidate.id,
      actorId: input.actorId,
      action: "superseded",
      fromStage: candidate.stage,
      toStage: "rejected",
      reason: input.reason,
      idempotencyKey: `${input.idempotencyKey}:superseded:${candidate.id}`,
    });
    if (candidate.participantId) {
      await input.tx
        .insert(notifications)
        .values({
          recipientId: candidate.participantId,
          actorId: input.actorId,
          category: "workflow",
          eventKey: `workflow:superseded:${candidate.id}`,
          entityType: "post",
          entityId: input.post.id,
          title: input.notificationTitle,
          body: input.post.title,
        })
        .onConflictDoNothing();
    }
  }
}

async function ensureBuddyConversation(
  tx: Transaction,
  post: typeof posts.$inferSelect,
  participantId: string,
) {
  let [conversation] = await tx
    .select()
    .from(conversations)
    .where(
      and(
        eq(conversations.contextType, "buddy"),
        eq(conversations.contextId, post.id),
      ),
    )
    .limit(1);
  if (!conversation) {
    [conversation] = await tx
      .insert(conversations)
      .values({
        type: "group",
        title: post.title,
        contextType: "buddy",
        contextId: post.id,
      })
      .onConflictDoNothing()
      .returning();
    if (!conversation) {
      [conversation] = await tx
        .select()
        .from(conversations)
        .where(
          and(
            eq(conversations.contextType, "buddy"),
            eq(conversations.contextId, post.id),
          ),
        )
        .limit(1);
    }
  }
  if (!conversation) {
    throw new ApiError(500, "conversation_failed", "暂时无法创建搭子小队聊天。");
  }
  await tx
    .insert(conversationMembers)
    .values([
      { conversationId: conversation.id, userId: post.authorId },
      { conversationId: conversation.id, userId: participantId },
    ])
    .onConflictDoNothing();
  return conversation.id;
}

/** Must run after the post row has been locked and before the workflow transition. */
export async function acceptCampusRealLifeApplication(input: {
  tx: Transaction;
  workflow: typeof workflowRecords.$inferSelect;
  post: typeof posts.$inferSelect;
  actorId: string;
  idempotencyKey: string;
}) {
  if (!input.workflow.participantId) {
    throw new ApiError(409, "participant_missing", "申请人不存在，无法接受申请。");
  }
  if (input.workflow.entityType === "errand") {
    const [claimed] = await input.tx
      .update(posts)
      .set({ status: "in_progress", updatedAt: new Date() })
      .where(and(eq(posts.id, input.post.id), eq(posts.status, "active")))
      .returning({ id: posts.id });
    if (!claimed) {
      throw new ApiError(409, "already_accepted", "这条互助需求已接受其他同学的响应。");
    }
    await supersedePendingApplications({
      ...input,
      reason: "发起人已接受其他同学的响应",
      notificationTitle: "这条互助需求已接受其他同学的响应",
    });
    return { conversationId: null, postFull: false };
  }

  const targetPeople = Math.max(
    2,
    numberValue(input.post.featureData.targetPeople ?? input.post.featureData.target, 2),
  );
  const joined = await input.tx
    .select({ id: workflowRecords.id })
    .from(workflowRecords)
    .where(
      and(
        eq(workflowRecords.entityType, "buddy"),
        eq(workflowRecords.entityId, input.post.id),
        eq(workflowRecords.stage, "joined"),
      ),
    );
  if (joined.length >= targetPeople - 1 || input.post.status === "full") {
    throw new ApiError(409, "buddy_full", "这个搭子活动刚刚满员了。");
  }
  const conversationId = await ensureBuddyConversation(
    input.tx,
    input.post,
    input.workflow.participantId,
  );
  const postFull = joined.length + 1 >= targetPeople - 1;
  if (postFull) {
    await input.tx
      .update(posts)
      .set({ status: "full", updatedAt: new Date() })
      .where(eq(posts.id, input.post.id));
    await supersedePendingApplications({
      ...input,
      reason: "搭子活动名额已满",
      notificationTitle: "这次搭子活动名额已满",
    });
  }
  return { conversationId, postFull };
}
