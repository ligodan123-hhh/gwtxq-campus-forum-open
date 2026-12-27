import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppIcon } from "@/components/AppIcon";

import { ErrorState, LoadingState } from "@/components/states";
import { usePreferences, useSavePreferences } from "@/hooks/queries";
import type {
  DmPermission,
  FollowPermission,
  PrivacyPreferences,
  ProfileVisibility,
} from "@/api/types";
import { fontSize, radius, spacing } from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";

/** Defaults mirror the web client: profiles are open until restricted. */
const DEFAULTS: PrivacyPreferences = {
  showCircles: true,
  showPosts: true,
  showLikes: true,
  showBadges: true,
  showCollege: true,
  showYear: true,
  showMajor: true,
  dmPermission: "everyone",
  profileVisibility: "public",
  followPermission: "everyone",
  followingListVisibility: "public",
  followerListVisibility: "public",
};

const DISPLAY_TOGGLES: { key: keyof PrivacyPreferences; label: string; hint: string }[] = [
  { key: "showCircles", label: "展示我的圈子", hint: "他人可在主页看到我加入的圈子" },
  { key: "showPosts", label: "展示我的动态", hint: "他人可浏览我发布的内容" },
  { key: "showLikes", label: "展示获赞数", hint: "隐藏主页的获赞与收藏数据" },
  { key: "showBadges", label: "展示徽章等级", hint: "隐藏成长等级与成就徽章" },
  { key: "showCollege", label: "展示学院", hint: "" },
  { key: "showYear", label: "展示年级", hint: "" },
  { key: "showMajor", label: "展示专业", hint: "" },
];

const DM_OPTIONS: { value: DmPermission; label: string }[] = [
  { value: "everyone", label: "所有人" },
  { value: "following", label: "我关注的人" },
  { value: "sameCircle", label: "同圈子" },
  { value: "none", label: "关闭" },
];

const VISIBILITY_OPTIONS: { value: ProfileVisibility; label: string }[] = [
  { value: "public", label: "公开" },
  { value: "followers", label: "关注者" },
  { value: "private", label: "仅自己" },
];

const FOLLOW_OPTIONS: { value: FollowPermission; label: string }[] = [
  { value: "everyone", label: "所有人" },
  { value: "sameCircle", label: "同圈子" },
  { value: "none", label: "关闭" },
];

