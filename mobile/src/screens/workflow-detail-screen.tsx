import { useCallback, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useFocusEffect, useRoute, type RouteProp } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAuth } from "@/auth/auth-context";
import { confirm, toast } from "@/components/feedback";
import { ErrorState, LoadingState } from "@/components/states";
import { WorkflowRecord } from "@/components/workflow-actions";
import { useWorkflowDetail, useWorkflowMutation } from "@/hooks/workflows";
import { buildWorkflowActionRequest } from "@/lib/workflow-integrity";
import type { RootStackParamList } from "@/navigation/types";
import { useColors } from "@/theme/ThemeContext";
import { radius, spacing } from "@/theme/tokens";
import type { WorkflowApiDetail, WorkflowActionPresentation } from "../../../lib/workflow-view-model";

/** Existing parties can resolve their collaboration even when its source post is private or hidden. */
export function WorkflowDetailScreen() {
  const { params } = useRoute<RouteProp<RootStackParamList, "WorkflowDetail">>();
  const detail = useWorkflowDetail(params.workflowId);
  useFocusEffect(useCallback(() => { void detail.refetch(); }, [detail.refetch]));
  if (detail.isLoading) return <LoadingState label="正在加载协作" />;
  if (detail.isError || !detail.data) return <ErrorState message={detail.error?.message ?? "协作记录不可用"} onRetry={() => void detail.refetch()} />;
  return <WorkflowDetailBody key={detail.data.id} item={detail.data} refreshing={detail.isFetching} onRefresh={() => void detail.refetch()} />;
}

function WorkflowDetailBody({ item, refreshing, onRefresh }: { item: WorkflowApiDetail; refreshing: boolean; onRefresh: () => void }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const mutation = useWorkflowMutation(item.post.id);
  const [reasonAction, setReasonAction] = useState<WorkflowActionPresentation | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const canInteract = session?.capabilities.canInteract === true;
  const busy = mutation.isPending || refreshing;
  const close = () => { if (!mutation.isPending) { setReasonAction(null); setError(""); } };
  const act = async (action: WorkflowActionPresentation) => {
    if (!canInteract || busy || !item.viewer.availableActions.includes(action.action)) return;
    if (action.requiresReason) { setReason(""); setError(""); setReasonAction(action); return; }
    if (["reject", "decline", "handoff", "submit_completion", "confirm", "confirm_clue", "end"].includes(action.action)) {
      if (!await confirm({ title: action.label, message: action.description, confirmLabel: action.label, danger: action.tone === "danger" })) return;
    }
    try {
      await mutation.mutateAsync(buildWorkflowActionRequest(item, action.action));
      toast("服务端已记录操作。", "success");
    } catch (e) { toast(e instanceof Error ? e.message : "操作失败，请重试。", "error"); }
  };
  const submitReason = async () => {
    if (!reasonAction || busy || !canInteract) return;
    setError("");
    try {
      await mutation.mutateAsync(buildWorkflowActionRequest(item, reasonAction.action, reason));
      setReasonAction(null);
      toast("服务端已记录操作。", "success");
    } catch (e) { setError(e instanceof Error ? e.message : "操作失败，请重试。"); }
  };

  return <View style={{ flex: 1, backgroundColor: colors.surface }}>
    <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.lg, gap: spacing.md }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}>
      <Text style={{ fontSize: 20, fontWeight: "700", color: colors.text }}>{item.post.title}</Text>
      <WorkflowRecord item={item} detailItem={item} disabled={!canInteract || busy} onAction={action => void act(action)} />
    </ScrollView>
    <Modal visible={reasonAction !== null} transparent animationType="slide" onRequestClose={close}>
      <KeyboardAvoidingView style={styles.modal} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <Pressable style={styles.backdrop} onPress={close} accessibilityLabel="关闭协作原因表单" />
        <ScrollView style={[styles.panel, { backgroundColor: colors.surface }]} contentContainerStyle={{ padding: spacing.lg, paddingBottom: Math.max(insets.bottom, spacing.lg), gap: spacing.md }} keyboardShouldPersistTaps="handled">
          <Text style={{ fontSize: 18, fontWeight: "700", color: colors.text }}>{reasonAction?.label}</Text>
          <Text style={{ color: colors.textSecondary }}>{reasonAction?.description}</Text>
          <TextInput accessibilityLabel="取消或退出协作的原因" placeholder="请填写原因" placeholderTextColor={colors.textTertiary} value={reason} onChangeText={setReason} multiline maxLength={300} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
          {error ? <Text accessibilityRole="alert" style={{ color: colors.danger }}>{error}</Text> : null}
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => void submitReason()} style={[styles.button, { backgroundColor: colors.danger, opacity: busy ? .5 : 1 }]}>{mutation.isPending ? <ActivityIndicator color={colors.textInverse} /> : <Text style={{ color: colors.textInverse }}>提交原因</Text>}</Pressable>
          <Pressable accessibilityRole="button" disabled={mutation.isPending} onPress={close} style={styles.button}><Text style={{ color: colors.textSecondary }}>取消</Text></Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  </View>;
}

const styles = StyleSheet.create({
  modal: { flex: 1, justifyContent: "flex-end" },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,.4)" },
  panel: { maxHeight: "80%", flexGrow: 0, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl },
  input: { borderWidth: 1, borderRadius: radius.md, minHeight: 70, padding: spacing.md, textAlignVertical: "top" },
  button: { minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: radius.md, paddingHorizontal: spacing.md },
});
