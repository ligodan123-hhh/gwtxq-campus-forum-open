import type { QueryClient } from "@tanstack/react-query";

import {
  growthFeedbackMessage,
  type GrowthMutationFeedback,
} from "@/lib/growth-feedback";

export function applyGrowthMutationFeedback(
  queryClient: QueryClient,
  feedback: GrowthMutationFeedback | null | undefined,
) {
  if (!feedback) return "";
  queryClient.setQueryData<Record<string, unknown>>(
    ["me", "growth"],
    (current) => ({
      ...(current ?? {}),
      summary: feedback.progressChanges,
    }),
  );
  void queryClient.invalidateQueries({ queryKey: ["me", "growth"] });
  void queryClient.invalidateQueries({ queryKey: ["me", "badges"] });
  void queryClient.invalidateQueries({ queryKey: ["profile"] });
  const unlocked = feedback.newlyUnlocked.at(-1);
  if (unlocked && typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("gdufs:growth-toast", {
        detail: {
          title: `解锁徽章：${unlocked.name}`,
          description: `${unlocked.label}阶段已记录到你的成长档案`,
        },
      }),
    );
  }
  return growthFeedbackMessage(feedback);
}
