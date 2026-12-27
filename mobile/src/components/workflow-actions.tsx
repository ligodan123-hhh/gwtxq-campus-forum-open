import { useCallback, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { ContentViewModel } from "@/api/types";
import { useAuth } from "@/auth/auth-context";
import { confirm, toast } from "@/components/feedback";
import { ErrorState, LoadingState } from "@/components/states";
import { usePostWorkflows, useWorkflowDetail, useWorkflowMutation } from "@/hooks/workflows";
import { buildWorkflowActionRequest, buildWorkflowDetails, getWorkflowVerification, workflowCreateAvailability, type WorkflowDetails } from "@/lib/workflow-integrity";
import { formatRelativeTime } from "@/lib/format";
import { nativeLostSide } from "@/lib/feature-filters";
import type { RootStackParamList } from "@/navigation/types";
import { useColors } from "@/theme/ThemeContext";
import { radius, spacing } from "@/theme/tokens";
import { createWorkflowTaskViewModel, getWorkflowStageLabel, type WorkflowApiDetail, type WorkflowApiItem, type WorkflowActionPresentation } from "../../../lib/workflow-view-model";
import type { WorkflowType } from "../../../lib/workflow-state-machine";

const createLabels: Record<WorkflowType, string> = { market: "提交购买意向", errand: "响应互助", skills: "预约服务", buddy: "申请加入", lost: "提交核对信息" };

export function WorkflowActions({ post }: { post: ContentViewModel }) {
  const type = post.featureType === "skill" ? "skills" : post.featureType ?? post.kind;
  if (!Object.hasOwn(createLabels, type)) return null;
  return <WorkflowActionsBody key={post.contentId} post={post} type={type as WorkflowType} />;
}

function WorkflowActionsBody({ post, type }: { post: ContentViewModel; type: WorkflowType }) {
  const colors = useColors();
  const { session } = useAuth();
  const canInteract = session?.capabilities.canInteract === true;
  const workflows = usePostWorkflows(post.contentId, canInteract);
  const mutation = useWorkflowMutation(post.contentId);
  const [form, setForm] = useState<"create" | { id: string; action: WorkflowActionPresentation } | null>(null);
  const [details, setDetails] = useState<WorkflowDetails>({});
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const insets = useSafeAreaInsets();

  useFocusEffect(useCallback(() => { if (canInteract) void workflows.refetch(); }, [canInteract, workflows.refetch]));
  const availability = workflowCreateAvailability(post, canInteract, workflows.data ?? []);
  const busy = mutation.isPending || workflows.isFetching;
  const close = () => { if (!mutation.isPending) { setForm(null); setError(""); } };
  const act = async (item: WorkflowApiItem, action: WorkflowActionPresentation) => {
    if (!canInteract || busy || workflows.isError || !item.viewer.availableActions.includes(action.action)) return;
    if (action.requiresReason) { setReason(""); setError(""); setForm({ id: item.id, action }); return; }
    if (["reject", "decline", "handoff", "submit_completion", "confirm", "confirm_clue", "end"].includes(action.action)) {
      if (!await confirm({ title: action.label, message: action.description, confirmLabel: action.label, danger: action.tone === "danger" })) return;
    }
    try {
      await mutation.mutateAsync(buildWorkflowActionRequest(item, action.action));
      toast("服务端已记录操作。", "success");
    } catch (e) { toast(e instanceof Error ? e.message : "操作失败，请重试。", "error"); }
  };
  const submit = async () => {
    if (!form || busy) return;
    setError("");
    try {
      if (!canInteract || workflows.isError) throw new Error("请重新加载协作记录后操作。");
      if (form === "create") {
        if (availability || workflows.isError) throw new Error(availability ?? "请先重新加载协作记录。");
        await mutation.mutateAsync({ type, details: buildWorkflowDetails(type, details) });
      } else {
        const item = workflows.data?.find(item => item.id === form.id);
        if (!item) throw new Error("协作记录已变化，请刷新后重试。");
        await mutation.mutateAsync(buildWorkflowActionRequest(item, form.action.action, reason));
      }
      setForm(null);
      toast(form === "create" ? "申请已提交，请查看协作进度。" : "服务端已记录操作。", "success");
    } catch (e) { setError(e instanceof Error ? e.message : "提交失败，请重试。"); }
  };

  return <View style={styles.section}>
    <Text style={[styles.heading, { color: colors.text }]}>校园协作</Text>
    {!canInteract ? <Text style={{ color: colors.textSecondary }}>{availability}</Text> : workflows.isLoading ? <LoadingState label="正在加载协作记录" /> : workflows.isError ? <ErrorState message="协作记录加载失败，请重试。" onRetry={() => void workflows.refetch()} /> : <>
      {availability ? <Text style={{ color: colors.textSecondary }}>{availability}</Text> : <Pressable accessibilityRole="button" disabled={busy} onPress={() => { setDetails({ lostKind: nativeLostSide(post) === "found" ? "claim" : "clue" }); setError(""); setForm("create"); }} style={[styles.button, { backgroundColor: colors.brand, opacity: busy ? .5 : 1 }]}><Text style={{ color: colors.textInverse, fontWeight: "700" }}>{createLabels[type]}</Text></Pressable>}
      {(workflows.data ?? []).map(item => <WorkflowRecord key={item.id} item={item} disabled={busy} onAction={action => void act(item, action)} />)}
      {workflows.data?.length === 0 ? <Text style={{ color: colors.textTertiary }}>暂无协作记录；申请结果会在这里和任务中心同步。</Text> : null}
      <Pressable accessibilityRole="button" disabled={busy} onPress={() => void workflows.refetch()} style={styles.button}><Text style={{ color: colors.brand }}>{workflows.isFetching ? "刷新中…" : "刷新协作记录"}</Text></Pressable>
    </>}
    <Modal visible={form !== null} transparent animationType="slide" onRequestClose={close}>
      <KeyboardAvoidingView style={styles.modal} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <Pressable accessibilityLabel="关闭协作表单" onPress={close} style={styles.backdrop} />
        <ScrollView style={[styles.panel, { backgroundColor: colors.surface }]} contentContainerStyle={{ padding: spacing.lg, paddingBottom: Math.max(insets.bottom, spacing.lg), gap: spacing.md }} keyboardShouldPersistTaps="handled">
          <Text style={[styles.heading, { color: colors.text }]}>{form === "create" ? createLabels[type] : form?.action.label}</Text>
          {form === "create" ? <>
            {type === "skills" ? <TextInput accessibilityLabel="期望服务时间" placeholder="期望服务时间（必填）" placeholderTextColor={colors.textTertiary} value={details.preferredTime ?? ""} onChangeText={preferredTime => setDetails(d => ({ ...d, preferredTime }))} maxLength={120} style={[styles.input, { color: colors.text, borderColor: colors.border }]} /> : null}
            {type === "lost" ? <>
              <View style={styles.row}>{(["clue", "claim"] as const).map(kind => <Pressable key={kind} accessibilityRole="button" onPress={() => setDetails(d => ({ ...d, lostKind: kind }))} style={[styles.button, { backgroundColor: details.lostKind === kind ? colors.brandSoft : colors.surfaceMuted }]}><Text style={{ color: colors.text }}>{kind === "claim" ? "认领物品" : "提供线索"}</Text></Pressable>)}</View>
              <TextInput accessibilityLabel="失物核对信息" placeholder="描述物品特征或线索（至少4字，仅协作双方查看）" placeholderTextColor={colors.textTertiary} value={details.verification ?? ""} onChangeText={verification => setDetails(d => ({ ...d, verification }))} maxLength={500} multiline style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
            </> : null}
            <TextInput accessibilityLabel="协作留言" placeholder="留言（可选）" placeholderTextColor={colors.textTertiary} value={details.note ?? ""} onChangeText={note => setDetails(d => ({ ...d, note }))} maxLength={500} multiline style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
          </> : <>
            <Text style={{ color: colors.textSecondary }}>{form?.action.description}</Text>
            <TextInput accessibilityLabel="协作取消或退出原因" placeholder="请填写原因" placeholderTextColor={colors.textTertiary} value={reason} onChangeText={setReason} maxLength={300} multiline style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
          </>}
          {error ? <Text accessibilityRole="alert" style={{ color: colors.danger }}>{error}</Text> : null}
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => void submit()} style={[styles.button, { backgroundColor: colors.brand, opacity: busy ? .5 : 1 }]}>{mutation.isPending ? <ActivityIndicator color={colors.textInverse} /> : <Text style={{ color: colors.textInverse }}>提交</Text>}</Pressable>
          <Pressable accessibilityRole="button" disabled={mutation.isPending} onPress={close} style={styles.button}><Text style={{ color: colors.textSecondary }}>取消</Text></Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  </View>;
}

