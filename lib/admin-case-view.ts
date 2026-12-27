import { MODERATION_TARGET_TYPES, type ModerationTargetType } from "./moderation";

export type AdminCaseView = {
  status: "open" | "in_review" | "actioned" | "no_violation" | "all";
  targetType: ModerationTargetType | "all";
  assignedTo: string;
  search: string;
  caseId: string;
};
const defaults: AdminCaseView = { status: "open", targetType: "all", assignedTo: "all", search: "", caseId: "" };
const keys = { status: "status", targetType: "targetType", assignedTo: "assignedTo", search: "q", caseId: "case" } as const;
const filterKeys = ["status", "targetType", "assignedTo", "search"] as const;
const uuid = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;

export function readAdminCaseView(params: { get(name: string): string | null }): AdminCaseView {
  const status = params.get("status") ?? "open";
  const targetType = params.get("targetType") ?? "all";
  const assignedTo = params.get("assignedTo") ?? "all";
  const caseId = params.get("case") ?? "";
  return {
    status: ["open", "in_review", "actioned", "no_violation", "all"].includes(status) ? status as AdminCaseView["status"] : "open",
    targetType: targetType === "all" || (MODERATION_TARGET_TYPES as readonly string[]).includes(targetType) ? targetType as AdminCaseView["targetType"] : "all",
    assignedTo: ["all", "me", "unassigned"].includes(assignedTo) ? assignedTo : uuid.test(assignedTo) ? assignedTo.toLowerCase() : "all",
    search: params.get("q") ?? "",
    caseId: uuid.test(caseId) ? caseId.toLowerCase() : "",
  };
}

/** Keep one history entry for the operator's current view, including selection. */
export function updateAdminCaseQuery(previous: URLSearchParams | string, patch: Partial<AdminCaseView>) {
  const params = new URLSearchParams(previous.toString());
  const current = readAdminCaseView(params);
  for (const key of Object.keys(patch) as (keyof AdminCaseView)[]) {
    if (patch[key] !== undefined) params.set(keys[key], patch[key]);
  }
  const next = readAdminCaseView(params);
  if (patch.caseId === undefined && filterKeys.some(key => next[key] !== current[key])) next.caseId = "";
  for (const key of Object.keys(keys) as (keyof AdminCaseView)[]) {
    if (next[key] === defaults[key]) params.delete(keys[key]);
    else params.set(keys[key], next[key]);
  }
  return params;
}
