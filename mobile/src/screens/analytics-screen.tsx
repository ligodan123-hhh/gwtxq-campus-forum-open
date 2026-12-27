import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { useCreatorAnalytics } from "@/hooks/queries";
import { fontSize, lineHeight, radius, spacing } from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";

function formatDate(iso?: string) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}

export function CreatorAnalyticsScreen() {
  const insets = useSafeAreaInsets();
  const analytics = useCreatorAnalytics();
  const colors = useColors();
  const styles = useStyles();
  const navigation = useNavigation<any>();
  const totals = analytics.data?.totals;
  const items = analytics.data?.items ?? [];

  const stats = totals
    ? [
        { label: "浏览", value: totals.impressions },
        { label: "打开", value: totals.opens },
        { label: "获赞", value: totals.likes },
        { label: "评论", value: totals.comments },
        { label: "收藏", value: totals.saves },
      ]
    : [];

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xxl }}
      refreshControl={
        <RefreshControl
          refreshing={analytics.isRefetching}
          onRefresh={() => void analytics.refetch()}
          tintColor={colors.brand}
        />
      }
    >
      {analytics.isLoading ? (
        <LoadingState label="正在加载创作数据" />
      ) : analytics.isError ? (
        <ErrorState message={(analytics.error as Error).message} onRetry={() => void analytics.refetch()} />
      ) : (
        <>
          <View style={styles.totalsCard}>
            {stats.map((s) => (
              <View key={s.label} style={styles.totalsCell}>
                <Text style={styles.totalsValue}>{s.value}</Text>
                <Text style={styles.totalsLabel}>{s.label}</Text>
              </View>
            ))}
          </View>

          <Pressable onPress={() => navigation.navigate("Compose")} style={({ pressed }) => [styles.cta, pressed && { opacity: 0.85 }]}>
            <Text style={styles.ctaText}>去发布新内容</Text>
          </Pressable>
          <Text style={styles.sectionTitle}>内容表现 · 按互动排序</Text>
          {items.length === 0 ? (
            <EmptyState icon="bar-chart-outline" title="还没有数据" description="发布内容后，这里会展示每篇的表现。" />
          ) : (
            <View style={styles.card}>
              {(() => {
                const ranked = items
                  .slice()
                  .sort((a, b) => b.likes + b.comments + b.saves - (a.likes + a.comments + a.saves));
                const maxEng = Math.max(1, ...ranked.map((x) => x.likes + x.comments + x.saves));
                return ranked.map((it, i) => {
                  const engagement = it.likes + it.comments + it.saves;
                  return (
                    <Pressable key={it.postId} onPress={() => navigation.navigate("PostDetail", { postId: it.postId })} style={({ pressed }) => [styles.itemRow, i !== 0 && styles.rowBorder, pressed && styles.rowPressed]}>
                      <View style={styles.itemMain}>
                        <Text style={styles.itemTitle} numberOfLines={1}>
                          <Text style={styles.itemRank}>#{i + 1} </Text>
                          {it.title}
                        </Text>
                        <Text style={styles.itemDate}>{formatDate(it.publishedAt)}</Text>
                        <View style={styles.engageTrack}>
                          <View
                            style={[styles.engageFill, { width: `${Math.round((engagement / maxEng) * 100)}%` }]}
                          />
                        </View>
                      </View>
                      <View style={styles.itemStats}>
                        <Text style={styles.itemStat}>浏览 {it.impressions}</Text>
                        <Text style={styles.itemStat}>赞 {it.likes}</Text>
                        <Text style={styles.itemStat}>评 {it.comments}</Text>
                        <Text style={styles.itemStat}>藏 {it.saves}</Text>
                      </View>
                    </Pressable>
                  );
                });
              })()}
            </View>
          )}
        </>
      )}
    </ScrollView>
  );
}

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  totalsCard: {
    flexDirection: "row",
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: spacing.lg,
    marginBottom: spacing.lg,
  },
  totalsCell: { flex: 1, alignItems: "center", gap: 2 },
  totalsValue: { fontSize: fontSize.h2, fontWeight: "800", color: colors.text },
  totalsLabel: { fontSize: fontSize.caption, color: colors.textSecondary },
  sectionTitle: {
    fontSize: fontSize.body,
    fontWeight: "800",
    color: colors.text,
    marginBottom: spacing.sm,
    marginLeft: spacing.xs,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
  },
  rowPressed: { backgroundColor: "rgba(0,0,0,0.03)" },
  cta: { height: 44, borderRadius: radius.lg, backgroundColor: colors.brand, alignItems: "center", justifyContent: "center", marginBottom: spacing.lg },
  ctaText: { color: colors.textInverse, fontWeight: "700", fontSize: fontSize.body },
  itemRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
  },
  rowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  itemMain: { flex: 1, gap: 3 },
  itemTitle: { fontSize: fontSize.body, fontWeight: "700", color: colors.text },
  itemRank: { color: colors.brandInk, fontWeight: "800" },
  itemDate: { fontSize: fontSize.badge, color: colors.textTertiary },
  engageTrack: { marginTop: 3, height: 4, borderRadius: radius.full, backgroundColor: colors.surfaceMuted, overflow: "hidden" },
  engageFill: { height: "100%", backgroundColor: colors.brand, borderRadius: radius.full },
  itemStats: { flexDirection: "row", gap: spacing.sm },
  itemStat: { fontSize: fontSize.caption, color: colors.textSecondary, lineHeight: lineHeight.caption },
  });
}
