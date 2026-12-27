import { AppIcon } from "@/components/AppIcon";
import { useNavigation } from "@react-navigation/native";
import { SmartImage } from "@/components/smart-image";
import { useMemo, useState } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import type { CircleViewModel } from "@/api/types";
import { circlesApi } from "@/api/endpoints";
import { Toast } from "@/components/ui";
import { TAB_BAR_CONTENT_PAD } from "@/components/floating-tab-bar";
import {
  queryKeys,
  useCircleHub,
  useCircles,
} from "@/hooks/queries";
import { hapticLight, hapticSelection } from "@/lib/haptics";
import { fontSize, radius, spacing } from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";

/**
 * 圈子 Tab（2.0 频道化门面）。
 *
 * 三个真实 Tab：功能（六类情绪色大入口卡）/ 我的（我创建的 + 我加入的，双列圈子卡）/
 * 发现（推荐圈子，可加入）。功能卡点击进入对应功能圈页面（FeatureCircle）。
 *
 * W1 已留好数据钩子（useCircleHub/useCircles），这里只做 UI 层升级，不动 API。
 */

type FacetTab = "features" | "mine" | "discover";

type FeatureTile = {
  key: string;
  title: string;
  subtitle: string;
  accent: string;
  icon: string;
  countSuffix: string;
};

const FEATURE_TILES: FeatureTile[] = [
  { key: "market", title: "闲置二手", subtitle: "发布校园闲置，沟通后校内当面交付。", accent: "#E8913A", icon: "pricetag-outline", countSuffix: "条内容" },
  { key: "buddy", title: "寻找搭子", subtitle: "寻找运动、学习和校园活动同行同学。", accent: "#14B8A6", icon: "people-outline", countSuffix: "条内容" },
  { key: "errand", title: "校园即时互助", subtitle: "发布校内临时需求，响应被接受后进入协作聊天。", accent: "#E5585F", icon: "bicycle-outline", countSuffix: "条内容" },
  { key: "skills", title: "同校技能", subtitle: "分享可提供的技能服务，先预约再沟通。", accent: "#3B82F6", icon: "bulb-outline", countSuffix: "条内容" },
  { key: "lost", title: "失物招领", subtitle: "发布丢失或捡到信息，通过站内消息核对。", accent: "#22C55E", icon: "search-outline", countSuffix: "条内容" },
  { key: "treehole", title: "树洞吐槽", subtitle: "匿名表达校园心情，仍受社区规范保护。", accent: "#6366F1", icon: "moon-outline", countSuffix: "条内容" },
];

