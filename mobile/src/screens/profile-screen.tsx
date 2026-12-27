import { AppIcon } from "@/components/AppIcon";
import { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type ListRenderItemInfo,
} from "react-native";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";

import type { ContentViewModel } from "@/api/types";
import { conversationsApi } from "@/api/endpoints";
import { buildWallColumns, ProfileWallCard } from "@/components/profile-wall";
import { Avatar, HeroBand, Stat } from "@/components/ui";
import { Image } from "expo-image";
import { ActionSheet, type ActionSheetItem } from "@/components/action-sheet";
import { EmptyState, ErrorState, ListFooter, LoadingState } from "@/components/states";
import { BadgeIcon } from "@/components/badge-icon";
import { IdentitySeal } from "@/components/identity-seal";
import { DesignationPills } from "@/components/designation-pills";
import { buildProfileSummary, ProfileDetailsCard } from "@/components/profile-details";
import {
  useBlockProfile,
  useFollowProfile,
  useProfile,
  useProfileBadges,
  useProfilePosts,
} from "@/hooks/queries";
import { resolveMediaUrl } from "@/lib/media";
import { hapticSelection } from "@/lib/haptics";
import { formatGrade } from "@/lib/format-grade";
import { elevation, fontSize, lineHeight, radius, spacing } from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";
import type { RootStackParamList } from "@/navigation/types";

type Nav = NativeStackNavigationProp<RootStackParamList>;
type ProfileRoute = RouteProp<RootStackParamList, "Profile">;

/**
 * Another user's profile (2.0).
 *
 * Same hero-band + overlapping white card shell as「我的」, but:
 *  - top nav shows the other user's nickname + post count + a more (⋯) button
 *    (not a settings gear);
 *  - the card's primary action is 关注/已关注 + 私信 (not 编辑资料);
 *  - only「TA 的发布」is shown (saved / liked are private and never exposed).
 */
