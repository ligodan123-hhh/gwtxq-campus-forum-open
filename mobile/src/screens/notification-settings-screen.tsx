import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAuth } from "@/auth/auth-context";
import { toast } from "@/components/feedback";
import { notificationPreferenceAccessDenied, useNotificationPreferences, useUpdateNotificationPreferences } from "@/hooks/notification-preferences";
import { hapticSelection } from "@/lib/haptics";
import { registerForPushNotificationsAsync } from "@/lib/push";
import { fontSize, lineHeight, radius, spacing } from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";
import { NOTIFICATION_DND_RANGES, type NotificationPreferences } from "../../../lib/notification-preferences";

/** Account settings change only after the server acknowledges the saved values. */
export function NotificationSettingsScreen() {
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const styles = useStyles();
  const { session } = useAuth();
  const userId = session?.user.id ?? "";
  const query = useNotificationPreferences(userId);
  const mutation = useUpdateNotificationPreferences(userId);
  const prefs = query.data?.preferences;
  const busyRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const [failedPatch, setFailedPatch] = useState<Partial<NotificationPreferences> | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  useEffect(() => { setFailedPatch(null); setSaveError(null); }, [userId]);

  async function save(patch: Partial<NotificationPreferences>) {
    if (!prefs || busyRef.current || (patch.enabled === true && !query.data?.pushAvailable)) return;
    busyRef.current = true; setSaving(true); hapticSelection();
    try {
      if (patch.enabled === true && !await registerForPushNotificationsAsync()) {
        throw new Error("未能开启设备通知，请检查系统通知权限和网络后重试。");
      }
      await mutation.mutateAsync(patch);
      setFailedPatch(null); setSaveError(null);
    } catch (error) {
      const denied = notificationPreferenceAccessDenied(error);
      setFailedPatch(denied ? null : patch);
      const message = denied ? "登录状态已失效，请重新登录后重试。" : error instanceof Error ? error.message : "设置未保存，请重试。";
      setSaveError(message); toast(message);
    } finally { busyRef.current = false; setSaving(false); }
  }
  const set = <K extends keyof NotificationPreferences>(key: K, value: NotificationPreferences[K]) => save({ [key]: value });
  const cycleDndRange = () => {
    if (!prefs) return;
    const idx = NOTIFICATION_DND_RANGES.indexOf(prefs.dndRange);
    return set("dndRange", NOTIFICATION_DND_RANGES[(idx + 1) % NOTIFICATION_DND_RANGES.length]);
  };
  const disabled = saving || mutation.isPending;

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xxl }}>
      {query.isError || saveError ? <View style={styles.group}>
        <Text style={[styles.rowHint, styles.errorText]}>{saveError ?? (prefs ? "暂时无法刷新，仍显示已保存的设置。" : "暂时无法读取通知设置，请重试。")}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="重试通知设置" disabled={disabled} style={styles.rangeRow}
          onPress={() => failedPatch && prefs ? void save(failedPatch) : void query.refetch()}><Text style={styles.rowLabel}>重试</Text></Pressable>
      </View> : null}
      {!prefs ? <Text style={styles.footnote}>{query.isPending ? "正在读取通知设置…" : "通知设置尚未加载。"}</Text> : <>
        <Text style={styles.groupLabel}>推送</Text>
        <View style={styles.group}>
          <SwitchRow label="推送通知"
            hint={query.data?.pushAvailable ? "控制当前账号所有设备的推送提醒" : "推送通知暂未开放，开放后可启用"}
            value={Boolean(query.data?.pushAvailable && prefs.enabled)}
            disabled={disabled || !query.data?.pushAvailable}
            onValueChange={value => save({ enabled: value })} />
        </View>

        <Text style={styles.groupLabel}>互动提醒</Text>
        <View style={styles.group}>
          <SwitchRow label="私信与群聊提及" hint="有新私信或有人在群聊中提到你时提醒" value={prefs.messages} onValueChange={v => set("messages", v)} />
          <Divider />
          <SwitchRow label="评论与回复" hint="有人评论或回复你时提醒" value={prefs.comments} onValueChange={v => set("comments", v)} />
          <Divider />
          <SwitchRow label="点赞" hint="有人赞了你的内容时提醒" value={prefs.likes} onValueChange={v => set("likes", v)} />
          <Divider />
          <SwitchRow label="新关注" hint="有人关注你时提醒" value={prefs.follows} onValueChange={v => set("follows", v)} />
        </View>

        <Text style={styles.groupLabel}>平台消息</Text>
        <View style={styles.group}>
          <SwitchRow label="系统公告" hint="重要的平台通知与安全提醒" value={prefs.announcements} onValueChange={v => set("announcements", v)} />
          <Divider />
          <SwitchRow label="活动推荐" hint="校园活动与新功能推荐" value={prefs.activity} onValueChange={v => set("activity", v)} />
        </View>

        <Text style={styles.groupLabel}>免打扰</Text>
        <View style={styles.group}>
          <SwitchRow label="夜间免打扰" hint="免打扰时段内不推送提醒" value={prefs.dnd} onValueChange={v => set("dnd", v)} />
          {prefs.dnd ? <Pressable style={styles.rangeRow} onPress={cycleDndRange} disabled={disabled} accessibilityRole="button">
            <View style={styles.rangeText}><Text style={styles.rowLabel}>免打扰时段</Text><Text style={styles.rowHint}>北京时间，点击切换</Text></View>
            <Text style={styles.rangeValue}>{prefs.dndRange}</Text>
          </Pressable> : null}
        </View>

        <Text style={styles.footnote}>{query.data?.pushAvailable
          ? "这些偏好同步到当前账号，影响账号所有设备。设备通知还需系统授权。"
          : "提醒偏好已同步到当前账号，推送开放后生效。站内消息照常保留。"}</Text>
      </>}
    </ScrollView>
  );

  function Divider() { return <View style={styles.rowBorder} />; }
  function SwitchRow({ label, hint, value, onValueChange, disabled: rowDisabled = disabled }: {
    label: string; hint?: string; value: boolean; onValueChange: (v: boolean) => void | Promise<void>; disabled?: boolean;
  }) {
    return <View style={styles.switchRow}>
      <View style={styles.switchText}><Text style={styles.rowLabel}>{label}</Text>{hint ? <Text style={styles.rowHint}>{hint}</Text> : null}</View>
      <Switch value={value} disabled={rowDisabled} onValueChange={onValueChange}
        trackColor={{ false: colors.border, true: colors.brand }} thumbColor="#ffffff" accessibilityLabel={label} />
    </View>;
  }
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
    rowLabel: { fontSize: fontSize.body, color: colors.text },
    rowHint: { marginTop: 2, fontSize: fontSize.caption, color: colors.textTertiary, lineHeight: lineHeight.caption },
    rowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
    rangeRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
      minHeight: 52,
      gap: spacing.sm,
    },
    rangeText: { flex: 1, minWidth: 0 },
    errorText: { paddingHorizontal: spacing.lg, paddingTop: spacing.md },
    rangeValue: { fontSize: fontSize.footnote, fontWeight: "600", color: colors.brandInk },
    footnote: {
      marginTop: spacing.lg,
      marginHorizontal: spacing.lg,
      fontSize: fontSize.caption,
      color: colors.textTertiary,
      lineHeight: 18,
    },
  });
}
