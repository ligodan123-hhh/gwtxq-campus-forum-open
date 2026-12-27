import { AppIcon } from "@/components/AppIcon";
import Constants from "expo-constants";
import { Image } from "expo-image";
import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";

import { confirm, toast } from "@/components/feedback";

import { useAuth } from "@/auth/auth-context";
import { getApiBaseUrl } from "@/api/client";
import { hapticSelection } from "@/lib/haptics";
import { registerForPushNotificationsAsync } from "@/lib/push";
import { notificationPreferenceAccessDenied, useNotificationPreferences, useUpdateNotificationPreferences } from "@/hooks/notification-preferences";
import { elevation, fontSize, lineHeight, radius, spacing } from "@/theme/tokens";
import { useTheme, useColors, type DarkPref } from "@/theme/ThemeContext";
import type { RootStackParamList } from "@/navigation/types";

type Nav = NativeStackNavigationProp<RootStackParamList>;

const THEME_OPTIONS: Array<{ key: DarkPref; label: string }> = [
  { key: "light", label: "浅色" },
  { key: "dark", label: "深色" },
  { key: "system", label: "跟随系统" },
];

/**
 * Settings (2.0). Aligns with the web 9-row information architecture:
 * 账号与安全 / 隐私与安全 / 通知 / 通用 / 数据导出, plus account info and a red
 * sign-out. Destructive rows (注销) use a two-step confirm; features whose
 * 仅设备管理/两步验证暂无 C 端端点，以诚实「开发中」占位。
 */