export function ProfileScreen() {
  const colors = useColors();
  const styles = useStyles();

  const { params } = useRoute<ProfileRoute>();
  const navigation = useNavigation<Nav>();
  const dimensions = useWindowDimensions();
  const routeId = params.userId;

  const profile = useProfile(routeId);
  const subjectId = profile.data?.id ?? routeId;
  const profilePosts = useProfilePosts(subjectId);
  const profileBadges = useProfileBadges(subjectId);
  const follow = useFollowProfile(subjectId);
  const block = useBlockProfile(subjectId);
  const [startingChat, setStartingChat] = useState(false);
  const [followingOverride, setFollowingOverride] = useState<boolean | null>(null);

  const following = followingOverride ?? profile.data?.viewer?.following ?? false;

  const toggleFollow = useCallback(async () => {
    hapticSelection();
    const next = !following;
    setFollowingOverride(next);
    try {
      await follow.mutateAsync(next ? "follow" : "unfollow");
    } catch {
      setFollowingOverride(!next);
    }
  }, [following, follow]);

  const openMessage = useCallback(async () => {
    setStartingChat(true);
    try {
      const conversation = await conversationsApi.start(subjectId);
      navigation.navigate("Conversation", {
        conversationId: conversation.id,
        title: profile.data?.nickname,
      });
    } catch {
      // Messaging may be blocked by permissions; the profile already says so.
    } finally {
      setStartingChat(false);
    }
  }, [subjectId, navigation, profile.data?.nickname]);

  const [moreOpen, setMoreOpen] = useState(false);
  const openMore = useCallback(() => setMoreOpen(true), []);
  const moreItems: ActionSheetItem[] = [
    {
      key: "report",
      label: "举报",
      icon: "flag-outline",
      danger: true,
      onSelect: () =>
        navigation.navigate("Report", {
          targetType: "user",
          targetId: subjectId,
          title: profile.data?.nickname,
        }),
    },
    {
      key: "block",
      label: profile.data?.viewer?.blocked ? "取消屏蔽" : "屏蔽",
      icon: "hand-right-outline",
      danger: true,
      onSelect: () => void block.mutate(profile.data?.viewer?.blocked ? "unblock" : "block"),
    },
  ];

  const openPost = useCallback(
    (post: ContentViewModel) =>
      navigation.navigate("PostDetail", { postId: post.contentId, preview: post }),
    [navigation],
  );

  // Two-column wall. (W6.1: hoisted above the loading early-return so the hook
  // order stays stable across renders — cold-loading a profile otherwise crashed
  // with "Rendered more hooks than during the previous render".)
  const sidePad = spacing.lg;
  const colGap = spacing.sm + 2;
  const cardWidth = (dimensions.width - sidePad * 2 - colGap) / 2;
  const posts = profilePosts.data?.pages.flatMap((page) => page.items) ?? [];
  const [leftCol, rightCol] = useMemo(
    () => buildWallColumns(posts, cardWidth),
    [posts, cardWidth],
  );

  if (profile.isLoading) return <LoadingState label="正在加载主页…" />;
  if (profile.isError || !profile.data) {
    return (
      <ErrorState
        message={(profile.error as Error | null)?.message}
        onRetry={() => void profile.refetch()}
      />
    );
  }

  const p = profile.data;

  // 已注销账号：资料已匿名化，主页只保留墓碑提示，不再展示统计/相册/关注入口。
  if (p.accountDeleted) {
    return (
      <View style={styles.container}>
        <View style={styles.deletedWrap}>
          <View style={styles.deletedBadge}>
            <Text style={styles.deletedBadgeText}>匿</Text>
          </View>
          <Text style={styles.deletedTitle}>该用户已注销</Text>
          <Text style={styles.deletedHint}>
            这个账号已经注销，个人资料已删除。曾经发布的内容仍保留在社区里，作者显示为「已注销用户」。
          </Text>
        </View>
      </View>
    );
  }

  const initials = (p.nickname || "?").slice(0, 1);
  const avatar = resolveMediaUrl(p.avatarUrl);
  const coverUrl = resolveMediaUrl((p as any)?.cover?.publicUrl ?? (p as any)?.coverUrl ?? null);
  const isApproved = p.identityMark?.status === "verified";
  const campusLine = [p.college, p.major, formatGrade(p.year)].filter(Boolean).join(" · ");
  const summaryRows = buildProfileSummary(p);

  const openViewer = (url: string | null | undefined) => {
    const resolved = resolveMediaUrl(url);
    if (resolved) navigation.navigate("ImageViewer", { urls: [resolved], index: 0 });
  };

  const header = (
    <View>
      {/* Top nav: back + centered nickname/post count + more. */}
      <View style={styles.topNav}>
        <Pressable
          onPress={() => navigation.goBack()}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="返回"
          style={styles.topSide}
        >
          <AppIcon name="chevron-back" size={24} color={colors.text} />
        </Pressable>
        <View style={styles.topCenter}>
          <Text style={styles.topName} numberOfLines={1}>
            {p.nickname}
          </Text>
          <Text style={styles.topMeta} numberOfLines={1}>
            {p.stats?.posts ?? 0} 条发布
          </Text>
        </View>
        <Pressable
          onPress={openMore}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="更多操作"
          style={styles.topSide}
        >
          <AppIcon name="ellipsis-horizontal" size={20} color={colors.text} />
        </Pressable>
      </View>

      {coverUrl ? <Pressable onPress={() => openViewer(coverUrl)} accessibilityRole="button" accessibilityLabel="查看封面">
        <HeroBand height={156}>
          <Image source={{ uri: coverUrl }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} cachePolicy="memory-disk" />
        </HeroBand>
      </Pressable> : null}

      {/* Overlap profile card. */}
      <View style={[styles.cardWrap, !coverUrl && styles.cardWithoutCover]}>
        <View style={styles.card}>
          <View style={styles.head}>
            <Pressable onPress={() => openViewer(avatar)} accessibilityRole="button" accessibilityLabel="查看头像">
              <Avatar uri={avatar} initials={initials} size={coverUrl ? 88 : 64} />
              {isApproved ? (
                <View style={styles.avatarVerified}>
                  <IdentitySeal identity={p.identityMark} size={18} />
                </View>
              ) : null}
            </Pressable>
            <View style={styles.idCol}>
              <View style={styles.nameRow}>
                <Text style={styles.name} numberOfLines={2}>
                  {p.nickname}
                </Text>
                {isApproved ? (
                  <IdentitySeal identity={p.identityMark} size={18} />
                ) : null}
              </View>
              {p.handle ? (
                <Text style={styles.handle} numberOfLines={1}>
                  @{p.handle}
                </Text>
              ) : null}
              {p.designations?.length ? (
                <View style={styles.designationRow}>
                  <DesignationPills designations={p.designations} />
                </View>
              ) : null}
              {isApproved ? (
                <View style={[styles.rolePill, styles.rolePillOk]}>
                  <IdentitySeal identity={p.identityMark} size={14} />
                  <Text style={[styles.rolePillText, styles.rolePillTextOk]}>{p.identityMark?.label}</Text>
                </View>
              ) : null}
            </View>
          </View>

          {summaryRows.length > 0 ? (
            <View style={styles.summaryWrap}>
              {summaryRows.map((row) => (
                <View key={row.key} style={styles.summaryRow}>
                  <AppIcon name={row.icon} size={12} color={colors.textTertiary} />
                  <Text style={styles.summaryText} numberOfLines={1}>
                    {row.value}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
          {campusLine && summaryRows.length === 0 ? (
            <Text style={styles.campus} numberOfLines={1}>{campusLine}</Text>
          ) : null}
          {p.bio ? (
            <Text style={styles.bio} numberOfLines={3}>
              {p.bio}
            </Text>
          ) : null}

          <View style={styles.actions}>
            <Pressable
              onPress={toggleFollow}
              disabled={follow.isPending}
              style={({ pressed }) => [
                styles.followBtn,
                following && styles.followBtnActive,
                pressed && styles.btnPressed,
              ]}
              accessibilityRole="button"
            >
              {follow.isPending ? (
                <ActivityIndicator size="small" color={following ? colors.text : colors.textInverse} />
              ) : (
                <Text style={[styles.followBtnText, following && styles.followBtnTextActive]}>
                  {following ? "已关注" : "关注"}
                </Text>
              )}
            </Pressable>
            <Pressable
              onPress={openMessage}
              disabled={startingChat}
              style={({ pressed }) => [styles.msgBtn, pressed && styles.btnPressed]}
              accessibilityRole="button"
            >
              {startingChat ? (
                <ActivityIndicator size="small" color={colors.brand} />
              ) : (
                <>
                  <AppIcon name="chatbubble-outline" size={15} color={colors.brand} />
                  <Text style={styles.msgBtnText}>私信</Text>
                </>
              )}
            </Pressable>
          </View>
        </View>
      </View>

      {/* Stat row. */}
      <View style={styles.statRow}>
        <View style={styles.statCell}>
          <Stat value={p.stats?.posts ?? 0} label="发布" />
        </View>
        <View style={[styles.statCell, styles.statCellDivider]}>
          <Stat
            value={p.stats?.following ?? 0}
            label="关注"
            onPress={() => navigation.navigate("Relationships", { userId: subjectId, type: "following" })}
          />
        </View>
        <View style={[styles.statCell, styles.statCellDivider]}>
          <Stat
            value={p.stats?.followers ?? 0}
            label="粉丝"
            onPress={() => navigation.navigate("Relationships", { userId: subjectId, type: "followers" })}
          />
        </View>
      </View>

      {/* Public badge cabinet (W8): the owner's curated showcase, read-only. */}
      {(() => {
        const publicBadges = profileBadges.data?.items ?? [];
        if (publicBadges.length === 0) return null;
        const slots = [1, 2, 3].map(
          (slot) => publicBadges.find((b) => b.slot === slot) ?? null,
        );
        return (
          <View style={styles.badgeWrap}>
            <View style={styles.badgeHead}>
              <Text style={styles.badgeTitle}>TA 的徽章</Text>
              <Text style={styles.badgeCount}>{publicBadges.length} 枚</Text>
            </View>
            <View style={styles.badgeRow}>
              {slots.map((b, i) => (
                <Pressable
                  key={i}
                  onPress={() => b && navigation.navigate("BadgeDetail", { badgeId: b.definition.id })}
                  disabled={!b}
                  style={styles.badgeCell}
                  accessibilityRole={b ? "button" : undefined}
                >
                  {b ? (
                    <BadgeIcon
                      badgeId={b.definition.id}
                      name={b.definition.name}
                      motif={b.definition.icon}
                      lifecycle="active"
                      size={52}
                      level={b.level}
                      showLevel
                    />
                  ) : (
                    <View style={styles.badgeEmpty} />
                  )}
                  <Text style={styles.badgeCellName} numberOfLines={1}>
                    {b ? b.definition.name : "待展示"}
                  </Text>
                  {b?.primary ? <Text style={styles.badgePrimaryTag}>主徽章</Text> : null}
                </Pressable>
              ))}
            </View>
          </View>
        );
      })()}

      {/* Detailed profile groups (public view: contact group hidden by privacy). */}
      <ProfileDetailsCard profile={p} isOwner={false} />

      <Text style={styles.sectionTitle}>TA 的发布</Text>
    </View>
  );

  return (
    <>
    <FlatList
      data={[leftCol, rightCol]}
      numColumns={2}
      keyExtractor={(_, i) => (i === 0 ? "col-left" : "col-right")}
      renderItem={({ item }: ListRenderItemInfo<ContentViewModel[]>) => (
        <View style={{ flex: 1, gap: colGap }}>
          {item.map((post) => (
            <ProfileWallCard key={post.feedId} post={post} width={cardWidth} onPress={openPost} />
          ))}
        </View>
      )}
      columnWrapperStyle={{ gap: colGap, paddingHorizontal: sidePad }}
      ListHeaderComponent={header}
      contentContainerStyle={{ paddingBottom: spacing.xxxl }}
      refreshControl={
        <RefreshControl
          refreshing={profile.isRefetching || profilePosts.isRefetching}
          onRefresh={() => {
            void profile.refetch();
            void profilePosts.refetch();
          }}
          tintColor={colors.brand}
        />
      }
      onEndReachedThreshold={0.6}
      onEndReached={() => {
        if (profilePosts.hasNextPage && !profilePosts.isFetchingNextPage) {
          void profilePosts.fetchNextPage();
        }
      }}
      ListEmptyComponent={
        <View style={styles.emptyWrap}>
          <EmptyState icon="document-text-outline" title="还没有发布内容" />
        </View>
      }
      ListFooterComponent={
        <ListFooter
          loading={profilePosts.isFetchingNextPage}
          exhausted={!profilePosts.hasNextPage && posts.length > 0}
        />
      }
    />
    <ActionSheet
      visible={moreOpen}
      onClose={() => setMoreOpen(false)}
      title={profile.data?.nickname}
      items={moreItems}
    />
    </>
  );
}

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },

  topNav: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xs,
    backgroundColor: colors.surface,
  },
  topSide: { width: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  deletedWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.xxl,
    paddingBottom: spacing.xxl,
  },
  deletedBadge: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceMuted,
  },
  deletedBadgeText: { fontSize: fontSize.h2, color: colors.textTertiary },
  deletedTitle: {
    marginTop: spacing.md,
    fontSize: fontSize.title,
    lineHeight: lineHeight.title,
    fontWeight: "800",
    color: colors.text,
  },
  deletedHint: {
    marginTop: spacing.sm,
    fontSize: fontSize.body,
    lineHeight: lineHeight.body,
    color: colors.textSecondary,
    textAlign: "center",
  },
  topCenter: { flex: 1, alignItems: "center" },
  topName: { fontSize: fontSize.title, lineHeight: lineHeight.title, fontWeight: "800", color: colors.text },
  topMeta: { marginTop: 1, fontSize: fontSize.badge, color: colors.textTertiary },

  cardWrap: {
    marginTop: -40,
    marginHorizontal: spacing.lg,
    borderRadius: radius.xxl,
    ...elevation.cardMd,
  },
  cardWithoutCover: { marginTop: spacing.sm, elevation: 0, shadowOpacity: 0 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.xxl,
    padding: spacing.lg,
  },
  head: { flexDirection: "row", gap: spacing.md, alignItems: "flex-start" },
  avatarVerified: {
    position: "absolute",
    bottom: 0,
    right: 0,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.brand,
    borderWidth: 2.5,
    borderColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  idCol: { flex: 1, minWidth: 0, paddingTop: spacing.xxs },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  name: { flexShrink: 1, fontSize: fontSize.titleLg, lineHeight: lineHeight.titleLg, fontWeight: "800", color: colors.text },
  handle: { marginTop: 2, fontSize: fontSize.caption, color: colors.textTertiary },
  designationRow: { marginTop: 4, flexDirection: "row", flexWrap: "wrap" },
  rolePill: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 4,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  rolePillOk: { backgroundColor: colors.brandSoft },
  rolePillText: { fontSize: fontSize.badge, fontWeight: "700" },
  rolePillTextOk: { color: colors.brandInk },
  campus: { marginTop: spacing.md, fontSize: fontSize.caption, color: colors.textSecondary },
  summaryWrap: { marginTop: spacing.md, gap: 3 },
  summaryRow: { flexDirection: "row", alignItems: "center", gap: spacing.xs + 2 },
  summaryText: { flexShrink: 1, fontSize: fontSize.caption, color: colors.textSecondary },
  bio: {
    marginTop: spacing.xxs + 2,
    fontSize: fontSize.caption,
    lineHeight: lineHeight.caption + 2,
    color: colors.textSecondary,
  },
  actions: { flexDirection: "row", gap: spacing.sm + 2, marginTop: spacing.md },
  followBtn: {
    flex: 1.4,
    minHeight: 44,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.brand,
    alignItems: "center",
    justifyContent: "center",
  },
  followBtnActive: {
    backgroundColor: colors.surfaceMuted,
  },
  followBtnText: { color: colors.brandForeground, fontSize: fontSize.footnote, fontWeight: "700" },
  followBtnTextActive: { color: colors.text },
  msgBtn: {
    flex: 1,
    minHeight: 44,
    paddingVertical: spacing.sm,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.brandSoft,
    backgroundColor: colors.surface,
  },
  msgBtnText: { color: colors.brand, fontSize: fontSize.footnote, fontWeight: "600" },
  btnPressed: { opacity: 0.85 },

  statRow: {
    flexDirection: "row",
    marginTop: spacing.md,
    marginHorizontal: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radius.xxl,
    paddingVertical: spacing.sm,
    ...elevation.cardSm,
  },
  statCell: { flex: 1 },
  statCellDivider: {
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderLeftColor: colors.borderSoft,
  },

  sectionTitle: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.lg,
    marginBottom: spacing.xs,
    fontSize: fontSize.footnote,
    fontWeight: "700",
    color: colors.textSecondary,
  },
  badgeWrap: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.xxl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
  },
  badgeHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  badgeTitle: { fontSize: fontSize.footnote, fontWeight: "800", color: colors.text },
  badgeCount: { fontSize: fontSize.caption, color: colors.textSecondary, fontWeight: "700" },
  badgeRow: { flexDirection: "row", marginTop: spacing.sm, gap: spacing.sm },
  badgeCell: { flex: 1, alignItems: "center", gap: 4 },
  badgeEmpty: {
    width: 52,
    height: 52,
    borderRadius: 16,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: colors.border,
  },
  badgeCellName: { fontSize: fontSize.caption, fontWeight: "700", color: colors.text, textAlign: "center" },
  badgePrimaryTag: { fontSize: fontSize.badge, color: colors.brandInk, fontWeight: "700" },
  emptyWrap: { paddingVertical: spacing.xxl },
  });
}
