export type WorkflowType = "market" | "errand" | "skills" | "buddy" | "lost";
export type WorkflowStatus =
  | "pending"
  | "active"
  | "awaiting_confirmation"
  | "completed"
  | "cancelled";
export type WorkflowRole = "owner" | "participant";
export type LostWorkflowKind = "claim" | "clue";

export type WorkflowStage =
  | "intent_pending"
  | "reserved"
  | "handoff_pending"
  | "accepted"
  | "completion_submitted"
  | "request_pending"
  | "scheduled"
  | "joined"
  | "confirmation_pending"
  | "submitted"
  | "completed"
  | "cancelled"
  | "rejected"
  | "declined"
  | "legacy";

export type WorkflowActionName =
  | "accept"
  | "reject"
  | "handoff"
  | "submit_completion"
  | "confirm"
  | "confirm_clue"
  | "end"
  | "decline"
  | "leave"
  | "cancel";

export type WorkflowTransitionInput = {
  type: WorkflowType;
  stage: WorkflowStage;
  role: WorkflowRole;
  action: WorkflowActionName;
  lostKind?: LostWorkflowKind;
};

export type WorkflowTransition = {
  nextStage: WorkflowStage;
  nextStatus: WorkflowStatus;
};

export const WORKFLOW_STAGE_LABELS: Record<WorkflowType, string[]> = {
  market: ["购买意向", "卖家预留", "线下交付", "买家确认"],
  errand: ["响应申请", "进行中", "提交完成", "发布者确认"],
  skills: ["提交预约", "确认安排", "提供服务", "预约者确认"],
  buddy: ["加入申请", "小队沟通", "活动结束", "成员确认"],
  lost: ["提交信息", "发布者采纳", "核对或交接", "完成互助"],
};

const stageIndexByType: Record<WorkflowType, Partial<Record<WorkflowStage, number>>> = {
  market: { intent_pending: 0, reserved: 1, handoff_pending: 2, completed: 3 },
  errand: { request_pending: 0, accepted: 1, completion_submitted: 2, completed: 3 },
  skills: { request_pending: 0, scheduled: 1, completion_submitted: 2, completed: 3 },
  buddy: { request_pending: 0, joined: 1, confirmation_pending: 2, completed: 3 },
  lost: { submitted: 0, accepted: 1, handoff_pending: 2, completed: 3 },
};

export function workflowStageIndex(type: WorkflowType, stage: WorkflowStage) {
  if (["cancelled", "rejected", "declined"].includes(stage)) return 3;
  return stageIndexByType[type][stage] ?? 0;
}

export function workflowStageStatus(stage: WorkflowStage): WorkflowStatus {
  if (["intent_pending", "request_pending", "submitted"].includes(stage)) return "pending";
  if (["handoff_pending", "completion_submitted", "confirmation_pending"].includes(stage)) {
    return "awaiting_confirmation";
  }
  if (stage === "completed") return "completed";
  if (["cancelled", "rejected", "declined"].includes(stage)) return "cancelled";
  return "active";
}

function allowed(
  input: WorkflowTransitionInput,
  expected: Partial<WorkflowTransitionInput>,
) {
  return Object.entries(expected).every(
    ([key, value]) => input[key as keyof WorkflowTransitionInput] === value,
  );
}

