import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type ListRenderItemInfo,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation, useRoute } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { BottomTabNavigationProp } from "@react-navigation/bottom-tabs";
import { AppIcon } from "@/components/AppIcon";

import type { ContentViewModel } from "@/api/types";
import { request } from "@/api/client";
import {
  AnnouncementBanner,
  BrandHeader,
  CampusLiveCard,
  ComposeEntry,
  FirstTimeOnboardingCard,
  type OnboardingShortcutKey,
  UnderlineTabs,
} from "@/components/blocks";
import { ContentFilterSheet } from "@/components/content-filter-sheet";
import {
  ComfortableFeedCard,
  DenseFeedCard,
  FeedModeToggle,
  WaterfallFeedCard,
} from "@/components/home-feed";
import { TAB_BAR_CONTENT_PAD } from "@/components/floating-tab-bar";
import { EmptyState, ErrorState, ListFooter } from "@/components/states";
import { FeedSkeleton } from "@/components/skeleton";
import { useAnnouncements, useFeed, useMyProfile } from "@/hooks/queries";
import { useNetworkStatus } from "@/hooks/use-network-status";
import { togglePostLike, togglePostSave } from "@/lib/interactions";
import { useToggleLikeFromList, useToggleSaveFromList } from "@/hooks/use-list-interactions";
import { buildWaterfallSections, type WaterfallSection } from "@/lib/feed-layout";
import { fontSize, radius, spacing } from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";
import { describeFeaturePost } from "../../../lib/feature-circle-presentation";
import { useFeedLayout } from "@/theme/FeedLayoutContext";
import type { RootStackParamList } from "@/navigation/types";

type Nav = NativeStackNavigationProp<RootStackParamList>;
type TabNav = BottomTabNavigationProp<{ Home: { presetFilter?: string } | undefined; Circles: undefined; Compose: undefined; Messages: undefined; Me: undefined }>;

const MODES = [
  { key: "latest", label: "最新" },
  { key: "recommended", label: "推荐" },
  { key: "following", label: "关注" },
] as const;

type Mode = (typeof MODES)[number]["key"];

const FILTER_OPTIONS: Array<{ key: string; label: string }> = [
  { key: "all", label: "全部" },
  { key: "daily", label: "日常" },
  { key: "circle", label: "圈子" },
  { key: "buddy", label: "搭子" },
  { key: "market", label: "闲置" },
  { key: "errand", label: "互助" },
  { key: "lost", label: "失物" },
  { key: "skills", label: "技能" },
  { key: "treehole", label: "树洞" },
];

const ONBOARDING_KEY = "campus.onboarding.dismissed.v1";
const ANNOUNCEMENT_DISMISS_KEY = "app:announcement:dismissedIds:v1";

/** W6.1 P2-6: 前端兜底——过滤掉 Staging 上残留的 E2E/验收脏公告。 */
function isDirtyAnnouncement(item: { title: string; body?: string | null }): boolean {
  const hay = `${item.title} ${item.body ?? ""}`;
  return /SprintA|验收|E2E|端到端|测试|demo|示例公告|09:51|占位/i.test(hay);
}

/**
 * Home feed (2.0).
 *
 * Brand header + channel tabs (最新/推荐/关注, default 最新), compose entry and
 * optional live content, then bounded dual-column waterfall sections
 * image-first feed (or a dense list when the user prefers text). The feed list
 * stays mounted across navigations so returning from Post Detail keeps scroll
 * position and the React Query cache.
 */
