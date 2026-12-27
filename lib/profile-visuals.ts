export const PROFILE_COVER_CLASSES: Record<string, string> = {
  mint: "bg-[radial-gradient(circle_at_84%_6%,rgba(153,246,228,.62),transparent_34%),radial-gradient(circle_at_10%_45%,rgba(254,243,199,.42),transparent_30%),linear-gradient(135deg,hsl(var(--primary)/.12),hsl(var(--accent)/.18),hsl(var(--background)))]",
  sky: "bg-[radial-gradient(circle_at_80%_15%,rgba(147,197,253,.55),transparent_35%),radial-gradient(circle_at_20%_50%,rgba(196,181,253,.35),transparent_30%),linear-gradient(135deg,hsl(214_100%_97%),hsl(220_90%_95%),hsl(var(--background)))]",
  sunset: "bg-[radial-gradient(circle_at_75%_20%,rgba(253,186,116,.45),transparent_35%),radial-gradient(circle_at_25%_60%,rgba(252,165,165,.30),transparent_30%),linear-gradient(135deg,hsl(30_100%_97%),hsl(15_80%_95%),hsl(var(--background)))]",
  night: "bg-[radial-gradient(circle_at_80%_10%,rgba(99,102,241,.35),transparent_35%),radial-gradient(circle_at_20%_50%,rgba(139,92,246,.25),transparent_30%),linear-gradient(135deg,hsl(222_47%_12%),hsl(217_33%_18%),hsl(222_47%_12%))]",
};

export function getProfileCoverClass(theme?: string) {
  return PROFILE_COVER_CLASSES[theme ?? "mint"] ?? PROFILE_COVER_CLASSES.mint;
}
