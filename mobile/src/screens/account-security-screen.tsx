import { AppIcon } from "@/components/AppIcon";
import { useRef, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { authApi, dataRequestsApi } from "@/api/endpoints";
import type { MediaRetentionPolicy } from "@/api/account-data-types";
import { toast } from "@/components/feedback";
import { Button } from "@/components/ui";
import { useAccountDataStatus } from "@/hooks/use-account-data-status";
import { useSessionOperation } from "@/auth/use-session-operation";
import { newRequestId } from "@/lib/request-id";
import { fontSize, lineHeight, radius, spacing } from "@/theme/tokens";
import { useAuth } from "@/auth/auth-context";
import { useColors } from "@/theme/ThemeContext";

const deletionLabels = { pending: "注销申请处于冷静期", held: "注销申请暂缓处理", processing: "注销申请处理中", completed: "注销已处理", cancelled: "注销申请已撤回" };
export function AccountSecurityScreen() {
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const styles = useStyles();

  const { session, signOut } = useAuth();
  const [pwOpen, setPwOpen] = useState(false);
  const [deletionAction, setDeletionAction] = useState<"request" | "cancel" | null>(null);
  const { status, loading, error, reload } = useAccountDataStatus();
  const deletion = status?.deletion;
  const canCancel = deletion?.status === "pending" || deletion?.status === "held";
  const inProgress = canCancel || deletion?.status === "processing" || deletion?.status === "completed";

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xxl }}
    >
      <Text style={styles.groupLabel}>登录与安全</Text>
      <View style={styles.group}>
        <Row
          icon="key-outline"
          label="修改密码"
          value="在 App 内完成"
          onPress={() => setPwOpen(true)}
        />
        <View style={[styles.row, styles.rowBorder]}>
          <View style={styles.rowIcon}>
            <AppIcon name="phone-portrait-outline" size={18} color={colors.brand} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.rowLabel}>当前登录</Text>
            <Text style={{ fontSize: 12, color: colors.textTertiary, marginTop: 2 }} numberOfLines={1}>
              {session?.user?.email ?? "已登录"}
            </Text>
          </View>
          <Pressable onPress={() => void signOut()} style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, backgroundColor: colors.dangerSoft }}>
            <Text style={{ color: colors.danger, fontSize: 12, fontWeight: "700" }}>退出登录</Text>
          </Pressable>
        </View>
        <View style={[styles.row, styles.rowBorder]}><Text style={styles.rowLabel}>两步验证</Text><Text style={styles.rowValue}>暂未开放</Text></View>
      </View>

      <Text style={styles.groupLabel}>注销</Text>
      <View style={styles.group}>
        {deletion ? <View style={styles.statusBox}>
          <Text style={styles.rowLabel}>{deletionLabels[deletion.status]}</Text>
          {canCancel ? <Text style={styles.bodyText}>计划于 {new Date(deletion.dueAt).toLocaleString()} 后处理，可在处理前撤回。</Text> : null}
          {deletion.status === "held" && deletion.holdReason ? <Text style={styles.bodyText}>{deletion.holdReason}</Text> : null}
          <Text style={styles.bodyText}>{deletion.mediaPolicy === "delete" ? "历史图片：到期后从帖子与评论中移除并删除。" : "历史图片：保留，作者显示为「已注销用户」。"}</Text>
        </View> : null}
        {canCancel || !inProgress ? <Row icon="trash-outline" label={canCancel ? "撤回注销申请" : "注销账号"}
          value={canCancel ? "需验证密码" : "需确认并验证密码"} destructive={!canCancel}
          disabled={loading || !status || Boolean(error)} onPress={() => setDeletionAction(canCancel ? "cancel" : "request")} /> : null}
        <View style={styles.statusBox}>
          <Text style={styles.bodyText}>{status ? `注销冷静期为 ${status.coolingDays} 天，期间可登录、导出和撤回，社区写操作受限；到期后按平台规则处理，公开内容保留并匿名化。` : "正在读取注销规则与状态"}</Text>
          {error ? <Text accessibilityRole="alert" style={{ color: colors.danger }}>{error}</Text> : null}
          <Button label={loading ? "正在读取状态" : "刷新状态"} variant="secondary" disabled={loading} onPress={() => void reload()} />
        </View>
      </View>

      <Text style={styles.groupLabel}>安全提示</Text>
      <View style={styles.tipCard}>
        {[
          "定期更换密码，不要与其他网站共用同一组账号密码。",
          "找回密码后，旧登录会话将失效。",
          "如发现异常登录，请立即修改密码并退出登录。",
        ].map((tip, i) => (
          <View key={i} style={styles.tipRow}>
            <AppIcon name="shield-checkmark-outline" size={14} color={colors.brand} />
            <Text style={styles.tipText}>{tip}</Text>
          </View>
        ))}
      </View>

      <Text style={styles.footnote}>
        修改密码与注销申请可在 App 内完成；设备管理与两步验证暂未开放。
      </Text>
      {pwOpen ? <PasswordSheet visible onClose={() => setPwOpen(false)} /> : null}
      {deletionAction ? <DeletionSheet action={deletionAction} onClose={() => setDeletionAction(null)}
        onConfirmed={() => { setDeletionAction(null); void reload(); }} /> : null}
    </ScrollView>
  );
}