export function HomeScreen() {
  const navigation = useNavigation<Nav>();
  const tabNav = useNavigation<TabNav>();
  const route = useRoute();
  const insets = useSafeAreaInsets();
  const dimensions = useWindowDimensions();
  const [mode, setMode] = useState<Mode>("latest");
  const [filter, setFilter] = useState<string | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [onboardingVisible, setOnboardingVisible] = useState(false);
  const [dismissedAnnouncementIds, setDismissedAnnouncementIds] = useState<string[]>([]);
  const { layout, setLayout: persistLayout } = useFeedLayout();
  const [hiddenIds, setHiddenIds] = useState<ReadonlySet<string>>(new Set());

  const myProfile = useMyProfile();
  // 平台精选（后台内容运营的 home_featured / recommended）：与网页首页同一接口，双端一致。
  const featured = useQuery({
    queryKey: ["home-featured", mode],
    queryFn: () =>
      request<ContentViewModel | null>(
        `/api/content-operations/home?mode=${mode === "recommended" ? "recommended" : "latest"}`,
      ),
    enabled: mode !== "following" && filter === null,
    staleTime: 60_000,
  });
  const featuredPost = featured.data ?? null;
  const listRef = useRef<any>(null);
  const colors = useColors();
  const styles = useStyles();

  // Circles hub "功能" grid taps set a preset content-type filter. Apply it
  // whenever a new preset arrives (keys are unique per navigation, so a tap on
  // the same type again re-applies cleanly).
  useEffect(() => {
    const preset = (route.params as { presetFilter?: string } | undefined)?.presetFilter;
    if (preset) {
      setFilter(preset);
      setMode("latest");
    }
  }, [route.params]);

  // Switching channel should return to the top so the fixed info blocks show.
  useEffect(() => {
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [mode]);

  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(ONBOARDING_KEY).then((onboarding) => {
      if (alive) setOnboardingVisible(onboarding !== "1");
    });
    AsyncStorage.getItem(ANNOUNCEMENT_DISMISS_KEY).then((raw) => {
      if (!alive || !raw) return;
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setDismissedAnnouncementIds(parsed.filter((x) => typeof x === "string"));
      } catch {
        /* ignore corrupt value */
      }
    });
    // Feed layout is persisted globally by FeedLayoutProvider (W7).
    return () => {
      alive = false;
    };
  }, []);

  // W6.1 P1-5: 已有发布的老用户（QA 账号 33 条）不再弹引导卡，仅真正新用户展示。
  useEffect(() => {
    const posts = myProfile.data?.stats?.posts ?? 0;
    if (posts > 0) setOnboardingVisible(false);
  }, [myProfile.data]);

  const dismissOnboarding = useCallback(() => {
    setOnboardingVisible(false);
    void AsyncStorage.setItem(ONBOARDING_KEY, "1");
  }, []);

  const handleOnboardingShortcut = useCallback(
    (key: OnboardingShortcutKey) => {
      switch (key) {
        case "feed":
          dismissOnboarding();
          listRef.current?.scrollToOffset({ offset: 0, animated: true });
          break;
        case "circles":
          tabNav.navigate("Circles");
          break;
        case "search":
          navigation.navigate("Search");
          break;
        case "profile":
          navigation.navigate("EditProfile");
          break;
        case "verification":
          navigation.navigate("Verification");
          break;
        case "buddy":
          navigation.navigate("FeatureCircle", { featureType: "buddy" });
          break;
      }
    },
    [dismissOnboarding, navigation, tabNav],
  );

  const announcementsQuery = useAnnouncements("home_inline");
  const homeAnnouncement =
    announcementsQuery.data?.items?.find(
      (item) => !dismissedAnnouncementIds.includes(item.id) && !isDirtyAnnouncement(item),
    ) ?? null;

  const dismissAnnouncement = useCallback(() => {
    if (!homeAnnouncement) return;
    setDismissedAnnouncementIds((prev) => {
      const next = prev.includes(homeAnnouncement.id) ? prev : [...prev, homeAnnouncement.id];
      void AsyncStorage.setItem(ANNOUNCEMENT_DISMISS_KEY, JSON.stringify(next));
      return next;
    });
  }, [homeAnnouncement]);

  const openAnnouncementCta = useCallback(() => {
    const path = homeAnnouncement?.cta?.path ?? "";
    if (path.startsWith("/circles")) tabNav.navigate("Circles");
    else if (path.startsWith("/messages")) tabNav.navigate("Messages");
    else if (path.startsWith("/me")) tabNav.navigate("Me");
    else if (path.startsWith("/compose")) tabNav.navigate("Compose");
  }, [homeAnnouncement, tabNav]);

  const {
    data,
    isLoading,
    isError,
    error,
    refetch,
    isRefetching,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
  } = useFeed(mode, filter);
  const isOnline = useNetworkStatus();

  const posts = useMemo(() => data?.pages.flatMap((page) => page.items) ?? [], [data]);
  // 精选卡已经在顶部展示过这条内容，列表里不要再出现一次。
  const visiblePosts = useMemo(
    () =>
      posts.filter(
        (p) =>
          !hiddenIds.has(p.feedId) &&
          (!featuredPost || p.contentId !== featuredPost.contentId),
      ),
    [posts, hiddenIds, featuredPost],
  );

  // Only show visible real content; hidden posts must not reappear in the teaser.
  const buddyTeaser = useMemo(() => {
    const buddy = visiblePosts.find((p) => p.kind === "buddy" || p.featureType === "buddy");
    if (buddy) {
      const d = (buddy.featureData ?? {}) as Record<string, unknown>;
      const time = typeof d.time === "string" ? d.time.trim() : "";
      const place = typeof d.location === "string" ? d.location.trim() : "";
      return [
        {
          badge: "找搭子",
          badgeTone: "mint" as const,
          title: buddy.title || "校园搭子",
          statusLabel: describeFeaturePost({ id: buddy.contentId, type: "buddy", status: buddy.status ?? "", title: buddy.title, summary: buddy.summary, featureData: buddy.featureData ?? {} }).statusLabel,
          meta: [time, place].filter((x) => x.length > 0),
          contentId: buddy.contentId,
        },
      ];
    }
    return [];
  }, [visiblePosts]);

  const openPost = useCallback(
    (post: ContentViewModel) =>
      navigation.navigate("PostDetail", { postId: post.contentId, preview: post }),
    [navigation],
  );
  const openAuthor = useCallback(
    (userId: string) => navigation.navigate("Profile", { userId }),
    [navigation],
  );

  const hidePost = useCallback((post: ContentViewModel) => {
    setHiddenIds((prev) => {
      const next = new Set(prev);
      next.add(post.feedId);
      return next;
    });
  }, []);

  const like = useToggleLikeFromList();
  const save = useToggleSaveFromList();

  // Dual-column waterfall balance (pure JS, greedy by estimated height).
  const sidePadding = 12;
  const colGap = 10;
  const cardWidth = (dimensions.width - sidePadding * 2 - colGap) / 2;
  const waterfallSections = useMemo(
    () => buildWaterfallSections(posts, cardWidth, 12, hiddenIds),
    [posts, cardWidth, hiddenIds],
  );

  const activeFilterLabel = filter ? FILTER_OPTIONS.find((f) => f.key === filter)?.label : null;

  const header = (
    <View>
      {featuredPost ? (
        <View style={styles.blockRow}>
          <Pressable
            onPress={() => openPost(featuredPost)}
            style={({ pressed }) => [styles.featuredCard, pressed && styles.featuredCardPressed]}
            accessibilityRole="button"
            accessibilityLabel={`精选：${featuredPost.title}`}
          >
            <View style={styles.featuredBadge}>
              <Text style={styles.featuredBadgeText}>精选</Text>
            </View>
            <Text style={styles.featuredTitle} numberOfLines={2}>{featuredPost.title}</Text>
            {featuredPost.summary ? (
              <Text style={styles.featuredSummary} numberOfLines={3}>{featuredPost.summary}</Text>
            ) : null}
            <Text style={styles.featuredMeta} numberOfLines={1}>
              {featuredPost.author.name}
              {featuredPost.author.designations?.includes("platform_official") ? " · 平台官方" : ""}
            </Text>
          </Pressable>
        </View>
      ) : null}

      <View style={styles.blockRow}>
        <ComposeEntry
          onPress={() => navigation.navigate("Compose")}
          onFilter={() => setFilterOpen(true)}
          filterActive={filter !== null}
        />
      </View>

      {onboardingVisible ? (
        <View style={styles.blockRow}>
          <FirstTimeOnboardingCard onDismiss={dismissOnboarding} onShortcut={handleOnboardingShortcut} />
        </View>
      ) : null}

      {buddyTeaser.length > 0 ? <View style={styles.blockRow}>
        <CampusLiveCard
          onSeeAll={() => navigation.navigate("FeatureCircle", { featureType: "buddy" })}
          onOpenItem={() => navigation.navigate("PostDetail", { postId: buddyTeaser[0].contentId })}
          items={buddyTeaser}
        />
      </View> : null}

      {homeAnnouncement ? (
        <View style={styles.blockRow}>
          <AnnouncementBanner
            title={homeAnnouncement.title}
            body={homeAnnouncement.body ?? undefined}
            actionLabel={homeAnnouncement.cta?.label || undefined}
            onAction={homeAnnouncement.cta?.path ? openAnnouncementCta : undefined}
            onDismiss={homeAnnouncement.dismissible === false ? undefined : dismissAnnouncement}
          />
        </View>
      ) : null}
    </View>
  );

  const listFooter =
    visiblePosts.length > 0 ? (
      <ListFooter
        loading={isFetchingNextPage}
        exhausted={!hasNextPage}
        errorMessage={isError ? (isFetchNextPageError ? "后续内容加载失败，已加载的内容仍可浏览。" : "刷新失败，保留已加载的内容。") : undefined}
        onRetry={() => { if (isFetchNextPageError) void fetchNextPage(); else void refetch(); }}
      />
    ) : null;

  const listEmpty = isLoading ? (
    <FeedSkeleton />
  ) : isError ? (
    <ErrorState
      message={isOnline ? (error as Error).message : "当前没有网络连接。"}
      onRetry={() => void refetch()}
    />
  ) : (
    <EmptyState
      icon="newspaper-outline"
      title="这里还没有内容"
      description={
        mode === "following"
          ? "关注一些同学，他们的动态就会出现在这里。"
          : "成为第一个分享校园生活的人吧。"
      }
    />
  );

  const refreshControl = (
    <RefreshControl
      refreshing={isRefetching && !isFetchingNextPage}
      onRefresh={() => void refetch()}
      tintColor={colors.brand}
      colors={[colors.brand]}
    />
  );

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <BrandHeader
        subtitle="发现校园里的新鲜事"
        onSearch={() => navigation.navigate("Search")}
        onMenu={() => tabNav.navigate("Me")}
        avatarUri={myProfile.data?.avatarUrl}
        avatarInitials={myProfile.data?.initials}
      />

      <UnderlineTabs
        value={mode}
        onChange={setMode}
        segments={MODES.map((m) => ({ key: m.key, label: m.label }))}
      />

      {activeFilterLabel ? (
        <View style={styles.activeFilterRow}>
          <Pressable
            onPress={() => setFilter(null)}
            style={({ pressed }) => [styles.activeFilterChip, pressed && styles.activeFilterChipPressed]}
            accessibilityRole="button"
            accessibilityLabel={`清除筛选 ${activeFilterLabel}`}
          >
            <Text style={styles.activeFilterText}>{activeFilterLabel}</Text>
            <AppIcon name="close-circle-outline" size={15} color={colors.brandInk} />
          </Pressable>
        </View>
      ) : null}

      {layout === "waterfall" ? (
        <FlatList
          key="feed-waterfall"
          ref={listRef}
          data={waterfallSections}
          keyExtractor={(item) => item.key}
          renderItem={({ item }: ListRenderItemInfo<WaterfallSection>) => (
            <View style={{ flexDirection: "row", gap: colGap, paddingHorizontal: sidePadding, marginBottom: colGap }}>
              {item.columns.map((column, index) => <View key={index} style={{ flex: 1, gap: colGap }}>
              {column.map((p) => (
                <WaterfallFeedCard
                  key={p.feedId}
                  post={p}
                  width={cardWidth}
                  onPress={openPost}
                  onPressAuthor={openAuthor}
                  onToggleLike={like}
                  onToggleSave={save}
                  onHide={hidePost}
                />
              ))}
              </View>)}
            </View>
          )}
          ListHeaderComponent={header}
          ListEmptyComponent={listEmpty}
          ListFooterComponent={listFooter}
          contentContainerStyle={[
            styles.feedContent,
            { paddingBottom: insets.bottom + TAB_BAR_CONTENT_PAD },
          ]}
          keyboardShouldPersistTaps="handled"
          refreshControl={refreshControl}
          onEndReachedThreshold={0.6}
          onEndReached={() => {
            if (hasNextPage && !isFetchingNextPage && !isRefetching && !isError) void fetchNextPage();
          }}
          initialNumToRender={1}
          maxToRenderPerBatch={1}
          windowSize={3}
        />
      ) : layout === "comfortable" ? (
        <FlatList
          key="feed-comfortable"
          ref={listRef}
          data={visiblePosts}
          keyExtractor={(item) => item.feedId}
          renderItem={({ item }: ListRenderItemInfo<ContentViewModel>) => (
            <ComfortableFeedCard
              post={item}
              onPress={openPost}
              onToggleLike={like}
              onToggleSave={save}
              onHide={hidePost}
            />
          )}
          ListHeaderComponent={header}
          ListEmptyComponent={listEmpty}
          ListFooterComponent={listFooter}
          contentContainerStyle={[
            styles.feedContent,
            styles.comfortableContent,
            { paddingBottom: insets.bottom + TAB_BAR_CONTENT_PAD },
          ]}
          keyboardShouldPersistTaps="handled"
          refreshControl={refreshControl}
          onEndReachedThreshold={0.6}
          onEndReached={() => {
            if (hasNextPage && !isFetchingNextPage && !isRefetching && !isError) void fetchNextPage();
          }}
          initialNumToRender={6}
          maxToRenderPerBatch={6}
          windowSize={7}
          removeClippedSubviews
        />
      ) : (
        <FlatList
          key="feed-dense"
          ref={listRef}
          data={visiblePosts}
          keyExtractor={(item) => item.feedId}
          renderItem={({ item }: ListRenderItemInfo<ContentViewModel>) => (
            <DenseFeedCard
              post={item}
              onPress={openPost}
              onToggleLike={like}
              onToggleSave={save}
              onHide={hidePost}
            />
          )}
          ListHeaderComponent={header}
          ListEmptyComponent={listEmpty}
          ListFooterComponent={listFooter}
          contentContainerStyle={[
            styles.feedContent,
            styles.denseContent,
            { paddingBottom: insets.bottom + TAB_BAR_CONTENT_PAD },
          ]}
          keyboardShouldPersistTaps="handled"
          refreshControl={refreshControl}
          onEndReachedThreshold={0.6}
          onEndReached={() => {
            if (hasNextPage && !isFetchingNextPage && !isRefetching && !isError) void fetchNextPage();
          }}
          initialNumToRender={8}
          maxToRenderPerBatch={2}
          windowSize={5}
          removeClippedSubviews
        />
      )}

      <ContentFilterSheet
        visible={filterOpen}
        title="筛选内容"
        subtitle="频道决定排序，筛选决定你想看的内容类型。"
        value={filter ?? "all"}
        options={FILTER_OPTIONS}
        onChange={(next) => setFilter(next === "all" ? null : next)}
        onClose={() => setFilterOpen(false)}
        footer={<View style={{ marginTop: spacing.lg }}><Text style={{ color: colors.textSecondary, marginBottom: spacing.sm }}>显示方式</Text><FeedModeToggle value={layout} onChange={persistLayout} /></View>}
      />
    </View>
  );
}

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  feedContent: {
    paddingTop: spacing.sm,
  },
  denseContent: {
    paddingHorizontal: spacing.lg,
  },
  comfortableContent: {
    paddingHorizontal: 14,
  },
  blockRow: {
    marginHorizontal: spacing.lg,
    marginBottom: 10,
  },
  featuredCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.brandSoft,
    padding: spacing.lg,
    gap: 6,
  },
  featuredCardPressed: {
    opacity: 0.85,
  },
  featuredBadge: {
    alignSelf: "flex-start",
    backgroundColor: colors.brand,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  featuredBadgeText: {
    color: colors.textInverse,
    fontSize: fontSize.caption,
    fontWeight: "700",
  },
  featuredTitle: {
    color: colors.text,
    fontSize: fontSize.title,
    fontWeight: "800",
  },
  featuredSummary: {
    color: colors.textSecondary,
    fontSize: fontSize.body,
    lineHeight: 21,
  },
  featuredMeta: {
    color: colors.textSecondary,
    fontSize: fontSize.caption,
  },
  activeFilterRow: {
    flexDirection: "row",
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.sm,
  },
  activeFilterChip: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.brandSoft,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  activeFilterChipPressed: { opacity: 0.8 },
  activeFilterText: {
    fontSize: fontSize.footnote,
    fontWeight: "800",
    color: colors.brandInk,
  },
});
}