export function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const { session, signOut } = useAuth();
  const { darkPref, setDarkPref } = useTheme();
  const colors = useColors();
  const styles = useStyles();

  const userId = session?.user.id ?? "";
  const notificationSettings = useNotificationPreferences(userId);
  const saveNotificationSettings = useUpdateNotificationPreferences(userId);
  const pushBusy = useRef(false);
  const [pushSaving, setPushSaving] = useState(false);
  const [pushError, setPushError] = useState<string | null>(null);
  const [failedPush, setFailedPush] = useState<boolean | null>(null);
  useEffect(() => { setPushError(null); setFailedPush(null); }, [userId]);

  const verificationLabel =
    session?.user.campusAccessStatus === "approved"
      ? "已认证"
      : session?.user.campusAccessStatus === "pending"
        ? "审核中"
        : "未认证";

  async function togglePush(value: boolean) {
    if (!notificationSettings.data || pushBusy.current || (value && !notificationSettings.data.pushAvailable)) return;
    pushBusy.current = true; setPushSaving(true); hapticSelection();
    try {
      if (value && !await registerForPushNotificationsAsync()) {
        throw new Error("未能开启设备通知，请检查系统通知权限和网络后重试。");
      }
      await saveNotificationSettings.mutateAsync({ enabled: value });
      setPushError(null); setFailedPush(null);
    } catch (error) {
      const denied = notificationPreferenceAccessDenied(error);
      const message = denied ? "登录状态已失效，请重新登录后重试。" : error instanceof Error ? error.message : "设置未保存，请重试。";
      setPushError(message); setFailedPush(denied ? null : value); toast(message);
    } finally { pushBusy.current = false; setPushSaving(false); }
  }

  function chooseDarkPref(next: DarkPref) {
    hapticSelection();
    setDarkPref(next);
  }

  async function clearCache() {
    hapticSelection();
    const ok = await confirm({
      title: "清除缓存",
      message: "将清空本地图片缓存，不会退出登录。",
      confirmLabel: "清除",
      danger: true,
    });
    if (!ok) return;
    await Image.clearDiskCache();
    toast("本地图片缓存已清空。", "success");
  }

  async function confirmSignOut() {
    const ok = await confirm({
      title: "退出登录",
      message: "退出后需要重新输入账号密码。",
      confirmLabel: "退出",
      danger: true,
    });
    if (ok) void signOut();
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xxl }}
    >
      {/* 账号与安全 */}
      <Text style={styles.groupLabel}>账号与安全</Text>
      <View style={styles.group}>
        <NavRow
          label="校园身份认证"
          value={verificationLabel}
          onPress={() => navigation.navigate("Verification")}
        />
        <NavRow
          label="身份与徽章"
          onPress={() => navigation.navigate("Badges")}
          divider
        />
        <NavRow
          label="账号安全"
          value="改密/注销"
          onPress={() => navigation.navigate("AccountSecurity")}
          divider
        />
        <NavRow
          label="注销账号"
          value="破坏性操作"
          destructive
          onPress={() => navigation.navigate("AccountSecurity")}
        />
      </View>

      {/* 隐私与安全 */}
      <Text style={styles.groupLabel}>隐私与安全</Text>
      <View style={styles.group}>
        <NavRow label="隐私设置" onPress={() => navigation.navigate("PrivacySettings")} />
        <NavRow
          label="黑名单管理"
          onPress={() => navigation.navigate("BlockList")}
          divider
        />
      </View>

      {/* 通知 */}
      <Text style={styles.groupLabel}>通知</Text>
      <View style={styles.group}>
        <SwitchRow
          label="推送通知"
          hint={!notificationSettings.data ? "通知设置尚未加载" : notificationSettings.data.pushAvailable ? "控制当前账号所有设备的推送提醒" : "推送通知暂未开放，开放后可启用"}
          value={Boolean(notificationSettings.data?.pushAvailable && notificationSettings.data.preferences.enabled)}
          disabled={!notificationSettings.data?.pushAvailable || pushSaving || saveNotificationSettings.isPending}
          onValueChange={togglePush}
        />
        {notificationSettings.isError || pushError ? <NavRow label="重试通知设置" value={pushError ?? "暂时无法读取"}
          onPress={() => failedPush === null ? void notificationSettings.refetch() : void togglePush(failedPush)} /> : null}
        <NavRow
          label="通知设置"
          value="细粒度开关与免打扰"
          onPress={() => navigation.navigate("NotificationSettings")}
        />
      </View>

      {/* 通用 */}
      <Text style={styles.groupLabel}>通用</Text>
      <View style={styles.group}>
        <View style={styles.themeBlock}>
          <View style={styles.themeText}>
            <Text style={styles.rowLabel}>深色模式</Text>
            <Text style={styles.rowHint}>跟随系统时，会随系统深浅色即时切换</Text>
          </View>
          <View style={styles.themeSeg}>
            {THEME_OPTIONS.map((o) => {
              const active = o.key === darkPref;
              return (
                <Pressable
                  key={o.key}
                  onPress={() => chooseDarkPref(o.key)}
                  style={[styles.themeSegBtn, active && styles.themeSegBtnActive]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={o.label}
                >
                  <Text style={[styles.themeSegText, active && styles.themeSegTextActive]}>
                    {o.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
        <NavRow label="清除缓存" value="图片缓存" onPress={clearCache} divider />
        <NavRow
          label="数据导出"
          value="下载 JSON"
          onPress={() => navigation.navigate("DataExport")}
        />
      </View>

      {/* 反馈 */}
      <Text style={styles.groupLabel}>反馈与帮助</Text>
      <View style={styles.group}>
        <NavRow label="安全与反馈" value="举报 / 处罚 / 申诉" onPress={() => navigation.navigate("Safety", { tab: "status" })} />
        <NavRow label="帮助与反馈" value="FAQ / 意见反馈" divider onPress={() => navigation.navigate("HelpFeedback")} />
      </View>

      {/* 账号信息 */}
      <Text style={styles.groupLabel}>账号信息</Text>
      <View style={styles.group}>
        <InfoRow label="邮箱" value={session?.user.email ?? "—"} />
        <InfoRow label="用户名" value={session?.user.handle ?? "—"} divider />
        <InfoRow
          label="邮箱验证"
          value={session?.user.emailVerified ? "已验证" : "未验证"}
          divider
        />
        {session && !session.user.emailVerified ? (
          <Pressable
            onPress={() => navigation.navigate("VerifyEmail")}
            style={({ pressed }) => [styles.navRow, pressed && styles.rowPressed]}
            accessibilityRole="button"
          >
            <Text style={styles.brandRowLabel}>验证邮箱</Text>
            <AppIcon name="chevron-forward" size={18} color={colors.textTertiary} />
          </Pressable>
        ) : null}
      </View>

      {/* 关于 */}
      <Text style={styles.groupLabel}>关于</Text>
      <View style={styles.group}>
        <InfoRow label="版本" value={Constants.expoConfig?.version ?? "未知"} />
        <InfoRow label="服务环境" value={getApiBaseUrl()} divider />
      </View>

      <Pressable
        onPress={confirmSignOut}
        style={({ pressed }) => [styles.signOut, pressed && styles.signOutPressed]}
      >
        <AppIcon name="log-out-outline" size={18} color={colors.danger} />
        <Text style={styles.signOutLabel}>退出登录</Text>
      </Pressable>

      <Text style={styles.footnote}>
密码修改、账号注销与数据导出已在 App 内完成。
      </Text>
    </ScrollView>
  );
}

function NavRow({
  label,
  value,
  onPress,
  divider,
  destructive,
}: {
  label: string;
  value?: string;
  onPress: () => void;
  divider?: boolean;
  destructive?: boolean;
}) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.navRow,
        divider && styles.rowBorder,
        pressed && styles.rowPressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Text style={[styles.rowLabel, destructive && styles.rowLabelDanger]}>{label}</Text>
      <View style={styles.navRight}>
        {value ? <Text style={[styles.rowValue, destructive && styles.rowValueDanger]}>{value}</Text> : null}
        <AppIcon name="chevron-forward" size={18} color={colors.textTertiary} />
      </View>
    </Pressable>
  );
}

function SwitchRow({
  label,
  hint,
  value,
  onValueChange,
  disabled,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onValueChange: (value: boolean) => void | Promise<void>;
  disabled?: boolean;
}) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <View style={styles.switchRow}>
      <View style={styles.switchText}>
        <Text style={styles.rowLabel}>{label}</Text>
        {hint ? <Text style={styles.rowHint}>{hint}</Text> : null}
      </View>
      <Switch
        value={value}
        disabled={disabled}
        onValueChange={onValueChange}
        trackColor={{ false: colors.border, true: colors.brand }}
        thumbColor="#ffffff"
        accessibilityLabel={label}
      />
    </View>
  );
}

