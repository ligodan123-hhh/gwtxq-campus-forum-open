import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppIcon } from "@/components/AppIcon";
import { runtimeApi } from "@/api/endpoints";
import { fontSize, lineHeight, radius, spacing } from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";

/**
 * F17: the App consumes the platform runtime state (normal / read_only /
 * maintenance). A banner at the very top tells people why posting is limited,
 * instead of letting every write fail with a generic error.
 */
export function PlatformRuntimeBanner() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [dismissed, setDismissed] = useState(false);
  const runtime = useQuery({
    queryKey: ["app", "runtime"] as const,
    queryFn: runtimeApi.get,
    staleTime: 60_000,
    refetchInterval: 120_000,
    retry: 1,
  });

  const state = runtime.data;
  const mode = state?.mode ?? "normal";
  const visible = mode !== "normal" && !dismissed;

  useEffect(() => {
    // A new incident must show again even if the previous one was dismissed.
    setDismissed(false);
  }, [state?.updatedAt, mode]);

  if (!visible) return null;

  const maintenance = mode === "maintenance";
  const background = maintenance ? colors.danger : colors.brand;
  const message = state?.announcement?.trim() ||
    (maintenance ? "平台正在进行安全维护，" : "平台当前为只读模式，") +
      "浏览不受影响，提交功能会暂时关闭。";
  const recovery = state?.expectedRecoveryAt
    ? `预计 ${new Intl.DateTimeFormat("zh-CN", {
        timeZone: "Asia/Shanghai",
        month: "numeric",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(state.expectedRecoveryAt))} 恢复`
    : null;
  const affected = state?.affectedFeatures?.length
    ? `受影响：${state.affectedFeatures.join("、")}`
    : null;

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrap, { top: insets.top + spacing.xs }]}
    >
      <View style={[styles.card, { backgroundColor: background }]}>
        <AppIcon name={maintenance ? "construct" : "lock-closed"} size={16} color={colors.textInverse} />
        <View style={styles.body}>
          <Text style={[styles.title, { color: colors.textInverse }]}>
            {state?.statusLabel ?? (maintenance ? "维护中" : "只读模式")}
          </Text>
          <Text style={[styles.message, { color: colors.textInverse }]}>{message}</Text>
          {recovery || affected ? (
            <Text style={[styles.meta, { color: colors.textInverse }]}>
              {[recovery, affected].filter(Boolean).join(" · ")}
            </Text>
          ) : null}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="收起平台状态提示"
          onPress={() => setDismissed(true)}
          hitSlop={8}
          style={styles.close}
        >
          <AppIcon name="close" size={16} color={colors.textInverse} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: spacing.md, right: spacing.md, zIndex: 999 },
  card: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    borderRadius: radius.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    opacity: 0.96,
  },
  body: { flex: 1, gap: 2 },
  title: { fontSize: fontSize.footnote, fontWeight: "800" },
  message: { fontSize: fontSize.caption, lineHeight: lineHeight.caption },
  meta: { fontSize: fontSize.caption, opacity: 0.85 },
  close: { padding: 2 },
});
