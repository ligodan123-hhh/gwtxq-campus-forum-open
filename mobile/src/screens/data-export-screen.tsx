import { AppIcon } from "@/components/AppIcon";
import { useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { dataRequestsApi } from "@/api/endpoints";
import { toast } from "@/components/feedback";
import { Button } from "@/components/ui";
import { useAccountDataStatus } from "@/hooks/use-account-data-status";
import { hapticSelection } from "@/lib/haptics";
import { newRequestId } from "@/lib/request-id";
import { saveAccountExport } from "@/lib/save-account-export";
import { fontSize, lineHeight, radius, spacing } from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";

const exportLabels = { pending: "等待生成", processing: "正在生成", ready: "可下载", expired: "已过期", failed: "生成失败" };

export function DataExportScreen() {
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const styles = useStyles();
  const { status, loading, error, reload, operation } = useAccountDataStatus();
  const [busy, setBusy] = useState<string | null>(null);
  const inFlight = useRef(false);
  const requestId = useRef<string | null>(null);

  const scope = [
    { icon: "document-text-outline" as const, label: "我的帖子", desc: "标题、正文、媒体引用与发布时间" },
    { icon: "chatbubble-outline" as const, label: "我的评论", desc: "评论内容、时间与对应帖子" },
    { icon: "people-outline" as const, label: "关系与消息", desc: "关注、屏蔽、圈子与会话记录" },
    { icon: "person-outline" as const, label: "个人资料", desc: "昵称、简介、校区/专业等公开资料" },
  ];

  const handleRequest = async () => {
    if (inFlight.current || !operation.isCurrent()) return;
    inFlight.current = true; setBusy("request");
    hapticSelection();
    requestId.current ??= newRequestId();
    try {
      const result = await dataRequestsApi.requestExport({ idempotencyKey: requestId.current });
      operation.check();
      if (!result?.id || !["pending", "processing", "ready", "expired", "failed"].includes(result.status)) throw new Error("服务端未确认导出请求，请重试。");
      requestId.current = null;
      toast(result.status === "ready" ? "导出已生成，请选择保存 JSON" : "导出请求已提交，可刷新查看状态", "success");
      await reload();
    } catch (cause) {
      if (operation.isCurrent()) toast(cause instanceof Error ? cause.message : "提交失败，请重试", "error");
    } finally {
      inFlight.current = false;
      if (operation.isCurrent()) setBusy(null);
    }
  };
  const handleSave = async (id: string) => {
    if (inFlight.current || !operation.isCurrent()) return;
    inFlight.current = true; setBusy(id);
    try {
      const result = await saveAccountExport(id, operation.check);
      operation.check();
      toast(result === "saved" ? "JSON 已保存到所选文件夹" : "已取消保存", result === "saved" ? "success" : "info");
    } catch (cause) {
      if (operation.isCurrent()) toast(cause instanceof Error ? cause.message : "保存失败，请重试", "error");
    } finally {
      inFlight.current = false;
      if (operation.isCurrent()) setBusy(null);
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xxl }}
    >
      <View style={styles.hero}>
        <View style={styles.heroIcon}>
          <AppIcon name="download-outline" size={26} color={colors.brandInk} />
        </View>
        <Text style={styles.heroTitle}>导出我的数据</Text>
        <Text style={styles.heroSub}>
          你可以申请一份包含你在同学圈产生内容的个人数据副本。
        </Text>
      </View>

      <Text style={styles.groupLabel}>可导出范围</Text>
      <View style={styles.group}>
        {scope.map((s, i) => (
          <View key={s.label}>
            <View style={styles.scopeRow}>
              <View style={styles.scopeIcon}>
                <AppIcon name={s.icon} size={16} color={colors.brand} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.scopeLabel}>{s.label}</Text>
                <Text style={styles.scopeDesc}>{s.desc}</Text>
              </View>
            </View>
            {i < scope.length - 1 ? <View style={styles.rowBorder} /> : null}
          </View>
        ))}
      </View>

      <Text style={styles.groupLabel}>导出格式</Text>
      <View style={styles.formatRow}>
        {["JSON"].map((f) => (
          <View key={f} style={styles.formatChip}>
            <Text style={styles.formatText}>{f}</Text>
          </View>
        ))}
        <Text style={styles.formatHint}>包含数据清单和结构化记录</Text>
      </View>

      <View style={styles.actions}>
        <Button label="申请导出" onPress={() => void handleRequest()} loading={busy === "request"} disabled={Boolean(busy) || loading || !status} />
        <Button label={loading ? "正在读取状态" : "刷新状态"} variant="secondary" disabled={Boolean(busy) || loading} onPress={() => void reload()} />
        {error ? <Text accessibilityRole="alert" style={styles.errorText}>{error}</Text> : null}
        {status?.exports.map(item => (
          <View key={item.id} style={styles.exportRow}>
            <Text style={styles.scopeLabel}>{exportLabels[item.status]}</Text>
            <Text style={styles.scopeDesc}>申请于 {new Date(item.requestedAt).toLocaleString()}</Text>
            {item.expiresAt ? <Text style={styles.scopeDesc}>有效期至 {new Date(item.expiresAt).toLocaleString()}</Text> : null}
            {item.status === "ready" && item.expiresAt && Date.parse(item.expiresAt) > Date.now() ? (
              <Button label="保存 JSON" onPress={() => void handleSave(item.id)} loading={busy === item.id} disabled={Boolean(busy)} />
            ) : null}
          </View>
        ))}
      </View>

      <View style={styles.privacy}>
        <AppIcon name="lock-closed-outline" size={15} color={colors.brandInk} />
        <Text style={styles.privacyText}>
          文件可能包含私人资料和消息，请选择安全的保存位置，勿分享给不可信的第三方。导出仅包含媒体引用，不包含原始图片文件。
        </Text>
      </View>
    </ScrollView>
  );
}

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    hero: {
      alignItems: "center",
      padding: spacing.xl,
      marginTop: spacing.sm,
    },
    heroIcon: {
      width: 60,
      height: 60,
      borderRadius: 30,
      backgroundColor: colors.brandSoft,
      alignItems: "center",
      justifyContent: "center",
    },
    heroTitle: { marginTop: spacing.md, fontSize: fontSize.titleLg, fontWeight: "800", color: colors.text },
    heroSub: {
      marginTop: spacing.xs,
      fontSize: fontSize.footnote,
      color: colors.textSecondary,
      textAlign: "center",
      lineHeight: lineHeight.footnote,
    },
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
    scopeRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.md,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
    },
    scopeIcon: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: colors.brandSoft,
      alignItems: "center",
      justifyContent: "center",
    },
    scopeLabel: { fontSize: fontSize.body, fontWeight: "600", color: colors.text },
    scopeDesc: { marginTop: 1, fontSize: fontSize.caption, color: colors.textTertiary },
    rowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, marginLeft: spacing.lg + 34 + spacing.md },
    formatRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.sm,
      marginHorizontal: spacing.lg,
      marginTop: spacing.sm,
    },
    formatChip: {
      paddingHorizontal: spacing.md,
      paddingVertical: 5,
      borderRadius: radius.sm,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    formatText: { fontSize: fontSize.caption, fontWeight: "700", color: colors.textSecondary },
    formatHint: { flex: 1, fontSize: fontSize.caption, color: colors.textTertiary },
    actions: { marginTop: spacing.xl, marginHorizontal: spacing.lg, gap: spacing.md },
    exportRow: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.md, gap: spacing.sm },
    errorText: { fontSize: fontSize.footnote, color: colors.danger },
    privacy: {
      flexDirection: "row",
      gap: spacing.sm,
      marginHorizontal: spacing.lg,
      marginTop: spacing.lg,
      padding: spacing.md,
      borderRadius: radius.md,
      backgroundColor: colors.brandSoft,
    },
    privacyText: { flex: 1, fontSize: fontSize.caption, lineHeight: lineHeight.footnote, color: colors.brandInk },
  });
}
