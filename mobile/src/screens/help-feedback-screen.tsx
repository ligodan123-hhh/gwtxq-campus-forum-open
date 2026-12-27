import { AppIcon } from "@/components/AppIcon";
import { useNavigation } from "@react-navigation/native";
import Constants from "expo-constants";
import { useCallback, useState } from "react";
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
import { toast } from "@/components/feedback";
import type { IconName } from "@/components/ui";
import { keyboardAppearance } from "@/lib/haptics";
import { fontSize, lineHeight, radius, spacing } from "@/theme/tokens";
import { useColors, useTheme } from "@/theme/ThemeContext";

const FAQS: Array<{ q: string; a: string }> = [
  {
    q: "校园认证要多久？",
    a: "提交学校邮箱和学年级信息后，通常 1 个工作日内完成审核；结果会通过站内通知和邮件告知。",
  },
  {
    q: "为什么帖子没出现在广场？",
    a: "新发布的内容会经过机器与人工初审，审核通过后才会进入公开广场；树洞内容始终保持匿名。",
  },
  {
    q: "被误判违规怎么办？",
    a: "在「设置 → 安全与反馈 → 账号状态」查看具体处置并提交申诉；复核结果会显示在「我的申诉」和站内通知中。",
  },
  {
    q: "如何修改或撤回已发布的内容？",
    a: "在「我的 → 内容管理」里点「编辑」可直接修改标题、正文、配图与商品信息并即时保存；不需要的帖子可点「下架」删除。",
  },
  {
    q: "收到私信骚扰怎么办？",
    a: "可以在对话页举报或拉黑对方，被拉黑后对方将无法再向你发私信。",
  },
];

const CATEGORIES: Array<{ key: FeedbackCategory; label: string; icon: IconName }> = [
  { key: "bug", label: "功能缺陷", icon: "bug-outline" },
  { key: "ux", label: "体验问题", icon: "color-wand-outline" },
  { key: "suggestion", label: "功能建议", icon: "bulb-outline" },
  { key: "content", label: "内容问题", icon: "shield-checkmark-outline" },
  { key: "other", label: "其他", icon: "ellipsis-horizontal-circle-outline" },
];

const MIN_LEN = 10;
const MAX_LEN = 2000;

/**
 * W9 帮助与反馈.
 *
 * FAQ accordion on top, the live feedback form (posts to /api/feedback) below,
 * and an about section with version + 协议/隐私 links. Backed by the existing
 * feedbackApi; links route to web notices since the app has no legal-doc webview.
 */
