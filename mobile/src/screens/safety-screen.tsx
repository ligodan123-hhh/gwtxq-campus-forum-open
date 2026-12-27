import { useIsFocused, useRoute, type RouteProp } from "@react-navigation/native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { safetyApi } from "@/api/endpoints";
import type { AppealViewModel, ModerationActionViewModel, SafetyTab } from "@/api/safety-types";
import { useAuth } from "@/auth/auth-context";
import { useSessionOperation } from "@/auth/use-session-operation";
import { Button } from "@/components/ui";
import { newRequestId } from "@/lib/request-id";
import type { RootStackParamList } from "@/navigation/types";
import { fontSize, radius, spacing } from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";
import { appealStatusLabels, moderationActionLabels, moderationReasonLabels } from "../../../lib/moderation";
import { reportStatusLabels, reportTargetLabels } from "../../../lib/reports";

const tabs: { id: SafetyTab; label: string }[] = [{ id: "status", label: "账号状态" }, { id: "reports", label: "我的举报" }, { id: "appeals", label: "我的申诉" }];
const actionStatus = { active: "生效中", revoked: "已撤销", expired: "已到期" };
function date(value: string) { const d = new Date(value); return Number.isNaN(d.getTime()) ? "时间暂不可用" : d.toLocaleString("zh-CN"); }

export function SafetyScreen() {
  const { session, sessionEpoch } = useAuth();
  const route = useRoute<RouteProp<RootStackParamList, "Safety">>();
  if (!session) return <Text>请登录后查看安全记录</Text>;
  return <SafetyContent key={`${session.user.id}:${sessionEpoch}`} identity={`${session.user.id}:${sessionEpoch}`} requestedTab={route.params?.tab} />;
}