export function PrivacySettingsScreen() {
  const insets = useSafeAreaInsets();
  const preferences = usePreferences();
  const save = useSavePreferences();
  const colors = useColors();
  const styles = useStyles();

  const merged = useMemo<PrivacyPreferences>(
    () => ({ ...DEFAULTS, ...(preferences.data?.privacy ?? {}) }),
    [preferences.data],
  );
  const [draft, setDraft] = useState<PrivacyPreferences | null>(null);
  const current = draft ?? merged;

  function patch<K extends keyof PrivacyPreferences>(key: K, value: PrivacyPreferences[K]) {
    setDraft((prev) => ({ ...(prev ?? merged), [key]: value }));
  }

  if (preferences.isLoading) return <LoadingState label="正在加载隐私设置…" />;
  if (preferences.isError) {
    return (
      <ErrorState
        message={(preferences.error as Error).message}
        onRetry={() => void preferences.refetch()}
      />
    );
  }

  const dirty = draft !== null;

  async function handleSave() {
    if (!draft) return;
    try {
      await save.mutateAsync(draft);
      setDraft(null);
    } catch {
      // Surface the failure inline; the draft is kept so nothing is lost.
    }
  }

  return (
    <View style={styles.flex}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xxl + 64 }}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.groupLabel}>个人主页展示</Text>
        <View style={styles.group}>
          {DISPLAY_TOGGLES.map((item, index) => (
            <View
              key={item.key}
              style={[styles.toggleRow, index > 0 && styles.rowBorder]}
            >
              <View style={styles.toggleText}>
                <Text style={styles.rowLabel}>{item.label}</Text>
                {item.hint ? <Text style={styles.rowHint}>{item.hint}</Text> : null}
              </View>
              <Switch
                value={Boolean(current[item.key])}
                onValueChange={(value) => patch(item.key, value)}
                trackColor={{ false: colors.border, true: colors.brand }}
                thumbColor="#ffffff"
                accessibilityLabel={item.label}
              />
            </View>
          ))}
        </View>

        <Text style={styles.groupLabel}>谁可以给我发私信</Text>
        <ChoiceRow
          options={DM_OPTIONS}
          value={current.dmPermission}
          onChange={(value) => patch("dmPermission", value)}
        />

        <Text style={styles.groupLabel}>主页可见性</Text>
        <ChoiceRow
          options={VISIBILITY_OPTIONS}
          value={current.profileVisibility}
          onChange={(value) => patch("profileVisibility", value)}
        />

        <Text style={styles.groupLabel}>谁可以关注我</Text>
        <ChoiceRow
          options={FOLLOW_OPTIONS}
          value={current.followPermission}
          onChange={(value) => patch("followPermission", value)}
        />

        <Text style={styles.groupLabel}>关注 / 粉丝列表可见性</Text>
        <Text style={styles.subGroupLabel}>关注列表</Text>
        <ChoiceRow
          options={VISIBILITY_OPTIONS}
          value={current.followingListVisibility}
          onChange={(value) => patch("followingListVisibility", value)}
        />
        <Text style={styles.subGroupLabel}>粉丝列表</Text>
        <ChoiceRow
          options={VISIBILITY_OPTIONS}
          value={current.followerListVisibility}
          onChange={(value) => patch("followerListVisibility", value)}
        />

        {save.isError ? (
          <View style={styles.errorBanner}>
            <AppIcon name="alert-circle-outline" size={16} color={colors.danger} />
            <Text style={styles.errorText}>保存失败，请稍后重试。</Text>
          </View>
        ) : null}
      </ScrollView>

      {dirty ? (
        <View style={[styles.saveBar, { paddingBottom: insets.bottom + spacing.sm }]}>
          <Pressable
            onPress={() => void handleSave()}
            disabled={save.isPending}
            style={({ pressed }) => [
              styles.saveButton,
              (pressed || save.isPending) && styles.saveButtonPressed,
            ]}
            accessibilityRole="button"
          >
            {save.isPending ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Text style={styles.saveText}>保存隐私设置</Text>
            )}
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

function ChoiceRow<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const styles = useStyles();
  return (
    <View style={styles.group}>
      <View style={styles.choiceWrap}>
        {options.map((option) => {
          const active = option.value === value;
          return (
            <Pressable
              key={option.value}
              onPress={() => onChange(option.value)}
              style={[styles.choiceChip, active && styles.choiceChipActive]}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.choiceText, active && styles.choiceTextActive]}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.background },
  container: { flex: 1 },
  groupLabel: {
    marginTop: spacing.xl,
    marginBottom: spacing.sm,
    marginHorizontal: spacing.lg,
    fontSize: fontSize.footnote,
    color: colors.textSecondary,
    fontWeight: "600",
  },
  subGroupLabel: {
    marginTop: spacing.md,
    marginBottom: spacing.xs,
    marginHorizontal: spacing.lg,
    fontSize: fontSize.caption,
    color: colors.textTertiary,
  },
  group: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    marginHorizontal: spacing.lg,
    overflow: "hidden",
  },
  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  rowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  toggleText: { flex: 1 },
  rowLabel: { fontSize: fontSize.body, color: colors.text },
  rowHint: { marginTop: 2, fontSize: fontSize.caption, color: colors.textTertiary },
  choiceWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    padding: spacing.md,
  },
  choiceChip: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: 999,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
  },
  choiceChipActive: { backgroundColor: colors.brandSoft, borderColor: colors.brand },
  choiceText: { fontSize: fontSize.footnote, color: colors.textSecondary },
  choiceTextActive: { color: colors.brand, fontWeight: "700" },
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    marginHorizontal: spacing.lg,
    marginTop: spacing.lg,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.dangerSoft,
  },
  errorText: { color: colors.danger, fontSize: fontSize.footnote },
  saveBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: spacing.sm,
    paddingHorizontal: spacing.lg,
    backgroundColor: colors.background,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  saveButton: {
    height: 48,
    borderRadius: radius.md,
    backgroundColor: colors.brand,
    alignItems: "center",
    justifyContent: "center",
  },
  saveButtonPressed: { opacity: 0.9 },
  saveText: { color: "#fff", fontSize: fontSize.body, fontWeight: "700" },
  });
}