export function WorkflowRecord({ item, detailItem, disabled, onAction }: { item: WorkflowApiItem; detailItem?: WorkflowApiDetail; disabled: boolean; onAction: (action: WorkflowActionPresentation) => void }) {
  const colors = useColors();
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const view = createWorkflowTaskViewModel(item);
  const { session } = useAuth();
  const [expanded, setExpanded] = useState(false);
  const detail = useWorkflowDetail(expanded ? item.id : null);
  const verificationSource = expanded ? detail.data ?? detailItem : detailItem;
  const verification = verificationSource ? getWorkflowVerification(verificationSource, session?.user.id) : null;
  const actions = [view.primaryAction, ...view.secondaryActions].filter((action): action is WorkflowActionPresentation => Boolean(action));
  return <View style={[styles.record, { borderColor: colors.border }]}>
    <Text style={[styles.heading, { color: colors.text }]}>{view.statusLabel}</Text>
    <Text style={{ color: colors.textSecondary }}>{view.roleLabel} · {item.counterpart?.nickname ?? "同学"}</Text>
    {item.details.preferredTime ? <Text style={{ color: colors.textSecondary }}>期望时间：{item.details.preferredTime}</Text> : null}
    {item.details.note ? <Text style={{ color: colors.textSecondary }}>留言：{item.details.note}</Text> : null}
    {verification ? <Text style={{ color: colors.textSecondary }}>核对信息：{verification}</Text> : null}
    <Text style={{ color: colors.textSecondary }}>{view.nextStep}</Text>
    <View style={styles.row}>{actions.map(action => <Pressable key={action.action} accessibilityRole="button" disabled={disabled} onPress={() => onAction(action)} style={[styles.button, { backgroundColor: action.tone === "primary" ? colors.brand : colors.surfaceMuted, opacity: disabled ? .5 : 1 }]}><Text style={{ color: action.tone === "primary" ? colors.textInverse : action.tone === "danger" ? colors.danger : colors.text }}>{action.label}</Text></Pressable>)}</View>
    {item.conversationId ? <Pressable accessibilityRole="button" style={styles.button} onPress={() => nav.navigate("Conversation", { conversationId: item.conversationId!, title: item.post.title })}><Text style={{ color: colors.brand }}>进入协作聊天</Text></Pressable> : null}
    <Pressable accessibilityRole="button" style={styles.button} onPress={() => setExpanded(v => !v)}><Text style={{ color: colors.textSecondary }}>{expanded ? "收起记录" : item.entityType === "lost" ? "查看记录与核对信息" : "查看操作记录"}</Text></Pressable>
    {expanded ? detail.isLoading ? <LoadingState /> : detail.isError ? <ErrorState onRetry={() => void detail.refetch()} /> : detail.data?.events.map(event => <Text key={event.id} style={{ color: colors.textSecondary }}>{getWorkflowStageLabel(event.toStage as WorkflowApiItem["stage"]) ?? event.toStage} · {formatRelativeTime(event.createdAt)}{event.reason ? ` · ${event.reason}` : ""}</Text>) : null}
  </View>;
}

const styles = StyleSheet.create({
  section: { padding: spacing.lg, gap: spacing.md },
  heading: { fontSize: 16, fontWeight: "700" },
  button: { minHeight: 44, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  record: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.md, gap: spacing.sm },
  input: { borderWidth: 1, borderRadius: radius.md, minHeight: 48, padding: spacing.md, textAlignVertical: "top" },
  modal: { flex: 1, justifyContent: "flex-end" },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,.4)" },
  panel: { maxHeight: "80%", borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, flexGrow: 0 },
});
