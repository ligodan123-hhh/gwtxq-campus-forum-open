import { Pressable, ScrollView, StyleSheet, Text } from "react-native";

import type { ContentViewModel } from "@/api/types";
import { colors, fontSize, radius, spacing } from "@/theme/tokens";

export type ProfileContentFilter =
  | "all"
  | "daily"
  | "circle"
  | "market"
  | "services"
  | "lost";

export const PROFILE_CONTENT_FILTERS: { key: ProfileContentFilter; label: string }[] = [
  { key: "all", label: "全部" },
  { key: "daily", label: "动态" },
  { key: "circle", label: "圈子" },
  { key: "market", label: "闲置" },
  { key: "services", label: "服务任务" },
  { key: "lost", label: "失物" },
];

/** Mirrors the web public-profile matchesFilter: client-side classification. */
export function matchesProfileFilter(
  item: ContentViewModel,
  filter: ProfileContentFilter,
): boolean {
  switch (filter) {
    case "all":
      return true;
    case "daily":
      return item.kind === "post" && item.source.type === "hall";
    case "circle":
      return item.kind === "circle" || item.source.type === "circle";
    case "market":
      return item.featureType === "market";
    case "lost":
      return item.featureType === "lost";
    case "services":
      return ["errand", "skills", "buddy"].includes(item.featureType ?? "");
    default:
      return true;
  }
}

export function ProfileContentFilterBar({
  value,
  onChange,
}: {
  value: ProfileContentFilter;
  onChange: (filter: ProfileContentFilter) => void;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.content}
      style={styles.bar}
    >
      {PROFILE_CONTENT_FILTERS.map((filter) => {
        const active = filter.key === value;
        return (
          <Pressable
            key={filter.key}
            onPress={() => onChange(filter.key)}
            style={[styles.chip, active && styles.chipActive]}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
          >
            <Text style={[styles.label, active && styles.labelActive]}>{filter.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  bar: { flexGrow: 0 },
  content: { gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  chip: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm - 1,
    borderRadius: radius.chipBarOuter,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: { backgroundColor: colors.brandSoft, borderColor: colors.brand },
  label: { fontSize: fontSize.footnote, color: colors.textSecondary },
  labelActive: { color: colors.brand, fontWeight: "700" },
});
