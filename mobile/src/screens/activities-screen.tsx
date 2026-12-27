import { AppIcon } from "@/components/AppIcon";
import { useCallback, useEffect, useState } from "react";
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
  type ListRenderItemInfo,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";

import { activitiesApi, type ActivityListItem } from "@/api/endpoints";
import { EmptyState, ErrorState, ListFooter, LoadingState } from "@/components/states";
import { hapticSelection } from "@/lib/haptics";
import { fontSize, lineHeight, radius, spacing } from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";
import type { RootStackParamList } from "@/navigation/types";

type Nav = NativeStackNavigationProp<RootStackParamList>;

const FILTERS = [
  { key: "upcoming", label: "报名中" },
  { key: "mine", label: "我报名的" },
  { key: "organized", label: "我发起的" },
] as const;

const CATEGORY_LABELS: Record<string, string> = {
  sports: "运动",
  music: "音乐",
  study: "学习",
  volunteer: "志愿",
  career: "职业",
  social: "社交",
  other: "其他",
};

const PHASE_LABELS: Record<string, string> = {
  draft: "草稿",
  pending_review: "待审核",
  rejected: "未通过",
  cancelled: "已取消",
  archived: "已归档",
  signup_open: "报名中",
  signup_closed: "报名已截止",
  ongoing: "进行中",
  ended: "已结束",
  completed: "已结束",
};

/**
 * C4 线下活动列表（对齐 Web /activities）。
 *
 * `phase` 全部由服务端按时间派生（报名中 / 已截止 / 进行中 / 已结束），
 * 客户端只做展示；报名与取消在详情页完成，避免列表误触。
 */
export function ActivitiesScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const styles = useStyles();

  const [filter, setFilter] = useState<(typeof FILTERS)[number]["key"]>("upcoming");
  const [items, setItems] = useState<ActivityListItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (next: "reset" | "more", targetFilter = filter) => {
      if (next === "reset") {
        setLoading(true);
        setError(null);
      } else {
        setLoadingMore(true);
      }
      try {
        const page = await activitiesApi.list({
          filter: targetFilter,
          cursor: next === "more" ? cursor : null,
        });
        setItems((prev) => (next === "more" ? [...prev, ...page.items] : page.items));
        setCursor(page.nextCursor);
      } catch {
        if (next === "reset") setError("活动列表加载失败，请稍后重试。");
      } finally {
        setLoading(false);
        setLoadingMore(false);
        setRefreshing(false);
      }
    },
    [cursor, filter],
  );

  useEffect(() => {
    void load("reset", filter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void load("reset", filter);
  }, [filter, load]);

  const openDetail = useCallback(
    (item: ActivityListItem) => {
      hapticSelection();
      navigation.navigate("ActivityDetail", { id: item.id, title: item.title });
    },
    [navigation],
  );

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<ActivityListItem>) => (
      <ActivityCard item={item} onPress={() => openDetail(item)} />
    ),
    [openDetail],
  );

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.tabs}>
        {FILTERS.map((entry) => {
          const active = entry.key === filter;
          return (
            <Pressable
              key={entry.key}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => {
                hapticSelection();
                setFilter(entry.key);
              }}
              style={[styles.tab, active && [styles.tabActive, { backgroundColor: colors.surface }]]}
            >
              <Text style={[styles.tabLabel, { color: active ? colors.text : colors.textSecondary }]}>
                {entry.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {loading ? (
        <LoadingState label="正在加载活动" />
      ) : error ? (
        <ErrorState message={error} onRetry={() => void load("reset", filter)} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand} />
          }
          contentContainerStyle={{
            paddingHorizontal: spacing.lg,
            paddingTop: spacing.sm,
            paddingBottom: insets.bottom + spacing.xxl,
          }}
          ItemSeparatorComponent={() => <View style={{ height: spacing.sm + 2 }} />}
          onEndReachedThreshold={0.4}
          onEndReached={() => {
            if (cursor && !loadingMore) void load("more", filter);
          }}
          ListFooterComponent={
            <ListFooter loading={loadingMore} exhausted={!cursor} exhaustedLabel="没有更多活动了" />
          }
          ListEmptyComponent={
            <EmptyState
              icon="calendar-outline"
              title={filter === "mine" ? "你还没有报名活动" : filter === "organized" ? "你还没有发起活动" : "近期还没有活动"}
              description={
                filter === "organized"
                  ? "在网页版「发起活动」，组织一场线下活动吧。"
                  : "晚点再来看看，或去圈子首页逛逛。"
              }
              actionLabel={filter === "upcoming" ? "刷新看看" : undefined}
              onAction={filter === "upcoming" ? onRefresh : undefined}
            />
          }
        />
      )}
    </View>
  );
}

