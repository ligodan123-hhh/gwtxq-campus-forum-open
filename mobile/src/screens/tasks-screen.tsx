import { AppIcon } from "@/components/AppIcon";
import { useCallback, useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { useMyMissions } from "@/hooks/queries";
import { useTaskCenter } from "@/hooks/task-center";
import { accents, fontSize, lineHeight, radius, spacing } from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";
import type { MissionView } from "@/api/types";
import { missionRewardGranted } from "@/lib/workflow-integrity";
import { createWorkflowTaskViewModel, type WorkflowTaskBucket, type WorkflowTaskViewModel } from "../../../lib/workflow-view-model";
import { mergeWorkflowTaskPages } from "../../../lib/task-pagination";

const TASK_SECTIONS: Array<{ key: WorkflowTaskBucket; label: string; empty: string }> = [
  { key: "pending", label: "待我处理", empty: "目前没有等待你处理的协作" },
  { key: "active", label: "协作中", empty: "目前没有正在进行的协作" },
  { key: "completed", label: "已结束", empty: "目前没有已结束的协作" },
];

export function TasksScreen() {
  const insets = useSafeAreaInsets();
  const missions = useMyMissions();
  const tasks = useTaskCenter();
  const [active, setActive] = useState<WorkflowTaskBucket>("pending");
  const colors = useColors();
  const styles = useStyles();
  useFocusEffect(useCallback(() => { void tasks.refetch(); void missions.refetch(); }, [tasks.refetch, missions.refetch]));

  const missionItems = missions.data?.items ?? [];
  const activeMissions = missionItems.filter((m) => m.status !== "completed");
  const doneMissions = missionItems.filter((m) => m.status === "completed");
  const views = useMemo(() => mergeWorkflowTaskPages(tasks.data?.pages).map(createWorkflowTaskViewModel), [tasks.data?.pages]);
  const hasTaskSnapshot = Boolean(tasks.data?.pages.length);
  const visible = views.filter(view => view.bucket === active);
  const section = TASK_SECTIONS.find(item => item.key === active)!;

  return (
    <View style={styles.flexWrap}>
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xxl }}
      refreshControl={
        <RefreshControl
          refreshing={missions.isRefetching || tasks.isRefetching}
          onRefresh={() => {
            void missions.refetch();
            void tasks.refetch();
          }}
          tintColor={colors.brand}
        />
      }
    >
      <View style={styles.sectionHeader}>
        <Text style={[styles.sectionTitle, styles.headerTitle]}>校园协作</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="刷新协作" disabled={tasks.isFetching} onPress={() => void tasks.refetch()} style={styles.textButton}>
          <Text style={styles.buttonText}>{tasks.isRefetching ? "刷新中…" : "刷新协作"}</Text>
        </Pressable>
      </View>
      <Text style={styles.sectionHint}>处理预留、接单、预约、交接与双方确认</Text>
      <View style={styles.taskTabs}>
        {TASK_SECTIONS.map(item => (
          <Pressable key={item.key} accessibilityRole="tab" accessibilityState={{ selected: active === item.key }} onPress={() => setActive(item.key)} style={[styles.taskTab, active === item.key && styles.selectedTab]}>
            <Text style={[styles.taskTabText, active === item.key && styles.selectedTabText]}>{item.label} {views.filter(view => view.bucket === item.key).length}</Text>
          </Pressable>
        ))}
      </View>
      {hasTaskSnapshot ? <Text style={styles.sectionHint}>已加载 {views.length} 条协作 · {tasks.hasNextPage ? "还有更多" : "已全部加载"}，分组数字仅统计已加载记录</Text> : null}
      {tasks.isRefetchError && hasTaskSnapshot ? (
        <View style={styles.warning}>
          <Text accessibilityRole="alert" style={styles.warningText}>刷新失败，已保留上次记录，请刷新后确认最新状态。</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="重试刷新协作" disabled={tasks.isFetching} onPress={() => void tasks.refetch()} style={styles.textButton}><Text style={styles.buttonText}>重试刷新</Text></Pressable>
        </View>
      ) : null}
      {tasks.isLoading ? (
        <LoadingState label="正在加载校园协作" />
      ) : tasks.isError && !hasTaskSnapshot ? (
        <ErrorState message={tasks.error.message} onRetry={() => void tasks.refetch()} />
      ) : visible.length ? (
        <View style={styles.card}>
          {visible.map((view, i) => <CollabRow key={view.raw.id} view={view} border={i !== 0} />)}
        </View>
      ) : (
        <EmptyState icon="hand-left-outline" title={tasks.hasNextPage ? "已加载记录中暂无此类协作" : section.empty} description={tasks.hasNextPage ? "继续加载后续记录，查看更早的协作。" : "在功能圈与同学建立协作后，会出现在这里。"} />
      )}
      {hasTaskSnapshot && tasks.hasNextPage ? (
        <View style={styles.pagination}>
          {tasks.isFetchNextPageError ? <Text accessibilityRole="alert" style={styles.warningText}>后续协作加载失败，已加载记录仍可查看。</Text> : null}
          <Pressable accessibilityRole="button" accessibilityLabel={tasks.isFetchNextPageError ? "重试加载更多协作" : "加载更多协作"} disabled={tasks.isFetching} onPress={() => void tasks.fetchNextPage()} style={({ pressed }) => [styles.loadMoreButton, pressed && { backgroundColor: colors.brandSoft }, tasks.isFetching && { opacity: 0.6 }]}>
            <Text style={styles.buttonText}>{tasks.isFetchingNextPage ? "加载中…" : tasks.isFetchNextPageError ? "重试加载更多" : "加载更多协作"}</Text>
          </Pressable>
        </View>
      ) : null}

      <Text style={styles.sectionTitle}>成长任务</Text>
      {missions.isError && missions.data ? (
        <View style={styles.warning}>
          <Text accessibilityRole="alert" style={styles.warningText}>成长任务刷新失败，已保留上次记录。</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="重试成长任务" disabled={missions.isFetching} onPress={() => void missions.refetch()} style={styles.textButton}><Text style={styles.buttonText}>重试刷新</Text></Pressable>
        </View>
      ) : null}
      {missions.isLoading ? (
        <LoadingState label="正在加载成长任务" />
      ) : missions.isError && !missions.data ? (
        <ErrorState message={missions.error.message} onRetry={() => void missions.refetch()} />
      ) : (
          <View style={styles.card}>
            {activeMissions.length === 0 ? (
              <Text style={styles.emptyLine}>当前没有进行中的任务</Text>
            ) : (
              activeMissions.map((m, i) => (
                <MissionRow key={m.code} mission={m} border={i !== 0} />
              ))
            )}
            {doneMissions.map((m, i) => (
              <MissionRow
                key={m.code}
                mission={m}
                border={activeMissions.length + i !== 0}
              />
            ))}
          </View>
      )}
    </ScrollView>
    </View>
  );
}