function SafetyContent({ identity, requestedTab }: { identity: string; requestedTab?: SafetyTab }) {
  const styles = useStyles(), colors = useColors(), insets = useSafeAreaInsets();
  const client = useQueryClient(), focused = useIsFocused();
  const [tab, setTab] = useState<SafetyTab>(requestedTab === "reports" || requestedTab === "appeals" ? requestedTab : "status");
  const [action, setAction] = useState<ModerationActionViewModel | null>(null);
  const [notice, setNotice] = useState("");
  const key = ["safety", identity];
  const moderation = useQuery({ queryKey: [...key, "moderation"], queryFn: ({ signal }) => safetyApi.moderation(signal), enabled: focused });
  const reports = useQuery({ queryKey: [...key, "reports"], queryFn: ({ signal }) => safetyApi.reports(signal), enabled: focused });
  const appeals = useQuery({ queryKey: [...key, "appeals"], queryFn: ({ signal }) => safetyApi.appeals(signal), enabled: focused });
  useEffect(() => { setTab(requestedTab === "reports" || requestedTab === "appeals" ? requestedTab : "status"); setNotice(""); }, [requestedTab]);
  useEffect(() => { if (!focused) { setAction(null); setNotice(""); } }, [focused]);
  const reload = () => { void client.invalidateQueries({ queryKey: key }); };
  const appealed = new Set((appeals.data ?? []).map(item => item.actionId));
  const query = tab === "status" ? moderation : tab === "reports" ? reports : appeals;
  const failure = query.error instanceof Error ? query.error.message : "读取记录失败，请重试。";
  return <>
    <ScrollView style={styles.page} contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xl }]}>
      <Text style={styles.title}>你的安全记录只对本人可见</Text>
      <Text style={styles.body}>查看举报进展、具体处置和独立复核结果。已处理的记录会保留。</Text>
      <View style={styles.tabs}>{tabs.map(item => <Pressable key={item.id} accessibilityRole="button" accessibilityState={{ selected: tab === item.id }} onPress={() => { setTab(item.id); setNotice(""); }} style={[styles.tab, tab === item.id && styles.selectedTab]}><Text style={[styles.tabText, tab === item.id && { color: colors.brand }]}>{item.label}</Text></Pressable>)}</View>
      <Button label="刷新记录" variant="ghost" onPress={reload} />
      {notice ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text> : null}
      {query.isPending ? <ActivityIndicator color={colors.brand} accessibilityLabel="正在读取安全记录" /> : query.isError ? <View style={styles.record}><Text style={styles.error}>{failure}</Text><Button label="重试" variant="secondary" onPress={reload} /></View> : tab === "status" ? <>
        <View style={styles.record}>
          <Text style={styles.recordTitle}>{moderation.data?.effective.actions.length ? `当前有 ${moderation.data.effective.actions.length} 项限制` : "账号功能正常"}</Text>
          <Text style={styles.body}>{moderation.data?.effective.actions.length ? "限制原因和到期时间会显示在下方。" : "当前没有生效中的平台处置。"}</Text>
        </View>
        {moderation.data?.history.length ? moderation.data.history.map(item => <Record key={item.id} title={moderationActionLabels[item.actionType]} status={actionStatus[item.status]}>
          <Text style={styles.body}>{item.userMessage}</Text>
          <Text style={styles.meta}>处置时间：{date(item.createdAt)}</Text>
          {item.expiresAt ? <Text style={styles.meta}>到期时间：{date(item.expiresAt)}</Text> : null}
          {appealed.has(item.id) ? <Text style={styles.meta}>已提交申诉，可在「我的申诉」查看结果</Text> : item.appealEligible && !appeals.isError && !appeals.isPending ? <>
            {item.appealDeadline ? <Text style={styles.meta}>申诉截止：{date(item.appealDeadline)}</Text> : null}
            <Button label="提交申诉" variant="secondary" onPress={() => setAction(item)} />
          </> : null}
        </Record>) : <Text style={styles.empty}>暂无处置记录</Text>}
        {appeals.isError ? <Text style={styles.error}>读取申诉记录失败，请刷新后重试。</Text> : null}
      </> : tab === "reports" ? reports.data?.length ? reports.data.map(item => <Record key={item.id} title={item.targetTitle || reportTargetLabels[item.targetType]} status={reportStatusLabels[item.status]}>
        <Text style={styles.body}>{moderationReasonLabels[item.reason as keyof typeof moderationReasonLabels] ?? item.reason}</Text>
        {item.detail ? <Text style={styles.body}>{item.detail}</Text> : null}
        <Text style={styles.meta}>提交时间：{date(item.createdAt)}</Text>
        <Text style={styles.body}>{item.handlingNote || "平台会核查并反馈处理结果。"}</Text>
      </Record>) : <Text style={styles.empty}>暂无举报记录</Text> : appeals.data?.length ? appeals.data.map(item => <Record key={item.id} title={moderationActionLabels[item.action.actionType]} status={appealStatusLabels[item.status]}>
        <Text style={styles.body}>{item.statement}</Text>
        <Text style={styles.meta}>提交时间：{date(item.submittedAt)}</Text>
        {item.decisionNote ? <><Text style={styles.meta}>复核结果</Text><Text style={styles.body}>{item.decisionNote}</Text></> : <Text style={styles.meta}>提交成功，等待独立人员复核</Text>}
      </Record>) : <Text style={styles.empty}>暂无申诉记录</Text>}
    </ScrollView>
    {action && focused ? <AppealSheet key={action.id} action={action} onClose={() => setAction(null)} onCreated={result => {
      client.setQueryData<AppealViewModel[]>([...key, "appeals"], (previous: AppealViewModel[] | undefined) => [result, ...(previous ?? []).filter(item => item.id !== result.id)]);
      setAction(null); setNotice("申诉已提交"); reload();
    }} /> : null}
  </>;
}

function Record({ title, status, children }: { title: string; status: string; children: ReactNode }) {
  const styles = useStyles();
  return <View style={styles.record}><View style={styles.recordHeader}><Text style={styles.recordTitle}>{title}</Text><Text style={styles.status}>{status}</Text></View>{children}</View>;
}