function ActivityCard({ item, onPress }: { item: ActivityListItem; onPress: () => void }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${item.title}，${PHASE_LABELS[item.phase] ?? ""}`}
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
    >
      <View style={styles.badgeRow}>
        <View style={[styles.badge, { backgroundColor: colors.brandSoft }]}>
          <Text style={[styles.badgeLabel, { color: colors.brandInk }]}>
            {PHASE_LABELS[item.phase] ?? item.phase}
          </Text>
        </View>
        <View style={[styles.badge, { backgroundColor: colors.surfaceMuted }]}>
          <Text style={[styles.badgeLabel, { color: colors.textSecondary }]}>
            {CATEGORY_LABELS[item.category] ?? "其他"}
          </Text>
        </View>
        {item.viewerStatus === "confirmed" ? (
          <View style={[styles.badge, { backgroundColor: colors.successSoft }]}>
            <Text style={[styles.badgeLabel, { color: colors.success }]}>已报名</Text>
          </View>
        ) : null}
        {item.viewerStatus === "waitlisted" ? (
          <View style={[styles.badge, { backgroundColor: colors.warningSoft }]}>
            <Text style={[styles.badgeLabel, { color: colors.warning }]}>候补中</Text>
          </View>
        ) : null}
      </View>
      <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>
        {item.title}
      </Text>
      <Text style={[styles.summary, { color: colors.textSecondary }]} numberOfLines={2}>
        {item.summary}
      </Text>
      <View style={styles.metaRow}>
        <AppIcon name="time-outline" size={13} color={colors.textSecondary} />
        <Text style={[styles.meta, { color: colors.textSecondary }]}>{formatRange(item.startAt, item.endAt)}</Text>
      </View>
      <View style={styles.metaRow}>
        <AppIcon name="location-outline" size={13} color={colors.textSecondary} />
        <Text style={[styles.meta, { color: colors.textSecondary }]} numberOfLines={1}>
          {item.locationName || "地点待定"}
        </Text>
        <Text style={[styles.meta, { color: colors.textTertiary, marginLeft: "auto" }]}>
          {item.signupCount}
          {item.capacity ? `/${item.capacity}` : ""} 人
        </Text>
      </View>
    </Pressable>
  );
}

function formatRange(startAt: string, endAt: string): string {
  const start = new Date(startAt);
  const end = new Date(endAt);
  const date = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    month: "numeric",
    day: "numeric",
    weekday: "short",
  }).format(start);
  const time = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return `${date} ${time.format(start)}–${time.format(end)}`;
}

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    tabs: {
      flexDirection: "row",
      gap: spacing.xxs,
      marginHorizontal: spacing.lg,
      marginTop: spacing.sm,
      padding: spacing.xxs,
      borderRadius: radius.chipBarOuter,
      backgroundColor: colors.surfaceMuted,
    },
    tab: {
      flex: 1,
      minHeight: 36,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: radius.chipBarInner,
    },
    tabActive: { backgroundColor: colors.surface },
    tabLabel: { fontSize: fontSize.footnote, fontWeight: "600" },
    card: {
      borderRadius: radius.xl,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      padding: spacing.lg,
      gap: spacing.xs + 2,
    },
    cardPressed: { opacity: 0.9 },
    badgeRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
    badge: { borderRadius: radius.pill, paddingHorizontal: spacing.sm, paddingVertical: 2 },
    badgeLabel: { fontSize: fontSize.badge + 1, fontWeight: "600" },
    title: { fontSize: fontSize.bodyLarge, fontWeight: "700", lineHeight: lineHeight.bodyLarge },
    summary: { fontSize: fontSize.footnote, lineHeight: lineHeight.footnote },
    metaRow: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
    meta: { fontSize: fontSize.caption, lineHeight: lineHeight.caption },
  });
}