export function CirclesScreen() {
  const colors = useColors();
  const styles = useStyles();

  const nav = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<FacetTab>("mine");
  const [discoverCategory, setDiscoverCategory] = useState("全部");
  const [discoverQuery, setDiscoverQuery] = useState("");
  const [toast, setToast] = useState<{ visible: boolean; tone: "success" | "info" | "error"; message: string }>({
    visible: false,
    tone: "success",
    message: "",
  });

  const circles = useCircles();
  const hub = useCircleHub();
  const queryClient = useQueryClient();
  const membership = useMutation({
    mutationFn: (input: { slug: string; joined: boolean }) =>
      input.joined ? circlesApi.join(input.slug) : circlesApi.leave(input.slug),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.circles });
    },
  });

  const showToast = (tone: typeof toast.tone, message: string) => {
    setToast({ visible: true, tone, message });
  };

  const myCreated = useMemo(
    () => (circles.data ?? []).filter((c) => c.viewer?.role === "owner"),
    [circles.data],
  );
  const joined = useMemo(
    () => (circles.data ?? []).filter((c) => c.viewer?.joined && c.viewer?.role !== "owner"),
    [circles.data],
  );
  const discoverCategories = useMemo(() => {
    const set = new Set<string>();
    for (const c of circles.data ?? []) if (c.category) set.add(c.category);
    return ["全部", ...[...set].sort()];
  }, [circles.data]);
  const discover = useMemo(() => {
    const q = discoverQuery.trim().toLowerCase();
    return (circles.data ?? [])
      .filter((c) => discoverCategory === "全部" || c.category === discoverCategory)
      .filter((c) => !q || c.name.toLowerCase().includes(q) || (c.description ?? "").toLowerCase().includes(q))
      .sort((a, b) => ((b.stats?.members ?? 0) + 2 * (b.stats?.posts ?? 0)) - ((a.stats?.members ?? 0) + 2 * (a.stats?.posts ?? 0)));
  }, [circles.data, discoverCategory, discoverQuery]);

  const hubCount = (key: string): number | null => {
    const value = (hub.data as Record<string, number> | undefined)?.[key];
    return typeof value === "number" ? value : null;
  };

  const openFeature = (key: string) => {
    hapticSelection();
    nav.navigate("FeatureCircle", { featureType: key });
  };

  const openCircle = (circle: CircleViewModel) => {
    hapticLight();
    nav.navigate("CircleDetail", { slug: circle.slug, name: circle.name });
  };

  const joinCircle = (circle: CircleViewModel) => {
    hapticSelection();
    membership.mutate(
      { slug: circle.slug, joined: true },
      {
        onSuccess: () => showToast("success", `已加入 ${circle.name}`),
        onError: (e) => showToast("error", (e as Error).message || "加入失败，请稍后重试"),
      },
    );
  };

  const createCircle = () => {
    hapticSelection();
    nav.navigate("CreateCircle");
  };

  return (
    <View style={styles.root}>
      {/* top bar */}
      <View style={[styles.topbar, { paddingTop: insets.top + spacing.sm }]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.topbarTitle}>圈子</Text>
          <Text style={styles.topbarSub}>找到你的同好圈</Text>
        </View>
        <Pressable
          onPress={() => nav.navigate("Search")}
          style={styles.searchBtn}
          accessibilityRole="button"
          accessibilityLabel="搜索"
        >
          <AppIcon name="search" size={20} color={colors.text} />
        </Pressable>
      </View>

      {/* segmented tabs */}
      <View style={styles.segmentWrap}>
        {(
          [
            { key: "features", label: "功能" },
            { key: "mine", label: `我的` },
            { key: "discover", label: "发现" },
          ] as Array<{ key: FacetTab; label: string }>
        ).map((t) => {
          const active = tab === t.key;
          return (
            <Pressable
              key={t.key}
              onPress={() => {
                hapticSelection();
                setTab(t.key);
              }}
              style={[styles.segmentBtn, active && styles.segmentBtnActive]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.segmentText, active && styles.segmentTextActive]}>{t.label}</Text>
            </Pressable>
          );
        })}
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: insets.bottom + TAB_BAR_CONTENT_PAD }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={circles.isRefetching}
            onRefresh={() => void circles.refetch()}
          />
        }
      >
        {tab === "features" ? (
          <View style={styles.tileGrid}>
            {FEATURE_TILES.map((tile) => {
              const count = hubCount(tile.key);
              return (
                <Pressable
                  key={tile.key}
                  onPress={() => openFeature(tile.key)}
                  style={({ pressed }) => [styles.tile, pressed && { opacity: 0.9 }]}
                  accessibilityRole="button"
                >
                  <View style={[styles.tileCover, { backgroundColor: tile.accent }]}>
                    <View style={styles.tileIconCircle}>
                      <AppIcon name={tile.icon} size={22} color="#fff" />
                    </View>
                    {count !== null ? (
                      <View style={styles.tilePill}>
                        <Text style={styles.tilePillText}>{count} {tile.countSuffix}</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.tileTitle}>{tile.title}</Text>
                  <Text style={styles.tileSub} numberOfLines={1}>{tile.subtitle}</Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {tab === "mine" ? (
          <View style={styles.mineWrap}>
            {/* 我创建的 */}
            <View style={styles.sectionHeadRow}>
              <Text style={styles.sectionTitle}>我创建的 ({myCreated.length})</Text>
            </View>
            <View style={styles.circleGrid}>
              <Pressable
                onPress={createCircle}
                style={({ pressed }) => [styles.createTile, pressed && { backgroundColor: colors.brandSoft }]}
                accessibilityRole="button"
                accessibilityLabel="创建圈子"
              >
                <AppIcon name="add" size={26} color={colors.brand} />
                <Text style={styles.createText}>创建圈子</Text>
              </Pressable>
              {myCreated.map((c) => (
                <CircleCard key={c.id} circle={c} role="owner" onPress={() => openCircle(c)} />
              ))}
            </View>

            {/* 我加入的 */}
            <Text style={[styles.sectionTitle, { marginTop: spacing.lg }]}>
              我加入的 ({joined.length})
            </Text>
            <View style={styles.circleGrid}>
              {joined.map((c) => (
                <CircleCard key={c.id} circle={c} role="member" onPress={() => openCircle(c)} />
              ))}
            </View>
            {circles.isLoading ? <Text style={styles.loadingText}>加载中…</Text> : null}
          </View>
        ) : null}

        {tab === "discover" ? (
          <View style={styles.mineWrap}>
            <TextInput
              value={discoverQuery}
              onChangeText={setDiscoverQuery}
              placeholder="搜索圈子名称或简介"
              placeholderTextColor={colors.textTertiary}
              style={styles.discSearch}
              accessibilityLabel="搜索圈子"
            />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipRow}
            >
              {discoverCategories.map((label) => {
                const active = label === discoverCategory;
                return (
                  <Pressable
                    key={label}
                    onPress={() => {
                      hapticSelection();
                      setDiscoverCategory(label);
                    }}
                    style={[styles.discChip, active && styles.discChipActive]}
                  >
                    <Text style={[styles.discChipText, active && styles.discChipTextActive]}>{label}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <View style={styles.circleGrid}>
              {discover.map((c) => (
                <CircleCard
                  key={c.id}
                  circle={c}
                  role={c.viewer?.joined ? (c.viewer?.role === "owner" ? "owner" : "member") : "none"}
                  onPress={() => openCircle(c)}
                  onJoin={() => joinCircle(c)}
                />
              ))}
            </View>
          </View>
        ) : null}
      </ScrollView>

      <Toast
        visible={toast.visible}
        tone={toast.tone}
        message={toast.message}
        onDismiss={() => setToast((t) => ({ ...t, visible: false }))}
      />
    </View>
  );
}

/* --------------------------------------------------------- circle card --- */

function CircleCard({
  circle,
  role,
  onPress,
  onJoin,
}: {
  circle: CircleViewModel;
  role: "owner" | "member" | "none";
  onPress: () => void;
  onJoin?: () => void;
}) {
  const styles = useStyles();

  const initials = circle.name.slice(0, 1);
  const cover = circle.avatarUrl ?? null;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.circleCard, pressed && { opacity: 0.92 }]}
      accessibilityRole="button"
    >
      <View style={styles.circleHead}>
        <View style={styles.circleAvatar}>
          {cover ? (
            <SmartImage
              uri={cover}
              kind="circle"
              title={circle.name}
              contentFit="cover"
              iconSize={22}
              style={styles.circleAvatarImg}
            />
          ) : (
            <Text style={styles.circleInitials}>{initials}</Text>
          )}
        </View>
        <View style={{ flex: 1 }}>
          <View style={styles.circleNameRow}>
            <Text style={styles.circleName} numberOfLines={1}>{circle.name}</Text>
            {role !== "none" ? (
              <View style={[styles.rolePill, role === "owner" ? styles.rolePillOwner : styles.rolePillMember]}>
                <Text style={[styles.rolePillText, role === "owner" && styles.rolePillTextOwner]}>
                  {role === "owner" ? "圈主" : "成员"}
                </Text>
              </View>
            ) : null}
          </View>
          <Text style={styles.circleStats}>
            {circle.stats?.members ?? 0} 位成员 · {circle.stats?.posts ?? 0} 条内容
          </Text>
        </View>
      </View>
      <Text style={styles.circleDesc} numberOfLines={2}>{circle.description}</Text>
      <View style={styles.circleFoot}>
        <Text style={styles.circleCategory} numberOfLines={1}>{circle.category ?? "校园讨论"}</Text>
        {role === "none" && onJoin ? (
          <Pressable
            onPress={onJoin}
            style={styles.joinCircleBtn}
            hitSlop={4}
            accessibilityRole="button"
            accessibilityLabel={`加入 ${circle.name}`}
          >
            <Text style={styles.joinCircleBtnText}>+ 加入</Text>
          </Pressable>
        ) : null}
      </View>
    </Pressable>
  );
}

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  topbar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
  },
  topbarTitle: { fontSize: 28, fontWeight: "800", color: colors.text },
  topbarSub: { marginTop: 2, fontSize: fontSize.caption, color: colors.textTertiary },
  searchBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.surfaceMuted,
    alignItems: "center",
    justifyContent: "center",
  },
  segmentWrap: {
    flexDirection: "row",
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    padding: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: radius.pill,
    alignItems: "center",
  },
  segmentBtnActive: { backgroundColor: colors.surface },
  segmentText: { fontSize: fontSize.footnote, color: colors.textSecondary, fontWeight: "600" },
  segmentTextActive: { color: colors.text, fontWeight: "700" },

  // feature tiles
  tileGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    padding: spacing.md,
    gap: spacing.md,
  },
  tile: { width: "47.5%" },
  tileCover: {
    aspectRatio: 1.55,
    borderRadius: radius.lg,
    padding: spacing.md,
    justifyContent: "space-between",
  },
  tileIconCircle: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: "rgba(255,255,255,0.25)",
    alignItems: "center",
    justifyContent: "center",
  },
  tilePill: {
    alignSelf: "flex-end",
    backgroundColor: "rgba(255,255,255,0.92)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  tilePillText: { fontSize: 11, fontWeight: "700", color: "#2A2F33" },
  tileTitle: { marginTop: spacing.xs, fontSize: fontSize.body, fontWeight: "700", color: colors.text },
  tileSub: { fontSize: fontSize.caption, color: colors.textTertiary },

  // mine / discover
  mineWrap: { paddingHorizontal: spacing.md, paddingTop: spacing.sm },
  sectionHeadRow: { flexDirection: "row", alignItems: "center" },
  sectionTitle: { fontSize: fontSize.bodyLarge, fontWeight: "800", color: colors.text },
  loadingText: { marginTop: spacing.md, fontSize: fontSize.caption, color: colors.textTertiary },
  circleGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.md,
    marginTop: spacing.sm,
  },
  createTile: {
    width: "47.5%",
    aspectRatio: 1.05,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderStyle: "dashed",
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
  },
  createText: { fontSize: fontSize.footnote, fontWeight: "700", color: colors.brand },
  circleCard: {
    width: "47.5%",
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
  },
  circleHead: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  circleAvatar: {
    width: 46,
    height: 46,
    borderRadius: radius.lg,
    backgroundColor: colors.brandSoft,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  circleAvatarImg: { width: "100%", height: "100%" },
  circleInitials: { fontSize: fontSize.bodyLarge, fontWeight: "800", color: colors.brandInk },
  circleNameRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  circleName: { flex: 1, fontSize: fontSize.footnote, fontWeight: "700", color: colors.text },
  rolePill: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: radius.sm },
  rolePillOwner: { backgroundColor: colors.brandSoft },
  rolePillMember: { backgroundColor: colors.surfaceMuted },
  rolePillText: { fontSize: 9, fontWeight: "700", color: colors.textSecondary },
  rolePillTextOwner: { color: colors.brandInk },
  circleStats: { marginTop: 2, fontSize: 10, color: colors.textTertiary },
  circleDesc: {
    marginTop: spacing.sm,
    fontSize: fontSize.caption,
    color: colors.textSecondary,
    lineHeight: 17,
  },
  circleFoot: {
    marginTop: spacing.sm,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  circleCategory: { fontSize: fontSize.caption, color: colors.textTertiary, flexShrink: 1 },
  joinCircleBtn: {
    paddingHorizontal: spacing.md,
    height: 32,
    borderRadius: radius.pill,
    backgroundColor: colors.brand,
    alignItems: "center",
    justifyContent: "center",
  },
  joinCircleBtnText: { fontSize: 12, fontWeight: "700", color: colors.textInverse },

  discSearch: {
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    fontSize: fontSize.body,
    color: colors.text,
    marginBottom: spacing.xs,
  },
  chipRow: { gap: spacing.xs, paddingVertical: spacing.xs, alignItems: "center" },
  discChip: {
    height: 32,
    justifyContent: "center",
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  discChipActive: { backgroundColor: colors.brandSoft, borderColor: colors.brand },
  discChipText: { fontSize: fontSize.caption, color: colors.textSecondary },
  discChipTextActive: { color: colors.brandInk, fontWeight: "700" },
  });
}