function AppealSheet({ action, onClose, onCreated }: { action: ModerationActionViewModel; onClose: () => void; onCreated: (appeal: AppealViewModel) => void }) {
  const styles = useStyles(), colors = useColors(), insets = useSafeAreaInsets();
  const operation = useSessionOperation(action.id);
  const [statement, setStatement] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const inFlight = useRef(false), attempt = useRef<{ statement: string; key: string } | null>(null);
  const trimmed = statement.trim(), valid = trimmed.length >= 20 && trimmed.length <= 1000;
  const submit = async () => {
    if (!valid || inFlight.current || !operation.isCurrent()) return;
    inFlight.current = true; setBusy(true); setError("");
    if (attempt.current?.statement !== trimmed) attempt.current = { statement: trimmed, key: newRequestId() };
    try {
      const result = await safetyApi.submitAppeal({ actionId: action.id, statement: trimmed, idempotencyKey: attempt.current.key });
      operation.check();
      if (!result?.id || result.actionId !== action.id) throw new Error("服务端未确认申诉，请重试。");
      onCreated(result);
    } catch (cause) {
      if (operation.isCurrent()) setError(cause instanceof Error ? cause.message : "申诉提交失败，请重试。");
    } finally {
      inFlight.current = false;
      if (operation.isCurrent()) setBusy(false);
    }
  };
  return <Modal visible transparent animationType="slide" onRequestClose={onClose}>
    <KeyboardAvoidingView style={styles.scrim} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.md }]}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetContent}>
          <Text style={styles.title}>提交处罚申诉</Text>
          <Text style={styles.body}>{moderationActionLabels[action.actionType]}：{action.userMessage}</Text>
          <Text style={styles.meta}>请说明事实和理由，每项处置仅可申诉一次。</Text>
          {action.appealDeadline ? <Text style={styles.meta}>申诉截止：{date(action.appealDeadline)}</Text> : null}
          <TextInput accessibilityLabel="申诉说明" multiline maxLength={1000} textAlignVertical="top" placeholder="请用 20–1000 字说明需要复核的事实、背景或判断依据" placeholderTextColor={colors.textTertiary} value={statement} onChangeText={setStatement} editable={!busy} style={styles.input} />
          <Text style={styles.meta}>{trimmed.length}/1000</Text>
          {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
          <Button label="提交申诉" disabled={!valid} loading={busy} onPress={() => void submit()} />
          <Button label="取消" variant="ghost" onPress={onClose} />
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}

function useStyles() {
  const c = useColors();
  return StyleSheet.create({
    page: { flex: 1, backgroundColor: c.background }, content: { padding: spacing.lg, gap: spacing.md },
    title: { fontSize: fontSize.titleLg, fontWeight: "700", color: c.text }, body: { fontSize: fontSize.body, lineHeight: 23, color: c.textSecondary },
    meta: { fontSize: fontSize.caption, lineHeight: 20, color: c.textSecondary }, notice: { color: c.brand, fontSize: fontSize.body }, error: { color: c.danger, lineHeight: 22 }, empty: { color: c.textSecondary, paddingVertical: spacing.xl, textAlign: "center" },
    tabs: { flexDirection: "row", backgroundColor: c.surfaceMuted, borderRadius: radius.md, padding: spacing.xs },
    tab: { flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: radius.sm, paddingHorizontal: spacing.xs }, selectedTab: { backgroundColor: c.surface }, tabText: { color: c.textSecondary, fontSize: fontSize.footnote, fontWeight: "600" },
    record: { backgroundColor: c.surface, borderRadius: radius.lg, padding: spacing.lg, gap: spacing.sm }, recordHeader: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm }, recordTitle: { flex: 1, color: c.text, fontSize: fontSize.body, fontWeight: "700" }, status: { color: c.brand, fontSize: fontSize.caption, maxWidth: "50%" },
    scrim: { flex: 1, backgroundColor: c.overlay, justifyContent: "flex-end" }, sheet: { backgroundColor: c.surface, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, maxHeight: "90%" }, sheetContent: { padding: spacing.lg, gap: spacing.md },
    input: { color: c.text, backgroundColor: c.surfaceMuted, borderColor: c.border, borderWidth: 1, borderRadius: radius.md, minHeight: 130, padding: spacing.md, fontSize: fontSize.body, lineHeight: 23 },
  });
}