function InfoRow({ label, value, divider }: { label: string; value: string; divider?: boolean }) {
  const styles = useStyles();
  return (
    <View style={[styles.navRow, divider && styles.rowBorder]}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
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
  navRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.lg,
    minHeight: 52,
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    minHeight: 52,
  },
  switchText: { flex: 1 },
  themeBlock: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: spacing.sm,
  },
  themeText: {},
  themeSeg: {
    flexDirection: "row",
    gap: 6,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.md,
    padding: 3,
  },
  themeSegBtn: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: radius.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  themeSegBtnActive: { backgroundColor: colors.surface, ...elevation.chipBar },
  themeSegText: { fontSize: fontSize.footnote, fontWeight: "600", color: colors.textSecondary },
  themeSegTextActive: { color: colors.brand },
  rowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  rowPressed: { backgroundColor: colors.surfaceMuted },
  rowLabel: { fontSize: fontSize.body, color: colors.text },
  rowLabelDanger: { color: colors.danger },
  rowHint: { marginTop: 2, fontSize: fontSize.caption, color: colors.textTertiary, lineHeight: lineHeight.caption },
  brandRowLabel: { fontSize: fontSize.body, color: colors.brand, fontWeight: "600" },
  navRight: { flexDirection: "row", alignItems: "center", gap: 2, maxWidth: "62%" },
  rowValue: {
    fontSize: fontSize.footnote,
    color: colors.textSecondary,
    textAlign: "right",
    flexShrink: 1,
  },
  rowValueDanger: { color: colors.danger },
  signOut: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    marginTop: spacing.xxl,
    marginHorizontal: spacing.lg,
    paddingVertical: spacing.md + 2,
    borderRadius: radius.md,
    backgroundColor: colors.dangerSoft,
  },
  signOutPressed: { opacity: 0.85 },
  signOutLabel: { fontSize: fontSize.body, color: colors.danger, fontWeight: "600" },
  footnote: {
    marginTop: spacing.lg,
    marginHorizontal: spacing.lg,
    fontSize: fontSize.caption,
    color: colors.textTertiary,
    lineHeight: 18,
    textAlign: "center",
  },
  });
}
