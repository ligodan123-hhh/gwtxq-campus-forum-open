import { Pressable, StyleSheet, Text, View } from "react-native";

import type { MessageViewModel } from "@/api/types";
import { resolveHref, type ResolvedTarget } from "@/lib/navigation";
import { useColors } from "@/theme/ThemeContext";
import { fontSize, radius, spacing, touchTarget } from "@/theme/tokens";
import type { MessageContentCardViewModel, MessageTaskCardViewModel } from "../../../lib/message-center";

const taskLabels: Record<MessageTaskCardViewModel["taskType"], string> = {
  market: "闲置协作", errand: "校园互助", skills: "技能预约", buddy: "搭子协作", lost: "失物协作",
};
const contentLabels: Record<MessageContentCardViewModel["contentType"], string> = {
  post: "校园动态", market: "闲置商品", errand: "跑腿任务", skills: "技能服务",
  buddy: "搭子招募", lost: "失物信息", treehole: "树洞", topic: "话题",
};
const text = (value: unknown) => typeof value === "string" && value.trim() ? value : undefined;
const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;

function taskFromMetadata(metadata: MessageViewModel["metadata"]): MessageTaskCardViewModel | null {
  const task = record(metadata?.task);
  if (!task || !text(task.taskId) || !text(task.title) || !text(task.status) || !text(task.href) ||
    typeof task.taskType !== "string" || !Object.keys(taskLabels).includes(task.taskType)) return null;
  return {
    taskId: task.taskId as string, taskType: task.taskType as MessageTaskCardViewModel["taskType"],
    title: task.title as string, status: task.status as string, href: task.href as string,
    workflowId: text(task.workflowId), nextStep: text(task.nextStep), place: text(task.place),
  };
}

function contentFromMetadata(metadata: MessageViewModel["metadata"]): MessageContentCardViewModel | null {
  const card = record(metadata?.contentCard);
  if (!card || !text(card.contentId) || !text(card.title) || !text(card.href) ||
    typeof card.contentType !== "string" || !Object.keys(contentLabels).includes(card.contentType) ||
    typeof card.summary !== "string" || typeof card.authorName !== "string" ||
    typeof card.coverTone !== "string" || !["teal", "blue", "gold", "coral", "mint"].includes(card.coverTone)) return null;
  return card as MessageContentCardViewModel;
}

/** Server snapshots supply all wording; opening a card never performs a workflow action. */
export function MessageContextCard({ message, onOpen, onLongPress }: {
  message: MessageViewModel;
  onOpen: (target: ResolvedTarget) => void;
  onLongPress: () => void;
}) {
  const colors = useColors();
  const styles = StyleSheet.create({
    card: { width: 280, maxWidth: "100%", borderRadius: radius.lg, borderWidth: 1, borderColor: colors.borderSoft,
      backgroundColor: colors.surface, padding: spacing.md, gap: spacing.sm },
    source: { color: colors.textSecondary, fontSize: fontSize.caption },
    title: { color: colors.text, fontSize: fontSize.body, lineHeight: 22, fontWeight: "700" },
    status: { color: colors.brandInk, fontSize: fontSize.footnote, lineHeight: 20, fontWeight: "600" },
    detail: { color: colors.textSecondary, fontSize: fontSize.footnote, lineHeight: 20 },
    link: { minHeight: touchTarget, justifyContent: "center" },
    linkText: { color: colors.brandInk, fontSize: fontSize.footnote, fontWeight: "700" },
    pressed: { opacity: 0.8 },
  });
  const task = message.kind === "task" ? taskFromMetadata(message.metadata) : null;
  const card = message.kind === "content" ? contentFromMetadata(message.metadata) : null;

  if (task) {
    const target = resolveHref(task.href);
    const destination = target?.name === "Tasks" || (target?.name === "WorkflowDetail" &&
      (!task.workflowId || task.workflowId === target.params.workflowId)) ? target : null;
    const label = destination?.name === "Tasks" ? "查看协作记录" : "查看协作详情";
    return <View style={styles.card}>
      <Text style={styles.source}>{taskLabels[task.taskType]} · 系统消息</Text>
      <Text style={styles.title}>{task.title}</Text>
      <Text style={styles.status}>{task.status}</Text>
      {task.nextStep && task.nextStep !== task.status ? <Text style={styles.detail}>{task.nextStep}</Text> : null}
      {task.place ? <Text style={styles.detail}>地点：{task.place}</Text> : null}
      {destination ? <Pressable accessibilityRole="button" accessibilityLabel={`${label}：${task.title}`}
        onPress={() => onOpen(destination)} style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
        <Text style={styles.linkText}>{label}</Text>
      </Pressable> : null}
    </View>;
  }

  if (card) {
    const target = resolveHref(card.href);
    const destination = target?.name === "PostDetail" && target.params.postId === card.contentId ? target : null;
    const content = <>
      <Text style={styles.source}>{contentLabels[card.contentType]} · 内容分享</Text>
      <Text style={styles.title}>{card.title}</Text>
      {card.summary ? <Text style={styles.detail}>{card.summary}</Text> : null}
      {card.authorName ? <Text style={styles.source}>来自 @{card.authorName}</Text> : null}
      {destination ? <Text style={styles.linkText}>查看分享内容</Text> : null}
    </>;
    return destination ? <Pressable accessibilityRole="button" accessibilityLabel={`查看分享内容：${card.title}`}
      onPress={() => onOpen(destination)} onLongPress={onLongPress} delayLongPress={260}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}>{content}</Pressable>
      : <Pressable accessibilityRole="button" accessibilityLabel="消息操作" onLongPress={onLongPress} delayLongPress={260}
        style={({ pressed }) => [styles.card, pressed && styles.pressed]}>{content}</Pressable>;
  }

  const fallback = <Text style={styles.detail}>{message.body.trim() || (message.kind === "task" ? "协作消息暂不可用" : "分享内容暂不可用")}</Text>;
  return message.kind === "content" ? <Pressable accessibilityRole="button" accessibilityLabel="消息操作"
    onLongPress={onLongPress} delayLongPress={260} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>{fallback}</Pressable> : <View style={styles.card}>
    {fallback}
  </View>;
}
