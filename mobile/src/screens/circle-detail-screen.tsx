import { AppIcon } from "@/components/AppIcon";
import { Image } from "expo-image";
import { useCallback, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ListRenderItemInfo,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";

import type { CircleMember, ContentViewModel } from "@/api/types";
import { canRequestCirclePage, circleCapabilities, circleMembersPermissionDenied, circleVisibleMembers, mergeCirclePostPages } from "@/api/normalize";
import { PostCard } from "@/components/post-card";
import { EmptyState, ErrorState, ListFooter, LoadingState } from "@/components/states";
import { useCircle, useCircleMembers, useCircleMembership, useCirclePosts } from "@/hooks/queries";
import { useToggleLikeFromList, useToggleSaveFromList } from "@/hooks/use-list-interactions";
import { hapticSelection } from "@/lib/haptics";
import { formatRelativeTime } from "@/lib/format";
import { resolveMediaUrl } from "@/lib/media";
import { fontSize, radius, spacing } from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";
import type { RootStackParamList } from "@/navigation/types";

type Nav = NativeStackNavigationProp<RootStackParamList>;
type DetailRoute = RouteProp<RootStackParamList, "CircleDetail">;

/** A route change remounts local tabs and pagination guards with the new slug. */
export function CircleDetailScreen() {
  const { params } = useRoute<DetailRoute>();
  return <CircleDetailContent key={params.slug} slug={params.slug} />;
}

function CircleDetailContent({ slug }: { slug: string }) {
  const colors = useColors();
  const styles = useStyles();

  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<"posts" | "members" | "about">("posts");
  const [membershipError, setMembershipError] = useState<string | null>(null);
  const membershipLock = useRef(false);
  const pagination = useRef({ posts: { armed: false, busy: false }, members: { armed: false, busy: false } });
  const circle = useCircle(slug);
  const membership = useCircleMembership(slug);
  const capabilities = circleCapabilities(circle.data);
  const members = useCircleMembers(slug, capabilities.canBrowseMembers, tab === "members");
  const memberPermissionDenied = circleMembersPermissionDenied(members.permissionError);
  const canBrowseMembers = capabilities.canBrowseMembers && !memberPermissionDenied;
  const feed = useCirclePosts(slug);
  const like = useToggleLikeFromList();
  const save = useToggleSaveFromList();
  const posts = useMemo(() => mergeCirclePostPages(feed.data?.pages ?? []), [feed.data]);
  const pinnedPostIds = feed.data?.pages[0]?.pinnedPostIds ?? [];
  const joined = circle.data?.viewer.joined ?? false;
  const isOwner = Boolean(circle.data?.viewer.owner);

  const memberRows = useMemo<CircleMember[]>(
    () => circleVisibleMembers(circle.data, members.data?.pages ?? [], members.permissionError ?? members.error),
    [members.data, members.error, members.permissionError, circle.data],
  );
  const changeMembership = async (next: boolean) => {
    if (!capabilities.active || isOwner || membershipLock.current) return;
    membershipLock.current = true;
    setMembershipError(null);
    try {
      await membership.mutateAsync(next);
    } catch (error) {
      setMembershipError(error instanceof Error ? error.message : "操作失败，请稍后重试。");
    } finally {
      membershipLock.current = false;
    }
  };
  const handleMembership = () => {
    if (joined) {
      Alert.alert("退出圈子？", "退出后仍可浏览历史帖子，再次参与需要重新加入。", [
        { text: "取消", style: "cancel" },
        { text: "退出圈子", style: "destructive", onPress: () => void changeMembership(false) },
      ]);
    } else void changeMembership(true);
  };

  const loadMore = async (kind: "posts" | "members", manual = false) => {
    const query = kind === "posts" ? feed : members;
    const guard = pagination.current[kind];
    const enabled = kind === "posts" || canBrowseMembers;
    if (guard.busy || !enabled || query.isFetching || !query.hasNextPage) return;
    if (!manual && !canRequestCirclePage({ enabled, armed: guard.armed, hasNextPage: query.hasNextPage, isFetching: query.isFetching, isFetchNextPageError: query.isFetchNextPageError, isRefetchError: query.isRefetchError })) return;
    guard.armed = false;
    guard.busy = true;
    try { await query.fetchNextPage({ cancelRefetch: false }); }
    finally { guard.busy = false; }
  };

  const refresh = () => {
    pagination.current.posts.armed = false;
    pagination.current.members.armed = false;
    void circle.refetch();
    if (tab === "posts") void feed.refetch();
    else if (canBrowseMembers) void members.refetch();
  };

  const retryMemberAccess = async () => {
    const summary = await circle.refetch();
    if (summary.isSuccess && circleCapabilities(summary.data).canBrowseMembers) await members.refetch();
  };

  const openPost = useCallback(
    (post: ContentViewModel) =>
      navigation.navigate("PostDetail", { postId: post.contentId, preview: post }),
    [navigation],
  );

  const renderPost = useCallback(
    ({ item }: ListRenderItemInfo<ContentViewModel>) => (
      <View>
        {pinnedPostIds.includes(item.contentId) ? (
          <View style={styles.pinRow}>
            <AppIcon name="pin" size={12} color={colors.brand} />
            <Text style={styles.pinText}>圈子置顶</Text>
          </View>
        ) : null}
        <PostCard post={item} onPress={openPost} onToggleLike={like} onToggleSave={save} />
      </View>
    ),
    [openPost, pinnedPostIds, colors.brand, like, save, styles],
  );

  const renderMember = useCallback(
    ({ item }: ListRenderItemInfo<CircleMember>) => {
      const name = item.nickname || "同学";
      const role = item.role;
      return (
        <Pressable
          style={styles.memberRow}
          onPress={() => navigation.navigate("Profile", { userId: item.userId })}
          accessibilityRole="button"
          accessibilityLabel={`查看 ${name} 的主页`}
        >
          <View style={styles.memberAvatar}>
            <Text style={styles.memberInitials}>{item.initials || name.slice(0, 1)}</Text>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.memberName} numberOfLines={1}>{name}</Text>
            <Text style={styles.memberJoined}>{formatRelativeTime(item.joinedAt)}加入</Text>
          </View>
          {role === "owner" || role === "admin" ? (
            <View style={styles.memberRolePill}>
              <Text style={styles.memberRoleText}>{role === "owner" ? "圈主" : "管理员"}</Text>
            </View>
          ) : null}
        </Pressable>
      );
    },
    [styles, navigation],
  );

  if (circle.isLoading) return <LoadingState label="正在加载圈子…" />;
  if (circle.isError && !circle.data) {
    return (
      <ErrorState
        message={(circle.error as Error).message}
        onRetry={() => void circle.refetch()}
      />
    );
  }
  if (!circle.data) return <EmptyState title="圈子不存在" />;

  const circleAvatar = resolveMediaUrl(circle.data.avatarUrl);
  const shownMembers = circle.data.members ?? [];
  const extraCount = Math.max(0, circle.data.stats.members - Math.min(6, shownMembers.length));

  const header = (
    <View>
      <View style={styles.body}>
        <View style={styles.titleRow}>
          <View style={styles.circleAvatar}>
            {circleAvatar ? <Image source={{ uri: circleAvatar }} style={styles.circleAvatarImage} contentFit="cover" /> : <Text style={styles.circleInitials}>{circle.data.name.trim().slice(0, 2) || "圈"}</Text>}
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={styles.nameRow}>
              <Text style={styles.name} numberOfLines={1}>{circle.data.name}</Text>
              <View style={styles.visibilityPill}>
                <Text style={styles.visibilityText}>{circle.data.visibility === "public" ? "公共圈" : "私密圈"}</Text>
              </View>
            </View>
            <Text style={styles.stats}>
              {circle.data.stats.members} 位成员 · {circle.data.stats.posts} 条公开内容 · {isOwner ? "圈主" : circle.data.viewer.role === "admin" ? "管理员" : joined ? "成员" : "未加入"}
            </Text>
          </View>
          {capabilities.canManage ? (
            <Pressable
              onPress={() => {
                hapticSelection();
                navigation.navigate("MyCircles");
              }}
              style={styles.manageBtn}
              accessibilityRole="button"
              accessibilityLabel="圈子管理"
            >
              <AppIcon name="settings-outline" size={18} color={colors.textSecondary} />
              <Text style={styles.manageText}>管理</Text>
            </Pressable>
          ) : null}
        </View>

        {circle.data.description ? (
          <Text style={styles.description} numberOfLines={2}>{circle.data.description}</Text>
        ) : null}

        {/* member avatar group */}
        {shownMembers.length > 0 ? (
          <View style={styles.avatarGroupRow}>
            <View style={styles.avatarStack}>
              {shownMembers.slice(0, 6).map((m, i) => {
                return (
                  <View
                    key={m.userId}
                    style={[styles.stackAvatar, { marginLeft: i === 0 ? 0 : -10, borderColor: colors.surface }]}
                  >
                    <Text style={styles.stackInitials}>{m.initials || (m.nickname ?? "同").slice(0, 1)}</Text>
                  </View>
                );
              })}
              {extraCount > 0 ? (
                <View style={[styles.stackAvatar, { marginLeft: -10, backgroundColor: colors.surfaceMuted, borderColor: colors.surface }]}>
                  <Text style={styles.stackMore}>+{extraCount > 99 ? "99" : extraCount}</Text>
                </View>
              ) : null}
            </View>
            <Text style={styles.avatarGroupLabel}>
              {circle.data.stats.members} 位同学在此
            </Text>
          </View>
        ) : null}

        {/* join / post actions */}
        {capabilities.active ? <View style={styles.actions}>
          <Pressable
            onPress={handleMembership}
            disabled={membership.isPending || isOwner}
            accessibilityRole="button"
            accessibilityLabel={isOwner ? "你是圈主" : joined ? "退出圈子" : "加入圈子"}
            accessibilityState={{ disabled: membership.isPending || isOwner }}
            style={({ pressed }) => [
              styles.joinButton,
              joined && styles.joinButtonActive,
              isOwner && styles.joinButtonDisabled,
              pressed && styles.joinButtonPressed,
            ]}
          >
            {membership.isPending ? (
              <ActivityIndicator size="small" color={joined ? colors.text : colors.textInverse} />
            ) : (
              <>
                <AppIcon
                  name={joined ? "checkmark" : "add"}
                  size={16}
                  color={joined ? colors.text : colors.textInverse}
                />
                <Text style={[styles.joinLabel, joined && styles.joinLabelActive]}>
                  {isOwner ? "你是圈主" : joined ? "退出圈子" : "加入圈子"}
                </Text>
              </>
            )}
          </Pressable>
          {capabilities.canPost ? (
            <Pressable
              onPress={() =>
                navigation.navigate("Compose", {
                  circleId: circle.data!.id,
                  circleName: circle.data!.name,
                })
              }
              style={({ pressed }) => [styles.postButton, pressed && styles.postButtonPressed]}
              accessibilityRole="button"
              accessibilityLabel="在圈子里发帖"
            >
              <AppIcon name="create-outline" size={16} color={colors.brand} />
              <Text style={styles.postLabel}>发帖</Text>
            </Pressable>
          ) : null}
        </View> : <Text style={styles.notice}>圈子已关闭，仍可浏览历史内容，暂不支持加入和发帖。</Text>}
        {membershipError ? <Text accessibilityRole="alert" style={styles.notice}>{membershipError}</Text> : null}
        {circle.isRefetchError ? <View style={styles.feedback}><Text accessibilityRole="alert" style={styles.notice}>圈子信息刷新失败，正在显示上次内容。</Text><Pressable accessibilityRole="button" onPress={() => void circle.refetch()} style={styles.retryButton}><Text style={styles.retryText}>重试刷新圈子</Text></Pressable></View> : null}
        {tab === "members" && !canBrowseMembers ? <Text style={styles.notice}>{memberPermissionDenied ? "成员查看权限已变化，仅展示部分成员预览。" : capabilities.active ? "尚未加入圈子，仅展示部分成员预览。加入后可查看完整成员列表。" : "圈子已关闭，仅展示部分历史成员预览。"}</Text> : null}
        {tab === "members" && memberPermissionDenied ? <Pressable accessibilityRole="button" disabled={circle.isFetching || members.isFetching} onPress={() => void retryMemberAccess()} style={styles.retryButton}><Text style={styles.retryText}>刷新成员权限</Text></Pressable> : null}

        {/* tabs */}
        <View style={styles.tabRow}>
          {(
            [
              { key: "posts", label: `动态 · ${circle.data.stats.posts}` },
              { key: "members", label: `成员 · ${circle.data.stats.members}` },
              { key: "about", label: "介绍" },
            ] as const
          ).map((t) => {
            const active = tab === t.key;
            return (
              <Pressable
                key={t.key}
                onPress={() => {
                  hapticSelection();
                  setTab(t.key);
                }}
                style={[styles.tabBtn, active && styles.tabBtnActive]}
                accessibilityRole="button"
              >
                <Text style={[styles.TabText, active && styles.TabTextActive]}>{t.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );

  const footer = (kind: "posts" | "members") => {
    const query = kind === "posts" ? feed : members;
    if (kind === "members" && !canBrowseMembers) return null;
    return <View>
      {query.isRefetchError ? <View style={styles.feedback}>
        <Text accessibilityRole="alert" style={styles.notice}>刷新失败，已加载的内容仍保留。</Text>
        <Pressable accessibilityRole="button" onPress={() => void query.refetch()} style={styles.retryButton}><Text style={styles.retryText}>重试刷新</Text></Pressable>
      </View> : null}
      <ListFooter loading={query.isFetchingNextPage} exhausted={!query.isPending && !query.isError && !query.hasNextPage}
        errorMessage={query.isFetchNextPageError ? "加载更多失败，已加载的内容仍保留。" : undefined}
        onRetry={() => void loadMore(kind, true)} />
      {query.hasNextPage && !query.isFetchingNextPage && !query.isFetchNextPageError ? <View style={styles.feedback}>
        <Pressable accessibilityRole="button" disabled={query.isFetching} onPress={() => void loadMore(kind, true)} style={styles.retryButton}><Text style={styles.retryText}>加载更多{kind === "members" ? "成员" : "帖子"}</Text></Pressable>
      </View> : null}
    </View>;
  };

  if (tab === "about") {
    const related = circle.data.relatedCircles ?? [];
    return (
      <ScrollView
        style={styles.membersRoot}
        contentContainerStyle={[styles.listContent, { paddingBottom: insets.bottom + spacing.xl }]}
        refreshControl={<RefreshControl refreshing={circle.isRefetching} onRefresh={refresh} />}
      >
        {header}
        <View style={styles.aboutBlock}>
          <View style={styles.aboutRow}><Text style={styles.aboutLabel}>分类</Text><Text style={styles.aboutValue}>{circle.data.category ?? "校园讨论"}</Text></View>
          <View style={styles.aboutRow}><Text style={styles.aboutLabel}>创建时间</Text><Text style={styles.aboutValue}>{circle.data.createdAt ? formatRelativeTime(circle.data.createdAt) : "未知"}</Text></View>
          <View style={styles.aboutRow}><Text style={styles.aboutLabel}>可见性</Text><Text style={styles.aboutValue}>{circle.data.visibility === "public" ? "公共圈 · 全校可见" : "私密圈 · 仅成员可见"}</Text></View>
          <View style={styles.aboutRow}><Text style={styles.aboutLabel}>简介</Text><Text style={styles.aboutValue}>{circle.data.description || "暂无简介"}</Text></View>
        </View>
        {related.length ? (
          <View style={styles.aboutBlock}>
            <Text style={styles.aboutTitle}>相似圈子</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.relatedRow}>
              {related.map((r) => (
                <Pressable
                  key={r.id}
                  style={styles.relatedCard}
                  onPress={() => navigation.navigate("CircleDetail", { slug: r.slug, name: r.name })}
                  accessibilityRole="button"
                  accessibilityLabel={`打开圈子 ${r.name}`}
                >
                  <Text style={styles.relatedName} numberOfLines={1}>{r.name}</Text>
                  <Text style={styles.relatedStats} numberOfLines={1}>{r.stats.members} 位成员 · {r.stats.posts} 条内容</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        ) : null}
      </ScrollView>
    );
  }

  if (tab === "members") {
    return (
        <FlatList
          key="members"
          data={memberRows}
          keyExtractor={item => item.userId}
          renderItem={renderMember}
          ListHeaderComponent={header}
          ListFooterComponent={footer("members")}
          style={styles.membersRoot}
          refreshControl={
            <RefreshControl refreshing={circle.isRefetching || (canBrowseMembers && members.isRefetching && !members.isFetchingNextPage)} onRefresh={refresh} />
          }
          onScrollBeginDrag={() => { pagination.current.members.armed = true; }}
          onEndReachedThreshold={0.4}
          onEndReached={() => void loadMore("members")}
          ListEmptyComponent={canBrowseMembers && members.isLoading ? <LoadingState /> : canBrowseMembers && members.isError ? <ErrorState message={(members.error as Error).message} onRetry={() => void members.refetch()} /> : <EmptyState icon="people-outline" title={canBrowseMembers ? "还没有成员" : "暂无成员预览"} />}
          contentContainerStyle={[styles.listContent, { paddingBottom: insets.bottom + spacing.xl }]}
        />
    );
  }

  return (
    <FlatList
      key="posts"
      data={posts}
      keyExtractor={(item) => item.contentId}
      renderItem={renderPost}
      ListHeaderComponent={header}
      style={styles.membersRoot}
      contentContainerStyle={[styles.listContent, { paddingBottom: insets.bottom + spacing.xl }]}
      refreshControl={
        <RefreshControl
          refreshing={circle.isRefetching || (feed.isRefetching && !feed.isFetchingNextPage)}
          onRefresh={refresh}
          tintColor={colors.textTertiary}
        />
      }
      onScrollBeginDrag={() => { pagination.current.posts.armed = true; }}
      onEndReachedThreshold={0.4}
      onEndReached={() => void loadMore("posts")}
      ListEmptyComponent={
        feed.isLoading ? (
          <LoadingState />
        ) : feed.isError ? <ErrorState message={(feed.error as Error).message} onRetry={() => void feed.refetch()} /> : (
          <EmptyState icon="newspaper-outline" title="圈子里还没有内容" />
        )
      }
      ListFooterComponent={footer("posts")}
    />
  );
}

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
  listContent: { paddingBottom: spacing.xl },
  notice: { marginTop: spacing.sm, fontSize: fontSize.footnote, lineHeight: 21, color: colors.textSecondary },
  feedback: { alignItems: "center", paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  retryButton: { minHeight: 44, paddingHorizontal: spacing.lg, justifyContent: "center", alignItems: "center", borderRadius: radius.pill, backgroundColor: colors.brandSoft },
  retryText: { color: colors.brand, fontSize: fontSize.footnote, fontWeight: "600" },
  body: {
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  circleAvatar: { width: 48, height: 48, borderRadius: radius.md, overflow: "hidden", backgroundColor: colors.brandSoft, alignItems: "center", justifyContent: "center" },
  circleAvatarImage: { width: "100%", height: "100%" },
  circleInitials: { fontSize: fontSize.bodyLarge, fontWeight: "700", color: colors.brandInk },
  titleRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  name: { fontSize: fontSize.headline, fontWeight: "800", color: colors.text, flexShrink: 1 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  visibilityPill: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: colors.brandSoft },
  visibilityText: { fontSize: 10, fontWeight: "700", color: colors.brandInk },
  stats: { marginTop: 3, fontSize: fontSize.footnote, color: colors.textSecondary },
  pinRow: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: spacing.lg, paddingVertical: spacing.xs },
  pinText: { color: colors.brand, fontSize: fontSize.caption, fontWeight: "700" },
  aboutBlock: { marginHorizontal: spacing.md, marginTop: spacing.md, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: spacing.md },
  aboutRow: { flexDirection: "row", gap: spacing.md, paddingVertical: 6 },
  aboutLabel: { width: 64, fontSize: fontSize.footnote, color: colors.textTertiary },
  aboutValue: { flex: 1, fontSize: fontSize.footnote, color: colors.text, lineHeight: 20 },
  aboutTitle: { fontSize: fontSize.body, fontWeight: "700", color: colors.text, marginBottom: spacing.sm },
  relatedRow: { gap: spacing.sm },
  relatedCard: { width: 168, backgroundColor: colors.surfaceMuted, borderRadius: radius.md, padding: spacing.sm },
  relatedName: { fontSize: fontSize.footnote, fontWeight: "700", color: colors.text },
  relatedStats: { marginTop: 2, fontSize: 11, color: colors.textSecondary },
  manageBtn: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
  },
  manageText: { fontSize: 11, fontWeight: "600", color: colors.textSecondary },
  description: {
    marginTop: spacing.sm,
    fontSize: fontSize.footnote,
    color: colors.textSecondary,
    lineHeight: 20,
  },
  avatarGroupRow: {
    marginTop: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  avatarStack: { flexDirection: "row", alignItems: "center" },
  stackAvatar: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1.5,
    overflow: "hidden",
    backgroundColor: colors.surfaceMuted,
    alignItems: "center",
    justifyContent: "center",
  },
  stackInitials: { fontSize: 11, fontWeight: "700", color: colors.textTertiary },
  stackMore: { fontSize: 10, fontWeight: "700", color: colors.textSecondary },
  avatarGroupLabel: { fontSize: 11, color: colors.textTertiary },
  actions: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.md },
  joinButton: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 1,
    borderRadius: radius.pill,
    backgroundColor: colors.brand,
    minWidth: 104,
    justifyContent: "center",
  },
  joinButtonActive: { backgroundColor: colors.background },
  joinButtonDisabled: { backgroundColor: colors.background, opacity: 0.7 },
  joinButtonPressed: { opacity: 0.85 },
  joinLabel: { fontSize: fontSize.footnote, color: colors.textInverse, fontWeight: "600" },
  joinLabelActive: { color: colors.text },
  postButton: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 1,
    borderRadius: radius.pill,
    backgroundColor: colors.brandSoft,
  },
  postButtonPressed: { opacity: 0.85 },
  postLabel: { fontSize: fontSize.footnote, color: colors.brand, fontWeight: "600" },
  tabRow: {
    flexDirection: "row",
    marginTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  tabBtn: { flex: 1, paddingVertical: spacing.md, alignItems: "center" },
  tabBtnActive: { borderBottomWidth: 2, borderBottomColor: colors.brand },
  TabText: { fontSize: fontSize.footnote, color: colors.textSecondary, fontWeight: "600" },
  TabTextActive: { color: colors.text, fontWeight: "700" },
  membersRoot: { flex: 1, backgroundColor: colors.background },
  memberRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.sm,
    marginBottom: spacing.sm,
    marginHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  memberJoined: { marginTop: 1, fontSize: 11, color: colors.textTertiary },
  memberAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.brandSoft,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  memberInitials: { fontSize: fontSize.body, fontWeight: "700", color: colors.brandInk },
  memberName: { flex: 1, fontSize: fontSize.footnote, color: colors.text, fontWeight: "600" },
  memberRolePill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.sm,
    backgroundColor: colors.brandSoft,
  },
  memberRoleText: { fontSize: 10, fontWeight: "700", color: colors.brandInk },
  });
}
