import { AppIcon } from "@/components/AppIcon";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useMemo, useState } from "react";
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

import { circlesApi } from "@/api/endpoints";
import { Toast } from "@/components/ui";
import { hapticLight, hapticSelection, keyboardAppearance } from "@/lib/haptics";
import type { RootStackParamList } from "@/navigation/types";
import { elevation, fontSize, radius, spacing } from "@/theme/tokens";
import { useColors, useTheme } from "@/theme/ThemeContext";
import { useKeyboardInset } from "@/hooks/use-keyboard-inset";

const CATEGORIES = ["学习", "语言", "游戏", "生活", "动漫", "cos"] as const;
const NAME_MAX = 40;
const DESC_MAX = 180;

type Tone = "success" | "error" | "info";

export function CreateCircleScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const { isDark } = useTheme();
  const colors = useColors();
  const keyboardInset = useKeyboardInset();
  const styles = useStyles();
  const keyboard = keyboardAppearance(isDark);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<string>(CATEGORIES[0]);
  const [toast, setToast] = useState<{ tone: Tone; message: string } | null>(null);

  const showToast = (tone: Tone, message: string) => {
    setToast({ tone, message });
    setTimeout(() => setToast(null), 2600);
  };

  const eligibility = useQuery({
    queryKey: ["circles", "eligibility"],
    queryFn: () => circlesApi.eligibility(),
    staleTime: 60_000,
  });

  const canCreate = eligibility.data?.canCreate ?? false;
  const reason = eligibility.data?.reason ?? "";
  const missingBadges = useMemo(
    () => (eligibility.data?.requiredBadges ?? []).filter((badge) => !badge.earned),
    [eligibility.data],
  );

  const trimmedName = name.trim();
  const trimmedDesc = description.trim();
  const nameError =
    trimmedName.length === 0
      ? null
      : trimmedName.length < 2
        ? "圈子名称至少 2 个字"
        : trimmedName.length > NAME_MAX
          ? `圈子名称最多 ${NAME_MAX} 个字`
          : null;
  const descError =
    trimmedDesc.length > DESC_MAX ? `简介最多 ${DESC_MAX} 个字` : null;
  const valid =
    canCreate &&
    trimmedName.length >= 2 &&
    trimmedName.length <= NAME_MAX &&
    trimmedDesc.length >= 1 &&
    trimmedDesc.length <= DESC_MAX;

  const create = useMutation({
    mutationFn: () =>
      circlesApi.create({
        name: trimmedName,
        slug: `circle-${Date.now().toString(36)}`,
        description: trimmedDesc,
        category,
      }),
    onSuccess: async (circle) => {
      hapticLight();
      showToast("success", "圈子已创建");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["circles"] }),
        queryClient.invalidateQueries({ queryKey: ["circle-hub"] }),
        queryClient.invalidateQueries({ queryKey: ["feed"] }),
        queryClient.invalidateQueries({ queryKey: ["conversations"] }),
      ]);
      navigation.replace("CircleDetail", { slug: circle.slug, name: trimmedName });
    },
    onError: (error: unknown) => {
      showToast("error", (error as Error)?.message || "创建失败，请稍后重试");
    },
  });

  const submit = () => {
    if (!valid || create.isPending) return;
    create.mutate();
  };

  return (
    <KeyboardAvoidingView
      style={[styles.root, { paddingBottom: keyboardInset }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: 32 }]}
        keyboardShouldPersistTaps="handled"
      >
        {eligibility.isPending ? (
          <View style={styles.stateCard}>
            <ActivityIndicator color={colors.brand} />
            <Text style={styles.stateText}>正在确认建圈资格…</Text>
          </View>
        ) : eligibility.isError ? (
          <View style={styles.stateCard}>
            <Text style={styles.stateText}>
              {(eligibility.error as Error)?.message || "资格查询失败，请稍后重试"}
            </Text>
            <Pressable
              onPress={() => void eligibility.refetch()}
              style={styles.ghostBtn}
              accessibilityRole="button"
            >
              <Text style={styles.ghostBtnText}>重试</Text>
            </Pressable>
          </View>
        ) : !canCreate ? (
          <View style={[styles.stateCard, styles.blockedCard]}>
            <View style={styles.blockedHead}>
              <AppIcon name="lock-closed-outline" size={18} color={colors.warning} />
              <Text style={styles.blockedTitle}>还不能创建圈子</Text>
            </View>
            <Text style={styles.blockedReason}>{reason}</Text>
            {missingBadges.length ? (
              <Text style={styles.blockedHint}>
                还差：{missingBadges.map((badge) => `「${badge.name}」`).join("、")}
              </Text>
            ) : null}
            <View style={styles.blockedActions}>
              <Pressable
                onPress={() => navigation.navigate("Badges")}
                style={styles.ghostBtn}
                accessibilityRole="button"
              >
                <Text style={styles.ghostBtnText}>查看我的徽章</Text>
              </Pressable>
              <Pressable
                onPress={() => navigation.navigate("Verification")}
                style={styles.ghostBtn}
                accessibilityRole="button"
              >
                <Text style={styles.ghostBtnText}>去做学生认证</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <View style={styles.formCard}>
            <Text style={styles.cardTitle}>创建一个圈子</Text>
            <Text style={styles.cardHint}>
              圈子创建后你自动成为圈主，可在「管理我的圈子」里改名或解散。
            </Text>

            <Text style={styles.label}>
              圈子名称 <Text style={styles.required}>必填</Text>
            </Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="例如：考研互助 / 摄影同好"
              placeholderTextColor={colors.textTertiary}
              maxLength={NAME_MAX}
              style={[styles.input, nameError ? styles.inputError : null]}
              keyboardAppearance={keyboard}
              accessibilityLabel="圈子名称"
            />
            <Text style={[styles.counter, nameError ? styles.errorText : null]}>
              {nameError ?? `${trimmedName.length}/${NAME_MAX}`}
            </Text>

            <Text style={styles.label}>
              一句话简介 <Text style={styles.required}>必填</Text>
            </Text>
            <TextInput
              value={description}
              onChangeText={setDescription}
              placeholder="这个圈子解决什么问题？谁适合加入？"
              placeholderTextColor={colors.textTertiary}
              maxLength={DESC_MAX}
              multiline
              style={[styles.input, styles.textarea, descError ? styles.inputError : null]}
              keyboardAppearance={keyboard}
              accessibilityLabel="圈子简介"
            />
            <Text style={[styles.counter, descError ? styles.errorText : null]}>
              {descError ?? `${trimmedDesc.length}/${DESC_MAX}`}
            </Text>

            <Text style={styles.label}>分类</Text>
            <View style={styles.chips}>
              {CATEGORIES.map((item) => {
                const active = item === category;
                return (
                  <Pressable
                    key={item}
                    onPress={() => {
                      hapticSelection();
                      setCategory(item);
                    }}
                    style={[styles.chip, active && styles.chipActive]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {item}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.limitHint}>
              每位同学最多创建 1 个圈子；名称与简介会经过内容安全检查。
            </Text>
          </View>
        )}

      </ScrollView>
      {canCreate ? (
        <View style={[styles.submitBar, { paddingBottom: Math.max(insets.bottom, spacing.sm) }]}>
          <Pressable
            onPress={submit}
            disabled={!valid || create.isPending}
            style={({ pressed }) => [
              styles.submit,
              (!valid || create.isPending) && styles.submitDisabled,
              pressed && valid && styles.submitPressed,
            ]}
            accessibilityRole="button"
            accessibilityState={{ disabled: !valid || create.isPending }}
          >
            {create.isPending ? (
              <ActivityIndicator color={colors.brandForeground} />
            ) : (
              <Text style={styles.submitText}>创建圈子</Text>
            )}
          </Pressable>
        </View>
      ) : null}
      {toast ? (
        <Toast
          visible
          tone={toast.tone}
          message={toast.message}
          onDismiss={() => setToast(null)}
        />
      ) : null}
    </KeyboardAvoidingView>
  );
}

function useStyles() {
  const colors = useColors();
  return useMemo(
    () =>
      StyleSheet.create({
        root: { flex: 1, backgroundColor: colors.background },
        content: { padding: spacing.md, gap: spacing.md },
        formCard: {
          borderRadius: radius.lg,
          backgroundColor: colors.surface,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          padding: spacing.md,
          ...elevation.sm,
        },
        cardTitle: { fontSize: fontSize.title, fontWeight: "800", color: colors.text },
        cardHint: {
          marginTop: 4,
          marginBottom: spacing.sm,
          fontSize: fontSize.caption,
          lineHeight: 20,
          color: colors.textSecondary,
        },
        label: {
          marginTop: spacing.md,
          marginBottom: 6,
          fontSize: fontSize.caption,
          fontWeight: "700",
          color: colors.text,
        },
        required: { color: colors.danger, fontWeight: "600" },
        input: {
          minHeight: 44,
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.background,
          paddingHorizontal: spacing.sm + 2,
          paddingVertical: 10,
          fontSize: fontSize.body,
          color: colors.text,
        },
        textarea: { minHeight: 96, textAlignVertical: "top" },
        inputError: { borderColor: colors.danger },
        counter: {
          marginTop: 4,
          textAlign: "right",
          fontSize: fontSize.caption - 1,
          color: colors.textTertiary,
        },
        errorText: { color: colors.danger },
        chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
        chip: {
          paddingHorizontal: spacing.sm + 4,
          paddingVertical: 7,
          borderRadius: radius.pill,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.background,
        },
        chipActive: { borderColor: colors.brand, backgroundColor: colors.brandSoft },
        chipText: { fontSize: fontSize.caption, fontWeight: "600", color: colors.textSecondary },
        chipTextActive: { color: colors.brandInk },
        limitHint: {
          marginTop: spacing.md,
          fontSize: fontSize.caption - 1,
          lineHeight: 18,
          color: colors.textTertiary,
        },
        stateCard: {
          alignItems: "center",
          gap: spacing.sm,
          borderRadius: radius.lg,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: colors.surface,
          padding: spacing.md,
        },
        stateText: { fontSize: fontSize.caption, color: colors.textSecondary, textAlign: "center" },
        blockedCard: { alignItems: "stretch" },
        blockedHead: { flexDirection: "row", alignItems: "center", gap: 6 },
        blockedTitle: { fontSize: fontSize.body, fontWeight: "800", color: colors.text },
        blockedReason: {
          marginTop: 6,
          fontSize: fontSize.caption,
          lineHeight: 20,
          color: colors.textSecondary,
        },
        blockedHint: { marginTop: 4, fontSize: fontSize.caption, color: colors.warning },
        blockedActions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: spacing.sm },
        ghostBtn: {
          paddingHorizontal: spacing.sm + 4,
          paddingVertical: 8,
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: colors.brand,
        },
        ghostBtnText: { fontSize: fontSize.caption, fontWeight: "700", color: colors.brand },
        submitBar: {
          paddingHorizontal: spacing.md,
          paddingTop: spacing.sm,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: colors.border,
          backgroundColor: colors.surface,
          ...elevation.sm,
        },
        submit: {
          minHeight: 48,
          borderRadius: radius.lg,
          backgroundColor: colors.brand,
          alignItems: "center",
          justifyContent: "center",
        },
        submitPressed: { backgroundColor: colors.brandPressed },
        submitDisabled: { opacity: 0.45 },
        submitText: { fontSize: fontSize.body, fontWeight: "800", color: colors.brandForeground },
      }),
    [colors],
  );
}
