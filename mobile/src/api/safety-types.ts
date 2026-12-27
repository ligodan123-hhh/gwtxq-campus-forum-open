import type { EffectiveRestrictionSummary, ModerationActionViewModel } from "../../../lib/moderation";

export type { AppealViewModel, ModerationActionViewModel } from "../../../lib/moderation";
export type { ReportRecordViewModel } from "../../../lib/reports";
export type SafetyTab = "status" | "reports" | "appeals";
export type ModerationSummary = {
  effective: EffectiveRestrictionSummary;
  history: ModerationActionViewModel[];
};
export type AppealInput = { actionId: string; statement: string; idempotencyKey: string };