export function HelpFeedbackScreen() {
  const insets = useSafeAreaInsets();
  const { isDark } = useTheme();
  const colors = useColors();
  const styles = useStyles();
  const navigation = useNavigation();

  const [openFaq, setOpenFaq] = useState<number | null>(0);

  // feedback form
  const [category, setCategory] = useState<FeedbackCategory>("bug");
  const [body, setBody] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const valid = body.trim().length >= MIN_LEN && body.trim().length <= MAX_LEN;

  const submit = useCallback(async () => {
    if (!valid || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await feedbackApi.create({
        category,
        body: body.trim(),
        path: "mobile",
        context: { platform: `mobile-${Platform.OS}` },
      });
      setDone(true);
      setBody("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "提交失败，请稍后再试。");
    } finally {
      setSubmitting(false);
    }
  }, [valid, submitting, category, body]);

  const webDoc = (title: string) =>
    toast(`「${title}」请在浏览器或网页版同学圈中查看完整文本。`);

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView
        style={styles.flex}
        contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xxl }}
        keyboardShouldPersistTaps="handled"
      >
        {/* FAQ */}
        <Text style={styles.groupLabel}>常见问题</Text>
        <View style={styles.group}>
          {FAQS.map((f, i) => {
            const open = openFaq === i;
            return (
              <View key={i}>
                <Pressable
                  onPress={() => setOpenFaq(open ? null : i)}
                  style={styles.faqRow}
                  accessibilityRole="button"
                >
                  <Text style={styles.faqQ}>{f.q}</Text>
                  <AppIcon
                    name={open ? "chevron-up" : "chevron-down"}
                    size={16}
                    color={colors.textTertiary}
                  />
                </Pressable>
                {open ? (
                  <Text style={styles.faqA}>{f.a}</Text>
                ) : null}
                {i < FAQS.length - 1 ? <View style={styles.rowBorder} /> : null}
              </View>
            );
          })}
        </View>

        {/* Feedback form */}
        <Text style={styles.groupLabel}>意见反馈</Text>
        {done ? (
          <View style={styles.doneCard}>
            <AppIcon name="checkmark-circle" size={36} color={colors.brand} />
            <Text style={styles.doneTitle}>反馈已提交</Text>
            <Text style={styles.doneSub}>谢谢你的反馈，我们会结合真实情况尽快处理。</Text>
            <Pressable
              onPress={() => setDone(false)}
              style={({ pressed }) => [styles.againBtn, pressed && styles.ctaPressed]}
            >
              <Text style={styles.againText}>再写一条</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.group}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipWrap}
            >
              {CATEGORIES.map((c) => {
                const active = category === c.key;
                return (
                  <Pressable
                    key={c.key}
                    disabled={submitting}
                    onPress={() => setCategory(c.key)}
                    style={[styles.chip, active && styles.chipActive]}
                    accessibilityRole="button"
                  >
                    <AppIcon name={c.icon} size={14} color={active ? colors.brand : colors.textSecondary} />
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{c.label}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <View style={styles.inputWrap}>
              <TextInput
                value={body}
                editable={!submitting}
                onChangeText={setBody}
                placeholder="请描述遇到的问题或建议，至少 10 个字（在哪个页面、做了什么、期望怎样）。"
                placeholderTextColor={colors.textTertiary}
                style={styles.input}
                cursorColor={colors.brand}
                keyboardAppearance={isDark ? "dark" : "light"}
                multiline
                textAlignVertical="top"
                maxLength={MAX_LEN}
              />
              <Text style={styles.counter}>{body.length}/{MAX_LEN}</Text>
            </View>
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <Pressable
              onPress={submit}
              disabled={!valid || submitting}
              style={({ pressed }) => [
                styles.submitBtn,
                (!valid || submitting) && styles.submitDisabled,
                pressed && styles.ctaPressed,
              ]}
              accessibilityRole="button"
            >
              {submitting ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Text style={styles.submitText}>提交反馈</Text>
              )}
            </Pressable>
          </View>
        )}

        {/* About */}
        <Text style={styles.groupLabel}>关于</Text>
        <View style={styles.group}>
          <Pressable style={styles.aboutRow} onPress={() => webDoc("用户协议")} accessibilityRole="button">
            <Text style={styles.aboutLabel}>用户协议</Text>
            <AppIcon name="chevron-forward" size={16} color={colors.textTertiary} />
          </Pressable>
          <View style={styles.rowBorder} />
          <Pressable style={styles.aboutRow} onPress={() => webDoc("隐私政策")} accessibilityRole="button">
            <Text style={styles.aboutLabel}>隐私政策</Text>
            <AppIcon name="chevron-forward" size={16} color={colors.textTertiary} />
          </Pressable>
          <View style={styles.rowBorder} />
          <View style={styles.aboutRow}>
            <Text style={styles.aboutLabel}>当前版本</Text>
            <Text style={styles.aboutValue}>{Constants.expoConfig?.version ?? "未知"}</Text>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
    flex: { flex: 1, backgroundColor: colors.background },
    groupLabel: {
      marginTop: spacing.xl,
      marginBottom: spacing.sm,
      marginHorizontal: spacing.lg,
      fontSize: fontSize.footnote,
      color: colors.textSecondary,
      fontWeight: "600",
    },
    group: {
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      marginHorizontal: spacing.lg,
      overflow: "hidden",
    },
    faqRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
    },
    faqQ: { flex: 1, fontSize: fontSize.body, fontWeight: "600", color: colors.text },
    faqA: {
      paddingHorizontal: spacing.lg,
      paddingBottom: spacing.md,
      fontSize: fontSize.footnote,
      lineHeight: lineHeight.footnote + 2,
      color: colors.textSecondary,
    },
    rowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },

    chipWrap: { gap: spacing.sm, paddingHorizontal: spacing.lg, paddingTop: spacing.md },
    chip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      paddingHorizontal: spacing.md,
      paddingVertical: 8,
      borderRadius: radius.full,
      backgroundColor: colors.surfaceMuted,
    },
    chipActive: { backgroundColor: colors.brandSoft },
    chipText: { fontSize: fontSize.caption, color: colors.textSecondary, fontWeight: "600" },
    chipTextActive: { color: colors.brand },
    inputWrap: {
      margin: spacing.lg,
      marginTop: spacing.md,
      backgroundColor: colors.surfaceMuted,
      borderRadius: radius.md,
      padding: spacing.md,
    },
    input: { minHeight: 120, fontSize: fontSize.body, color: colors.text, lineHeight: 22, padding: 0 },
    counter: { alignSelf: "flex-end", marginTop: spacing.xs, fontSize: fontSize.caption, color: colors.textTertiary },
    error: { marginHorizontal: spacing.lg, marginTop: spacing.sm, fontSize: fontSize.caption, color: colors.danger },
    submitBtn: {
      margin: spacing.lg,
      marginTop: spacing.sm,
      backgroundColor: colors.brand,
      borderRadius: radius.md,
      paddingVertical: spacing.md,
      alignItems: "center",
    },
    submitDisabled: { opacity: 0.45 },
    ctaPressed: { opacity: 0.85 },
    submitText: { color: "#fff", fontSize: fontSize.body, fontWeight: "700" },

    doneCard: {
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      marginHorizontal: spacing.lg,
      padding: spacing.xl,
      alignItems: "center",
    },
    doneTitle: { marginTop: spacing.md, fontSize: fontSize.title, fontWeight: "800", color: colors.text },
    doneSub: { marginTop: spacing.xs, fontSize: fontSize.footnote, color: colors.textSecondary, textAlign: "center", lineHeight: lineHeight.footnote },
    againBtn: {
      marginTop: spacing.lg,
      paddingHorizontal: spacing.xl,
      paddingVertical: spacing.sm + 2,
      borderRadius: radius.pill,
      backgroundColor: colors.brandSoft,
    },
    againText: { color: colors.brandInk, fontSize: fontSize.footnote, fontWeight: "700" },

    aboutRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
      minHeight: 50,
    },
    aboutLabel: { fontSize: fontSize.body, color: colors.text },
    aboutValue: { fontSize: fontSize.footnote, color: colors.textTertiary },
  });
}