function DeletionSheet({ action, onClose, onConfirmed }: {
  action: "request" | "cancel"; onClose: () => void; onConfirmed: () => void;
}) {
  const colors = useColors(), styles = useStyles();
  const insets = useSafeAreaInsets();
  const operation = useSessionOperation(action);
  const [password, setPassword] = useState("");
  const [mediaPolicy, setMediaPolicy] = useState<MediaRetentionPolicy>("keep");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false), requestId = useRef<string | null>(null);
  const submit = async () => {
    if (inFlight.current || !operation.isCurrent()) return;
    if (!password) { setError("请输入当前密码"); return; }
    inFlight.current = true; setBusy(true); setError(null);
    requestId.current ??= newRequestId();
    try {
      const result = await dataRequestsApi.requestDeletion({
        action,
        currentPassword: password,
        idempotencyKey: requestId.current,
        ...(action === "request" ? { mediaPolicy } : {}),
      });
      operation.check();
      if (!result?.id || (action === "cancel" ? result.status !== "cancelled" : !["pending", "held", "processing"].includes(result.status))) throw new Error("服务端未确认操作，请刷新状态后重试。");
      setPassword("");
      toast(action === "cancel" ? "注销申请已撤回" : "注销申请已提交，请查看冷静期状态", "success");
      onConfirmed();
    } catch (cause) {
      if (operation.isCurrent()) setError(cause instanceof Error ? cause.message : "提交失败，请重试");
    } finally {
      inFlight.current = false;
      if (operation.isCurrent()) setBusy(false);
    }
  };
  return <Modal visible transparent animationType="slide" onRequestClose={onClose}>
    <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" }}>
      <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.lg }]}>
        <Text style={styles.sheetTitle}>{action === "cancel" ? "撤回注销申请" : "申请注销账号"}</Text>
        <Text style={styles.bodyText}>{action === "cancel" ? "验证当前密码后，撤回尚未处理的申请。" : "注销会清理私人资料，公开内容将匿名化。冷静期内社区写操作受限，处理前可撤回。请先保存需要的数据，再确认申请。"}</Text>
        {action === "request" ? (
          <View accessibilityRole="radiogroup" style={{ gap: spacing.sm }}>
            <Text style={styles.groupLabel}>历史图片</Text>
            {([
              { value: "keep" as const, title: "保留历史内容", detail: "帖子和评论的图片、文字都保留，作者显示为「已注销用户」。" },
              { value: "delete" as const, title: "删除历史图片", detail: "图片从帖子和评论中移除并物理删除，文字与评论区保留。" },
            ]).map(option => {
              const selected = mediaPolicy === option.value;
              return (
                <Pressable
                  key={option.value}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`${option.title}。${option.detail}`}
                  onPress={() => setMediaPolicy(option.value)}
                  style={[styles.statusBox, { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm }, selected ? { borderColor: colors.brand, borderWidth: 1 } : null]}
                >
                  <View style={[styles.radioDot, selected ? { borderColor: colors.brand } : null]}>
                    {selected ? <View style={[styles.radioDotInner, { backgroundColor: colors.brand }]} /> : null}
                  </View>
                  <View style={{ flex: 1, gap: spacing.xs }}>
                    <Text style={styles.optionTitle}>{option.title}</Text>
                    <Text style={styles.bodyText}>{option.detail}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        ) : null}
        <TextInput secureTextEntry autoCapitalize="none" autoCorrect={false} maxLength={256} placeholder="当前密码"
          placeholderTextColor={colors.textTertiary} value={password} onChangeText={setPassword} style={styles.input} />
        {error ? <Text accessibilityRole="alert" style={{ color: colors.danger }}>{error}</Text> : null}
        <Button label={action === "cancel" ? "确认撤回注销" : "确认申请注销"} variant={action === "cancel" ? "primary" : "danger"} loading={busy} onPress={() => void submit()} />
        <Button label="取消" variant="secondary" disabled={busy} onPress={onClose} />
      </View>
    </View>
  </Modal>;
}

function PasswordSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const colors = useColors();
  const styles = useStyles();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const operation = useSessionOperation();
  const inFlight = useRef(false);

  const submit = async () => {
    if (inFlight.current || !operation.isCurrent()) return;
    if (!current) return setErr("请输入当前密码");
    if (next.length < 8 || next.length > 128) return setErr("新密码需为 8-128 位");
    if (next !== confirm) return setErr("两次输入的新密码不一致");
    setErr(null);
    inFlight.current = true;
    setBusy(true);
    try {
      await authApi.changePassword({ currentPassword: current, newPassword: next });
      operation.check();
      toast("密码已修改", "success");
      setCurrent(""); setNext(""); setConfirm("");
      onClose();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "修改失败";
      if (operation.isCurrent()) setErr(msg.includes("当前密码") ? "当前密码不正确" : msg);
    } finally {
      inFlight.current = false;
      if (operation.isCurrent()) setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" }} onPress={onClose}>
        <Pressable style={[styles.sheet, { backgroundColor: colors.surface }]} onPress={() => undefined}>
          <Text style={[styles.sheetTitle, { color: colors.text }]}>修改密码</Text>
          <TextInput secureTextEntry placeholder="当前密码" placeholderTextColor={colors.textTertiary}
            value={current} onChangeText={setCurrent} style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted }]} />
          <TextInput secureTextEntry placeholder="新密码（8-128 位）" placeholderTextColor={colors.textTertiary}
            value={next} onChangeText={setNext} style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted }]} />
          <TextInput secureTextEntry placeholder="确认新密码" placeholderTextColor={colors.textTertiary}
            value={confirm} onChangeText={setConfirm} style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted }]} />
          {err ? <Text style={{ color: colors.danger, fontSize: 12 }}>{err}</Text> : null}
          <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
            <Button label="取消" variant="secondary" onPress={onClose} style={{ flex: 1 }} />
            <Button label="确认修改" loading={busy} onPress={() => void submit()} style={{ flex: 1 }} />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function Row({
  icon,
  label,
  value,
  onPress,
  destructive,
  divider,
  disabled,
}: {
  icon: string;
  label: string;
  value?: string;
  onPress: () => void;
  destructive?: boolean;
  divider?: boolean;
  disabled?: boolean;
}) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.row,
        divider && styles.rowBorder,
        pressed && styles.rowPressed,
      ]}
      accessibilityRole="button"
    >
      <View style={[styles.rowIcon, destructive && styles.rowIconDanger]}>
        <AppIcon name={icon} size={18} color={destructive ? colors.danger : colors.brand} />
      </View>
      <Text style={[styles.rowLabel, destructive && styles.rowLabelDanger]}>{label}</Text>
      <View style={styles.rowRight}>
        {value ? (
          <Text style={[styles.rowValue, destructive && styles.rowValueDanger]}>{value}</Text>
        ) : null}
        <AppIcon name="chevron-forward" size={18} color={colors.textTertiary} />
      </View>
    </Pressable>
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
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.md,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
      minHeight: 54,
    },
    rowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
    rowPressed: { backgroundColor: colors.surfaceMuted },
    rowIcon: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: colors.brandSoft,
      alignItems: "center",
      justifyContent: "center",
    },
    rowIconDanger: { backgroundColor: colors.dangerSoft },
    rowLabel: { flex: 1, fontSize: fontSize.body, color: colors.text },
    rowLabelDanger: { color: colors.danger },
    rowRight: { flexDirection: "row", alignItems: "center", gap: 4 },
    rowValue: { fontSize: fontSize.footnote, color: colors.textSecondary },
    rowValueDanger: { color: colors.danger },
    tipCard: {
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      marginHorizontal: spacing.lg,
      padding: spacing.md,
      gap: spacing.sm,
    },
    tipRow: { flexDirection: "row", gap: spacing.sm, alignItems: "flex-start" },
    bodyText: { fontSize: fontSize.caption, lineHeight: lineHeight.footnote, color: colors.textSecondary },
    tipText: { flex: 1, fontSize: fontSize.caption, lineHeight: lineHeight.footnote, color: colors.textSecondary },
    statusBox: { padding: spacing.lg, gap: spacing.sm },
    optionTitle: { fontSize: fontSize.body, fontWeight: "700", color: colors.text },
    radioDot: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center", marginTop: 2 },
    radioDotInner: { width: 10, height: 10, borderRadius: 5 },
    sheet: { padding: spacing.lg, backgroundColor: colors.surface, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, gap: spacing.sm },
    sheetTitle: { fontSize: 16, fontWeight: "800", marginBottom: spacing.xs, color: colors.text },
    input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: spacing.md, height: 48, fontSize: 14, color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted },
    footnote: {
      marginTop: spacing.lg,
      marginHorizontal: spacing.lg,
      fontSize: fontSize.caption,
      color: colors.textTertiary,
      lineHeight: 18,
    },
  });
}
