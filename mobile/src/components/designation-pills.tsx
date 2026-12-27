import { StyleSheet, Text, View } from "react-native";

import { AppIcon } from "@/components/AppIcon";
import { useColors } from "@/theme/ThemeContext";
import { fontSize, lineHeight, radius } from "@/theme/tokens";

import type { AccountDesignationType } from "@/api/types";

/**
 * 账号身份标识（平台官方 / 认证创作者 / 校园机构认证）。
 * Web 端在 `components/designation-mark.tsx` 用同一套文案与优先级：
 * 平台官方＝品牌色实心 + 盾形勾 + 白字，其余＝浅底描边，形状统一为胶囊。
 */
export const DESIGNATION_LABELS: Record<AccountDesignationType, string> = {
  platform_official: "平台官方",
  verified_creator: "认证创作者",
  campus_institution: "校园机构认证",
};

const ORDER: AccountDesignationType[] = [
  "platform_official",
  "verified_creator",
  "campus_institution",
];

export function DesignationPills({
  designations,
  size = "normal",
}: {
  designations?: (AccountDesignationType | string)[] | null;
  size?: "normal" | "small";
}) {
  const colors = useColors();
  const active = ORDER.filter((type) => (designations ?? []).includes(type));
  if (active.length === 0) return null;
  const compact = size === "small";
  return (
    <View style={styles.row}>
      {active.map((type) => {
        const official = type === "platform_official";
        return (
          <View
            key={type}
            accessibilityLabel={DESIGNATION_LABELS[type]}
            style={[
              styles.pill,
              {
                paddingHorizontal: compact ? 6 : 7,
                paddingVertical: compact ? 2 : 3,
                backgroundColor: official ? colors.brand : colors.brandSoft,
                borderWidth: official ? 0 : StyleSheet.hairlineWidth,
                borderColor: colors.brand,
                gap: compact ? 2 : 3,
              },
            ]}
          >
            {official ? (
              <AppIcon name="shield-checkmark" size={compact ? 9 : 10} color="#ffffff" />
            ) : null}
            <Text
              numberOfLines={1}
              style={[
                styles.label,
                {
                  fontSize: compact ? 9 : fontSize.badge,
                  lineHeight: compact ? 12 : lineHeight.badge,
                  color: official ? "#ffffff" : colors.brand,
                },
              ]}
            >
              {DESIGNATION_LABELS[type]}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: 4 },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: radius.pill,
  },
  label: { fontWeight: "700" },
});
