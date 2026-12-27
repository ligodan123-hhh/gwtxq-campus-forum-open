import type { WorkflowActionName, WorkflowType } from "../../../lib/workflow-state-machine";

export function buildWorkflowActionRequest(item: { id: string; viewer: { availableActions: string[] } }, action: WorkflowActionName, reason?: string) {
  if (!item.viewer.availableActions.includes(action)) throw new Error("当前已无法执行此操作，请刷新记录。");
  const trimmed = reason?.trim();
  if ((action === "cancel" || action === "leave") && !trimmed) throw new Error("请填写原因。");
  return { id: item.id, action, ...(trimmed ? { reason: trimmed } : {}) };
}
export function getWorkflowVerification(item: { ownerId: string; participantId: string | null; entityType: string; details: { verification?: string } }, viewerId?: string): string | null {
  if (item.entityType !== "lost" || !viewerId || ![item.ownerId, item.participantId].includes(viewerId)) return null;
  return item.details.verification?.trim() || null;
}

type WorkflowPost = { contentId: string; featureType?: string; status?: string; isOwn?: boolean; featureData?: Record<string, unknown> | null };
export async function loadWorkflowPages<T>(page: (cursor?: string) => Promise<{ items: T[]; nextCursor: string | null }>): Promise<{ items: T[] }> {
  const items: T[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined;
  do {
    const result = await page(cursor);
    items.push(...result.items);
    if (!result.nextCursor) break;
    if (seen.has(result.nextCursor)) throw new Error("协作记录分页异常，请重试。");
    seen.add(result.nextCursor);
    cursor = result.nextCursor;
  } while (cursor);
  return { items };
}
export function missionRewardGranted(mission: { status: string; reward?: { granted?: boolean } }): boolean { return mission.reward?.granted === true; }
export function workflowCreateAvailability(post: WorkflowPost, canInteract: boolean, workflows: Array<{ status: string }>): string | null {
  if (!canInteract) return "请登录并完成账号邮箱验证后参与协作。";
  if (post.isOwn) return "查看同学的申请，按当前可用操作处理协作。";
  if (post.status !== "active") return "这条内容当前不能发起新的协作。";
  if (workflows.some(item => !["completed", "cancelled"].includes(item.status))) return "你已有进行中的协作，请查看下方记录。";
  const deadline = post.featureData?.expiresAt || post.featureData?.deadline;
  if (typeof deadline === "string" && Date.parse(deadline) <= Date.now()) return "这条内容已过期。";
  return null;
}
export function mergePostWorkflows<T extends { id: string; post: { id: string } }>(postId: string, active: T | null, items: T[]): T[] {
  const records = new Map<string, T>();
  for (const item of items) if (item.post.id === postId) records.set(item.id, item);
  if (active?.post.id === postId) records.set(active.id, active);
  return [...records.values()];
}
export type WorkflowDetails = { preferredTime?: string; note?: string; lostKind?: "claim" | "clue"; verification?: string };
export function buildCircleArchiveInput(reason: string, idempotencyKey: string) {
  if (reason.trim().length < 4) throw new Error("请填写至少 4 个字的关闭原因。");
  return { action: "archive" as const, reason: reason.trim(), idempotencyKey };
}
export function buildWorkflowDetails(type: WorkflowType, details: WorkflowDetails): WorkflowDetails {
  const preferredTime = details.preferredTime?.trim();
  const note = details.note?.trim();
  const verification = details.verification?.trim();
  if (type === "skills" && !preferredTime) throw new Error("请填写期望服务时间。");
  if (type === "lost" && (!verification || verification.length < 4)) throw new Error("请补充至少 4 个字的核对信息。");
  return {
    ...(preferredTime ? { preferredTime } : {}),
    ...(note ? { note } : {}),
    ...(type === "lost" ? { verification, lostKind: details.lostKind ?? "clue" } : {}),
  };
}
export async function executeWorkflowRequest(request: () => Promise<unknown>, refresh: () => Promise<unknown>): Promise<{ id: string }> {
  try {
    const result = await request();
    if (!result || typeof result !== "object" || !("id" in result) || typeof result.id !== "string" || !result.id) {
      throw new Error("未收到服务端确认，请刷新协作记录后重试。");
    }
    return { id: result.id };
  } finally {
    await refresh();
  }
}
