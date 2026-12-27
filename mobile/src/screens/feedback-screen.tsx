import { AppIcon } from "@/components/AppIcon";
import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { feedbackApi, type FeedbackCategory } from "@/api/endpoints";
import type { IconName } from "@/components/ui";
import { keyboardAppearance } from "@/lib/haptics";
import { fontSize, radius, spacing } from "@/theme/tokens";
import { useColors, useTheme } from "@/theme/ThemeContext";

const CATEGORIES: Array<{ key: FeedbackCategory; label: string; icon: IconName }> = [
  { key: "bug", label: "功能缺陷", icon: "bug-outline" },
  { key: "ux", label: "体验问题", icon: "color-wand-outline" },
  { key: "suggestion", label: "功能建议", icon: "bulb-outline" },
  { key: "content", label: "内容问题", icon: "shield-checkmark-outline" },
  { key: "other", label: "其他", icon: "ellipsis-horizontal-circle-outline" },
];

const MIN_LEN = 10;
const MAX_LEN = 2000;

export function FeedbackScreen() {
  const insets = useSafeAreaInsets();
  const { isDark, colors } = useTheme();
  const styles = useStyles();
  const keyboard = keyboardAppearance(isDark);
  const [category, setCategory] = useState<FeedbackCategory>("bug");
  const [body, setBody] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const valid = body.trim().length >= MIN_LEN && body.trim().length <= MAX_LEN;

  const submit = async () => {
    if (!valid || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await feedbackApi.create({
        category,
        body: body.trim(),
        path: "mobile",
        context: { platform: `mobile-${Platform.OS}-1.0.0` },
      });
      setDone(true);
      setBody("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "提交失败，请稍后再试。");
    } finally {
      setSubmitting(false);
    }
  };

  if (done) {
    return (
      <View style={[styles.center, { paddingBottom: insets.bottom }]}>
        <View style={styles.successIcon}>
          <AppIcon name="checkmark" size={40} color={colors.brand} />
        </View>
        <Text style={styles.successTitle}>反馈已提交</Text>
        <Text style={styles.successSub}>谢谢你的反馈，我们会结合真实情况尽快处理。</Text>
        <Pressable
          onPress={() => setDone(false)}
          style={({ pressed }) => [styles.primaryBtn, pressed && styles.btnPressed]}
          accessibilityRole="button"
        >
          <Text style={styles.primaryBtnText}>再写一条</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        style={styles.flex}
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xxl }}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.label}>问题类型</Text>
        <View style={styles.chipWrap}>
          {CATEGORIES.map((c) => {
            const active = category === c.key;
            return (
              <Pressable
                key={c.key}
                disabled={submitting}
                onPress={() => setCategory(c.key)}
                style={[styles.chip, active && styles.chipActive]}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <AppIcon
                  name={c.icon}
                  size={15}
                  color={active ? colors.brand : colors.textSecondary}
                />
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{c.label}</Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.label}>详细描述</Text>
        <View style={styles.inputWrap}>
          <TextInput
            value={body}
            editable={!submitting}
            onChangeText={setBody}
            style={styles.input}
            placeholder="请描述遇到的问题或建议，至少 10 个字。例如：在哪个页面、做了什么操作、期望怎样的表现。"
            placeholderTextColor={colors.textTertiary}
            cursorColor={colors.brand}
            keyboardAppearance={keyboard}
            multiline
            textAlignVertical="top"
            maxLength={MAX_LEN}
          />
          <Text style={styles.counter}>
            {body.length}/{MAX_LEN}
          </Text>
        </View>
        {body.trim().length > 0 && body.trim().length < MIN_LEN ? (
          <Text style={styles.hint}>还差 {MIN_LEN - body.trim().length} 个字，描述越具体越容易定位。</Text>
        ) : null}

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Pressable
          onPress={submit}
          disabled={!valid || submitting}
          style={({ pressed }) => [
            styles.primaryBtn,
            (!valid || submitting) && styles.primaryBtnDisabled,
            pressed && styles.btnPressed,
          ]}
          accessibilityRole="button"
        >
          {submitting ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Text style={styles.primaryBtnText}>提交反馈</Text>
          )}
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.background },
  label: {
    fontSize: fontSize.body,
    fontWeight: "700",
    color: colors.text,
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
  },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: spacing.md,
    paddingVertical: 9,
    borderRadius: radius.full,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  chipActive: { backgroundColor: colors.brandSoft, borderColor: colors.brand },
  chipText: { fontSize: fontSize.caption, color: colors.textSecondary, fontWeight: "600" },
  chipTextActive: { color: colors.brand },
  inputWrap: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.md,
  },
  input: { minHeight: 150, fontSize: fontSize.body, color: colors.text, lineHeight: 23 },
  counter: {
    alignSelf: "flex-end",
    marginTop: spacing.sm,
    fontSize: fontSize.caption,
    color: colors.textTertiary,
  },
  hint: { marginTop: spacing.sm, fontSize: fontSize.caption, color: colors.textTertiary },
  error: { marginTop: spacing.sm, fontSize: fontSize.caption, color: colors.danger },
  primaryBtn: {
    marginTop: spacing.xl,
    backgroundColor: colors.brand,
    borderRadius: radius.lg,
    paddingVertical: spacing.md + 1,
    paddingHorizontal: spacing.xxl,
    alignItems: "center",
  },
  primaryBtnDisabled: { opacity: 0.45 },
  btnPressed: { opacity: 0.85 },
  primaryBtnText: { color: "#fff", fontSize: fontSize.body, fontWeight: "700" },
  center: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xl,
  },
  successIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: colors.brandSoft,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.lg,
  },
  successTitle: { fontSize: fontSize.title, fontWeight: "800", color: colors.text },
  successSub: {
    marginTop: spacing.sm,
    fontSize: fontSize.body,
    color: colors.textSecondary,
    textAlign: "center",
    lineHeight: 23,
  },
  });
}
