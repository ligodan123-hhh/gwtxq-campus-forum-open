import { AppIcon } from "@/components/AppIcon";
import { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";

import { useReport } from "@/hooks/queries";
import { keyboardAppearance } from "@/lib/haptics";
import { fontSize, radius, spacing } from "@/theme/tokens";
import { useColors, useTheme } from "@/theme/ThemeContext";
import type { RootStackParamList } from "@/navigation/types";

type ReportRoute = RouteProp<RootStackParamList, "Report">;

const REASONS = [
  "垃圾广告或营销",
  "不友善或辱骂",
  "违法违规内容",
  "冒充他人或虚假身份",
  "虚假或误导信息",
  "其他",
] as const;

/**
 * Report a post, comment, user or circle. Mirrors the web product's report
 * entry, posting to the same `/api/reports` endpoint with an idempotency key
 * so a double tap cannot file the same case twice.
 */
export function ReportScreen() {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { isDark, colors } = useTheme();
  const styles = useStyles();
  const keyboard = keyboardAppearance(isDark);
  const { params } = useRoute<ReportRoute>();
  const report = useReport();

  const [reason, setReason] = useState<string | null>(null);
  const [detail, setDetail] = useState("");

  const targetLabel =
    params.targetType === "post"
      ? "帖子"
      : params.targetType === "comment"
        ? "评论"
        : params.targetType === "circle"
          ? "圈子"
          : "用户";

  const canSubmit = reason !== null && !report.isPending;

  async function submit() {
    if (!reason || !canSubmit) return;
    try {
      await report.mutateAsync({
        targetType: params.targetType,
        targetId: params.targetId,
        reason,
        detail: detail.trim() || undefined,
      });
      navigation.goBack();
    } catch {
      // The mutation error surfaces via the inline banner below.
    }
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xxl }}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.intro}>
        <AppIcon name="flag-outline" size={20} color={colors.textSecondary} />
        <Text style={styles.introText}>
          举报{targetLabel}
          {params.title ? `「${params.title}」` : ""}。我们会根据社区规范进行审核。
        </Text>
      </View>

      <Text style={styles.sectionLabel}>选择原因</Text>
      <View style={styles.reasons}>
        {REASONS.map((item) => {
          const active = item === reason;
          return (
            <Pressable
              key={item}
              onPress={() => setReason(item)}
              style={[styles.reason, active && styles.reasonActive]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
            >
              <AppIcon
                name={active ? "radio-button-on" : "radio-button-off"}
                size={18}
                color={active ? colors.brand : colors.textTertiary}
              />
              <Text style={[styles.reasonText, active && styles.reasonTextActive]}>{item}</Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.sectionLabel}>补充说明（可选）</Text>
      <TextInput
        value={detail}
        onChangeText={(value) => setDetail(value.slice(0, 500))}
        placeholder="告诉我们更多细节…"
        placeholderTextColor={colors.textTertiary}
        cursorColor={colors.brand}
        keyboardAppearance={keyboard}
        style={styles.detailInput}
        multiline
        textAlignVertical="top"
        maxLength={500}
      />

      {report.isError ? (
        <View style={styles.errorBanner}>
          <AppIcon name="alert-circle-outline" size={15} color={colors.danger} />
          <Text style={styles.errorText}>{(report.error as Error).message}</Text>
        </View>
      ) : null}

      <Pressable
        onPress={submit}
        disabled={!canSubmit}
        style={({ pressed }) => [
          styles.submit,
          !canSubmit && styles.submitDisabled,
          pressed && canSubmit && styles.submitPressed,
        ]}
        accessibilityRole="button"
      >
        {report.isPending ? (
          <ActivityIndicator size="small" color={colors.textInverse} />
        ) : (
          <Text style={styles.submitLabel}>提交举报</Text>
        )}
      </Pressable>
    </ScrollView>
  );
}

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  intro: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.lg,
    backgroundColor: colors.surface,
  },
  introText: { flex: 1, fontSize: fontSize.footnote, color: colors.textSecondary, lineHeight: 20 },
  sectionLabel: {
    marginTop: spacing.xl,
    marginBottom: spacing.sm,
    marginHorizontal: spacing.lg,
    fontSize: fontSize.footnote,
    fontWeight: "600",
    color: colors.textSecondary,
  },
  reasons: { backgroundColor: colors.surface },
  reason: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  reasonActive: { backgroundColor: colors.brandSoft },
  reasonText: { fontSize: fontSize.body, color: colors.text },
  reasonTextActive: { color: colors.brandInk, fontWeight: "600" },
  detailInput: {
    minHeight: 96,
    marginHorizontal: spacing.lg,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    fontSize: fontSize.body,
    color: colors.text,
  },
  errorBanner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginTop: spacing.lg,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.dangerSoft,
  },
  errorText: { flex: 1, fontSize: fontSize.caption, color: colors.dangerInk },
  submit: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.brand,
    alignItems: "center",
  },
  submitPressed: { backgroundColor: colors.brandPressed },
  submitDisabled: { backgroundColor: colors.borderStrong },
  submitLabel: { color: colors.textInverse, fontSize: fontSize.body, fontWeight: "600" },
  });
}