function MissionRow({
  mission,
  border,
}: {
  mission: MissionView;
  border: boolean;
}) {
  const colors = useColors();
  const styles = useStyles();
  const done = mission.status === "completed";
  const rewardGranted = missionRewardGranted(mission);
  const cadenceLabel = mission.cadence === "daily" ? "每日" : mission.cadence === "weekly" ? "每周" : "长期";
  return (
    <View style={[styles.missionRow, border && styles.rowBorder]}>
      <View style={[styles.statusDot, { backgroundColor: done ? colors.brand : accents.gold.base }]}>
        <AppIcon
          name={done ? "checkmark" : "time-outline"}
          size={13}
          color={done ? "#fff" : accents.gold.ink}
        />
      </View>
      <View style={styles.missionBody}>
        <View style={styles.missionTop}>
          <Text style={[styles.missionTitle, done && styles.doneText]} numberOfLines={1}>
            {mission.title}
          </Text>
          <Text style={styles.missionProgress}>
            {mission.progress}/{mission.target}
          </Text>
        </View>
        <Text style={styles.missionDesc} numberOfLines={2}>
          {mission.description}
        </Text>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${Math.min(100, mission.percent)}%` }]} />
        </View>
        <View style={styles.missionMetaRow}>
          <Text style={styles.cadenceText}>{cadenceLabel}</Text>
          {mission.reward?.label ? (
            <Text style={[styles.rewardText, rewardGranted && { color: colors.success }]}>
              {rewardGranted ? `已发放 · ${mission.reward.label}` : `奖励 · ${mission.reward.label}`}
            </Text>
          ) : null}
        </View>
      </View>
    </View>
  );
}

function CollabRow({ view, border }: { view: WorkflowTaskViewModel; border: boolean }) {
  const colors = useColors();
  const styles = useStyles();
  const navigation = useNavigation<any>();
  const task = view.raw;
  const needsAction = view.bucket === "pending";
  const counterpart = task.counterpart?.nickname ?? task.owner?.nickname ?? "同学";
  const open = () => {
    navigation.navigate("WorkflowDetail", { workflowId: task.id });
  };
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${task.post.title}，${view.statusLabel}，查看协作详情`} onPress={open} style={({ pressed }) => [styles.collabRow, border && styles.rowBorder, pressed && { backgroundColor: colors.brandSoft }]}>
      <View style={styles.collabMain}>
        <View style={styles.collabTitleRow}>
          <View style={styles.entityChip}>
            <Text style={styles.entityChipText}>
              {view.typeLabel}
            </Text>
          </View>
          {needsAction ? (
            <View style={styles.needsChip}>
              <Text style={styles.needsChipText}>待处理</Text>
            </View>
          ) : null}
        </View>
        <Text style={styles.collabTitle} numberOfLines={1}>
          {task.post?.title ?? "协作"}
        </Text>
        <Text style={styles.collabMeta} numberOfLines={1}>
          {counterpart} · {view.statusLabel}
        </Text>
        <Text style={styles.collabMeta}>{view.nextStep}</Text>
      </View>
      <AppIcon name="chevron-forward" size={18} color={colors.textTertiary} />
    </Pressable>
  );
}

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  headerTitle: { marginTop: 0, marginBottom: 0 },
  sectionHint: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, color: colors.textSecondary, marginBottom: spacing.sm },
  taskTabs: { flexDirection: "row", backgroundColor: colors.surfaceMuted, borderRadius: radius.md, padding: 4, marginBottom: spacing.sm },
  taskTab: { flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", paddingHorizontal: 4, borderRadius: radius.sm },
  selectedTab: { backgroundColor: colors.surface },
  taskTabText: { color: colors.textSecondary, fontSize: fontSize.caption, fontWeight: "700" },
  selectedTabText: { color: colors.brand },
  textButton: { minHeight: 44, paddingHorizontal: spacing.sm, justifyContent: "center", alignItems: "center" },
  buttonText: { color: colors.brand, fontSize: fontSize.caption, fontWeight: "700" },
  warning: { padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.warningSoft, marginBottom: spacing.sm },
  warningText: { color: colors.textSecondary, fontSize: fontSize.caption, lineHeight: lineHeight.caption },
  pagination: { alignItems: "center", gap: spacing.sm, marginBottom: spacing.lg },
  loadMoreButton: { minHeight: 44, paddingHorizontal: spacing.lg, borderRadius: radius.md, justifyContent: "center", borderWidth: 1, borderColor: colors.border },
  sectionTitle: {
    fontSize: fontSize.body,
    fontWeight: "800",
    color: colors.text,
    marginTop: spacing.sm,
    marginBottom: spacing.sm,
    marginLeft: spacing.xs,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
    marginBottom: spacing.lg,
  },
  emptyLine: { padding: spacing.lg, fontSize: fontSize.caption, color: colors.textTertiary },
  rowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  missionRow: { flexDirection: "row", gap: spacing.md, padding: spacing.md },
  statusDot: {
    width: 24,
    height: 24,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  missionBody: { flex: 1, gap: 4 },
  missionTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  missionTitle: { flex: 1, fontSize: fontSize.body, fontWeight: "700", color: colors.text },
  doneText: { color: colors.textTertiary },
  missionProgress: { fontSize: fontSize.caption, color: colors.textSecondary, fontWeight: "700" },
  missionDesc: { fontSize: fontSize.caption, color: colors.textSecondary, lineHeight: lineHeight.caption },
  progressTrack: {
    marginTop: 2,
    height: 5,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceMuted,
    overflow: "hidden",
  },
  progressFill: { height: "100%", backgroundColor: colors.brand, borderRadius: radius.full },
  flexWrap: { flex: 1, backgroundColor: colors.background },
  missionMetaRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: 2 },
  cadenceText: { fontSize: fontSize.badge, color: colors.textTertiary },
  rewardText: { fontSize: fontSize.badge, color: colors.textSecondary, fontWeight: "600" },
  claimBtn: {
    marginLeft: "auto",
    fontSize: fontSize.caption,
    fontWeight: "800",
    color: colors.textInverse,
    backgroundColor: colors.brand,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  collabRow: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: spacing.sm, padding: spacing.md },
  collabMain: { flex: 1, gap: 4 },
  collabTitleRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  entityChip: { backgroundColor: accents.teal.soft, borderRadius: radius.sm, paddingHorizontal: 8, paddingVertical: 2 },
  entityChipText: { fontSize: fontSize.badge, color: accents.teal.ink, fontWeight: "700" },
  needsChip: { backgroundColor: accents.coral.soft, borderRadius: radius.sm, paddingHorizontal: 8, paddingVertical: 2 },
  needsChipText: { fontSize: fontSize.badge, color: accents.coral.ink, fontWeight: "700" },
  collabTitle: { fontSize: fontSize.body, fontWeight: "700", color: colors.text },
  collabMeta: { fontSize: fontSize.caption, color: colors.textTertiary },
  });
}
