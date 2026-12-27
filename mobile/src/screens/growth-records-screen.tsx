import { useMemo } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppIcon } from "@/components/AppIcon";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { useMyGrowth } from "@/hooks/queries";
import { fontSize, lineHeight, radius, spacing } from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";
import type { GrowthEvent } from "@/api/types";

const EVENT_LABELS: Record<string, string> = {
  post: "发布内容",
  comment: "评论互动",
  like_received: "收到点赞",
  valid_comment: "有效评论",
  workflow_review: "协作评价",
  badge: "获得徽章",
  verification: "校园认证",
  check_in: "活动签到",
  activity_signup: "报名活动",
  first_post_created: "发布第一条内容",
  first_comment_created: "第一次回应同学",
  identity_verified: "完成有效身份认证",
  workflow_completed: "完成校园协作",
  activity_checked_in: "活动签到",
};

function eventLabel(type: string) {
  return EVENT_LABELS[type] ?? type.replace(/_/g, " ");
}

function formatOccurredAt(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function GrowthRecordsScreen() {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const growth = useMyGrowth();
  const summary = growth.data?.summary;
  const events = useMemo<GrowthEvent[]>(
    () => [...(growth.data?.events ?? [])].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)),
    [growth.data?.events],
  );

  if (growth.isLoading) return <LoadingState label="正在读取成长记录" />;
  if (growth.isError) {
    return (
      <ErrorState
        message="成长记录读取失败，检查网络后再试一次。"
        onRetry={() => void growth.refetch()}
      />
    );
  }

  return (
    <FlatList
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{
        padding: spacing.lg,
        paddingBottom: insets.bottom + spacing.xxl,
        gap: spacing.sm,
      }}
      data={events}
      keyExtractor={(item) => item.id}
      refreshControl={
        <RefreshControl
          refreshing={growth.isRefetching}
          onRefresh={() => void growth.refetch()}
          tintColor={colors.brand}
        />
      }
      ListHeaderComponent={
        <View style={[styles.summaryCard, { backgroundColor: colors.surface, borderColor: colors.borderSoft }]}>
          <View style={styles.summaryHead}>
            <View>
              <Text style={[styles.stage, { color: colors.brandInk }]}>{summary?.stage ?? "成长中"}</Text>
              <Text style={[styles.score, { color: colors.textSecondary }]}>
                {summary?.score ?? 0} 成长值
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="返回"
              onPress={() => navigation.goBack()}
              style={[styles.close, { borderColor: colors.border }]}
            >
              <AppIcon name="close" size={16} color={colors.textSecondary} />
            </Pressable>
          </View>
          {summary?.nextStage ? (
            <Text style={[styles.hint, { color: colors.textTertiary }]}>
              距「{summary.nextStage}」还差 {summary.remaining ?? 0} 成长值
            </Text>
          ) : (
            <Text style={[styles.hint, { color: colors.textTertiary }]}>当前已达最高阶段</Text>
          )}
        </View>
      }
      ListEmptyComponent={<EmptyState title="还没有成长记录" description="发布内容、认真评论、参与活动都会记在这里" />}
      renderItem={({ item }) => (
        <View style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.borderSoft }]}>
          <View style={[styles.iconWrap, { backgroundColor: colors.surfaceMuted }]}>
            <AppIcon name="trending-up" size={16} color={colors.brand} />
          </View>
          <View style={styles.rowBody}>
            <Text style={[styles.rowTitle, { color: colors.text }]} numberOfLines={1}>
              {item.description || eventLabel(item.type)}
            </Text>
            <Text style={[styles.rowMeta, { color: colors.textTertiary }]}>
              {formatOccurredAt(item.occurredAt)}
            </Text>
          </View>
          <Text style={[styles.points, { color: item.points >= 0 ? colors.success : colors.danger }]}>
            {item.points >= 0 ? `+${item.points}` : item.points}
          </Text>
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  summaryCard: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.lg,
    gap: spacing.xs,
    marginBottom: spacing.sm,
  },
  summaryHead: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" },
  stage: { fontSize: fontSize.h2, fontWeight: "800" },
  score: { fontSize: fontSize.caption, fontWeight: "700", marginTop: 2 },
  hint: { fontSize: fontSize.caption, lineHeight: lineHeight.caption },
  close: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.full, padding: 8 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  iconWrap: { width: 32, height: 32, borderRadius: radius.full, alignItems: "center", justifyContent: "center" },
  rowBody: { flex: 1, gap: 2 },
  rowTitle: { fontSize: fontSize.body, fontWeight: "600" },
  rowMeta: { fontSize: fontSize.caption },
  points: { fontSize: fontSize.body, fontWeight: "800" },
});
