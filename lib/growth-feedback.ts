import type { GrowthSummaryViewModel } from "@/lib/identity-recognition";

export type GrowthMutationFeedback = {
  growthDelta: number;
  progressChanges: GrowthSummaryViewModel;
  newlyUnlocked: Array<{
    badgeId: string;
    level: number;
    name: string;
    label: string;
  }>;
  confirmation?: {
    state: "IMMEDIATE" | "PENDING_CONFIRMATION" | "CONFIRMED_CONTRIBUTION";
    action: "publish" | "comment" | "activity" | "workflow";
    message: string;
  };
};

export function growthFeedbackMessage(
  feedback: GrowthMutationFeedback | null | undefined,
) {
  if (!feedback) return "";
  const unlocked = feedback.newlyUnlocked.at(-1);
  if (unlocked) return `解锁徽章：${unlocked.name} · ${unlocked.label}`;
  if (feedback.confirmation?.state === "PENDING_CONFIRMATION")
    return feedback.confirmation.message;
  if (feedback.growthDelta > 0) return `成长值 +${feedback.growthDelta}`;
  if (feedback.confirmation) return feedback.confirmation.message;
  return "";
}