export function resolveWorkflowTransition(
  input: WorkflowTransitionInput,
): WorkflowTransition | null {
  const terminal = (nextStage: WorkflowStage): WorkflowTransition => ({
    nextStage,
    nextStatus: workflowStageStatus(nextStage),
  });

  if (input.type === "market") {
    if (allowed(input, { stage: "intent_pending", role: "owner", action: "accept" })) return terminal("reserved");
    if (allowed(input, { stage: "intent_pending", role: "owner", action: "reject" })) return terminal("rejected");
    if (allowed(input, { stage: "intent_pending", role: "participant", action: "cancel" })) return terminal("cancelled");
    if (allowed(input, { stage: "reserved", role: "owner", action: "handoff" })) return terminal("handoff_pending");
    if (input.stage === "reserved" && input.action === "cancel") return terminal("cancelled");
    if (allowed(input, { stage: "handoff_pending", role: "participant", action: "confirm" })) return terminal("completed");
  }

  if (input.type === "errand") {
    if (allowed(input, { stage: "request_pending", role: "owner", action: "accept" })) return terminal("accepted");
    if (allowed(input, { stage: "request_pending", role: "owner", action: "reject" })) return terminal("rejected");
    if (allowed(input, { stage: "request_pending", role: "participant", action: "cancel" })) return terminal("cancelled");
    if (allowed(input, { stage: "accepted", role: "participant", action: "submit_completion" })) return terminal("completion_submitted");
    if (input.stage === "accepted" && input.action === "cancel") return terminal("cancelled");
    if (allowed(input, { stage: "completion_submitted", role: "owner", action: "confirm" })) return terminal("completed");
  }

  if (input.type === "skills") {
    if (allowed(input, { stage: "request_pending", role: "owner", action: "accept" })) return terminal("scheduled");
    if (allowed(input, { stage: "request_pending", role: "owner", action: "reject" })) return terminal("rejected");
    if (allowed(input, { stage: "request_pending", role: "participant", action: "cancel" })) return terminal("cancelled");
    if (allowed(input, { stage: "scheduled", role: "owner", action: "submit_completion" })) return terminal("completion_submitted");
    if (input.stage === "scheduled" && input.action === "cancel") return terminal("cancelled");
    if (allowed(input, { stage: "completion_submitted", role: "participant", action: "confirm" })) return terminal("completed");
  }

  if (input.type === "buddy") {
    if (allowed(input, { stage: "request_pending", role: "owner", action: "accept" })) return terminal("joined");
    if (allowed(input, { stage: "request_pending", role: "owner", action: "reject" })) return terminal("rejected");
    if (allowed(input, { stage: "request_pending", role: "participant", action: "cancel" })) return terminal("cancelled");
    if (allowed(input, { stage: "joined", role: "owner", action: "end" })) return terminal("confirmation_pending");
    if (allowed(input, { stage: "joined", role: "owner", action: "cancel" })) return terminal("cancelled");
    if (allowed(input, { stage: "joined", role: "participant", action: "leave" })) return terminal("cancelled");
    if (allowed(input, { stage: "confirmation_pending", role: "participant", action: "confirm" })) return terminal("completed");
    if (allowed(input, { stage: "confirmation_pending", role: "participant", action: "decline" })) return terminal("declined");
  }

  if (input.type === "lost") {
    if (allowed(input, { stage: "submitted", role: "owner", action: "accept" })) return terminal("accepted");
    if (allowed(input, { stage: "submitted", role: "owner", action: "reject" })) return terminal("rejected");
    if (allowed(input, { stage: "submitted", role: "participant", action: "cancel" })) return terminal("cancelled");
    if (input.stage === "accepted" && input.action === "cancel") return terminal("cancelled");
    if (allowed(input, { stage: "accepted", role: "owner", action: "handoff", lostKind: "claim" })) return terminal("handoff_pending");
    if (allowed(input, { stage: "accepted", role: "owner", action: "confirm_clue", lostKind: "clue" })) return terminal("completed");
    if (allowed(input, { stage: "handoff_pending", role: "participant", action: "confirm", lostKind: "claim" })) return terminal("completed");
  }

  return null;
}

export function getAvailableWorkflowActions(input: {
  type: WorkflowType;
  stage: WorkflowStage;
  role: WorkflowRole;
  lostKind?: LostWorkflowKind;
}) {
  const actions: WorkflowActionName[] = [
    "accept",
    "reject",
    "handoff",
    "submit_completion",
    "confirm",
    "confirm_clue",
    "end",
    "decline",
    "leave",
    "cancel",
  ];
  return actions.filter((action) =>
    Boolean(resolveWorkflowTransition({ ...input, action })),
  );
}

export function isTerminalWorkflowStage(stage: WorkflowStage) {
  return ["completed", "cancelled", "rejected", "declined"].includes(stage);
}
