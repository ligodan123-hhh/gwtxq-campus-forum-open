import { AppIcon } from "@/components/AppIcon";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ListRenderItemInfo,
} from "react-native";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { confirm, toast } from "@/components/feedback";
import type { ContentViewModel } from "@/api/types";
import { ContentKindBadge } from "@/components/ui";
import { EmptyState, ErrorState, ListFooter, LoadingState } from "@/components/states";
import { collectImages } from "@/components/post-card";
import { useDeletePost, useMyPosts } from "@/hooks/queries";
import { useLocalDrafts } from "@/hooks/use-local-drafts";
import { hapticMedium, hapticSelection } from "@/lib/haptics";
import { formatCount, formatRelativeTime } from "@/lib/format";
import { elevation, fontSize, lineHeight, radius, spacing } from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";
import type { RootStackParamList } from "@/navigation/types";

type Nav = NativeStackNavigationProp<RootStackParamList>;

/**
 * W9 内容管理（我的发布）。
 *
 * Lists everything the viewer has published from `/api/me/posts` and exposes the
 * real management actions the backend supports: open detail, view creator
 * analytics, and 下架 (hard delete via `DELETE /api/posts/:id`, two-step confirm).
 *
 * Backend notes (honest fallbacks, no fake tiles):
 * - No PATCH /api/posts/:id → in-place editing is not offered; tapping the card
 *   opens the post detail instead.
 * - `/api/me/posts` does not carry audit state, so every card reads 已发布.
 *   审核中/已下架 would need an auditStatus field on the feed view-model.
 */
export function MyContentScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const colors = useColors();
  const styles = useStyles();

  const postsQuery = useMyPosts();
  const deletePost = useDeletePost();
  const drafts = useLocalDrafts();
  const [removingId, setRemovingId] = useState<string | null>(null);

  // Refresh whenever the screen comes back (e.g. after a draft publishes).
  useFocusEffect(
    useCallback(() => {
      void queryClient.invalidateQueries({ queryKey: ["me", "posts"] });
      void drafts.refresh();
    }, [queryClient, drafts]),
  );

  const items = postsQuery.data?.pages.flatMap((p) => p.items) ?? [];

  const confirmRemove = useCallback(
    (post: ContentViewModel) => {
      hapticMedium();
      void confirm({
        title: "下架这条内容",
        message: `「${post.title || "这条发布"}」下架后将从你的主页和广场移除，且不可恢复。`,
        confirmLabel: "确认下架",
        danger: true,
      }).then((ok) => {
        if (!ok) return;
        setRemovingId(post.contentId);
        deletePost
          .mutateAsync(post.contentId)
          .catch((e) => toast(e instanceof Error ? e.message : "下架失败，请稍后再试。", "error"))
          .finally(() => setRemovingId(null));
      });
    },
    [deletePost],
  );

  const openPost = useCallback(
    (post: ContentViewModel) =>
      navigation.navigate("PostDetail", { postId: post.contentId, preview: post }),
    [navigation],
  );

  const editPost = useCallback(
    (post: ContentViewModel) => {
      hapticSelection();
      navigation.navigate("Compose", { editPostId: post.contentId });
    },
    [navigation],
  );

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<ContentViewModel>) => (
      <ManageCard
        post={item}
        removing={removingId === item.contentId}
        onOpen={() => openPost(item)}
        onEdit={() => editPost(item)}
        onAnalytics={() => navigation.navigate("CreatorAnalytics")}
        onRemove={() => confirmRemove(item)}
      />
    ),
    [navigation, openPost, editPost, confirmRemove, removingId],
  );

  const header = (
    <View>
      {/* Drafts entry */}
      <Pressable
        onPress={() => {
          hapticSelection();
          navigation.navigate("Drafts");
        }}
        style={({ pressed }) => [styles.draftEntry, pressed && styles.rowPressed]}
        accessibilityRole="button"
      >
        <View style={styles.draftIcon}>
          <AppIcon name="file-tray-stacked-outline" size={18} color={colors.brandInk} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.draftTitle}>草稿箱</Text>
          <Text style={styles.draftHint}>
            {drafts.hydrated ? `${drafts.drafts.length} 篇本地草稿 · 换设备不同步` : "正在读取草稿…"}
          </Text>
        </View>
        <AppIcon name="chevron-forward" size={18} color={colors.textTertiary} />
      </Pressable>

      <Text style={styles.sectionLabel}>我发布的 · {items.length} 条</Text>
    </View>
  );

  if (postsQuery.isLoading) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <View style={styles.centered}>
          <LoadingState label="正在加载你的发布" />
        </View>
      </View>
    );
  }

  if (postsQuery.error && items.length === 0) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <View style={styles.centered}>
          <ErrorState
            message={(postsQuery.error as Error).message}
            onRetry={() => void postsQuery.refetch()}
          />
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <FlatList
        data={items}
        keyExtractor={(item) => item.feedId}
        renderItem={renderItem}
        ListHeaderComponent={header}
        contentContainerStyle={{
          paddingHorizontal: spacing.lg,
          paddingBottom: insets.bottom + spacing.xxl,
        }}
        ItemSeparatorComponent={() => <View style={{ height: spacing.sm + 2 }} />}
        onEndReachedThreshold={0.6}
        onEndReached={() => {
          if (postsQuery.hasNextPage && !postsQuery.isFetchingNextPage) {
            void postsQuery.fetchNextPage();
          }
        }}
        ListFooterComponent={
          <ListFooter
            loading={postsQuery.isFetchingNextPage}
            exhausted={!postsQuery.hasNextPage}
          />
        }
        ListEmptyComponent={
          <EmptyState
            icon="create-outline"
            title="还没有发布内容"
            description="从底部「发布」写下第一件校园里的真实小事。"
            actionLabel="去发一条"
            onAction={() => navigation.navigate("Compose")}
          />
        }
      />
    </View>
  );
}

/* ------------------------------------------------------------------ card --- */

function ManageCard({
  post,
  removing,
  onOpen,
  onEdit,
  onAnalytics,
  onRemove,
}: {
  post: ContentViewModel;
  removing: boolean;
  onOpen: () => void;
  onEdit: () => void;
  onAnalytics: () => void;
  onRemove: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const images = collectImages(post);
  const inter = post.interaction;

  return (
    <Pressable
      onPress={onOpen}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
      accessibilityRole="button"
      accessibilityLabel={post.title || "查看帖子"}
    >
      <View style={styles.cardBody}>
        {images[0] ? (
          <Image source={{ uri: images[0] }} style={styles.thumb} contentFit="cover" transition={150} cachePolicy="memory-disk" />
        ) : (
          <View style={[styles.thumb, styles.thumbFallback]}>
            <AppIcon name="document-text-outline" size={22} color={colors.textTertiary} />
          </View>
        )}

        <View style={styles.cardText}>
          <Text style={styles.title} numberOfLines={2}>
            {post.title || post.summary.slice(0, 30) || "未命名发布"}
          </Text>
          <View style={styles.metaRow}>
            <ContentKindBadge kind={post.kind} />
            <Text style={styles.time} numberOfLines={1}>
              {formatRelativeTime(post.createdAtIso ?? post.createdAt)}
            </Text>
            <View style={styles.statusPill}>
              <View style={[styles.statusDot, { backgroundColor: colors.success }]} />
              <Text style={styles.statusText}>已发布</Text>
            </View>
          </View>
          <View style={styles.interRow}>
            <AppIcon name="heart-outline" size={13} color={colors.textTertiary} />
            <Text style={styles.interNum}>{formatCount(inter.likeCount)}</Text>
            <AppIcon name="chatbubble-outline" size={13} color={colors.textTertiary} style={{ marginLeft: spacing.sm }} />
            <Text style={styles.interNum}>{formatCount(inter.commentCount)}</Text>
            <AppIcon name="bookmark-outline" size={13} color={colors.textTertiary} style={{ marginLeft: spacing.sm }} />
            <Text style={styles.interNum}>{formatCount(inter.saveCount)}</Text>
          </View>
        </View>
      </View>

      <View style={styles.actionRow}>
        <Pressable onPress={onOpen} style={styles.actionBtn} accessibilityRole="button">
          <Text style={styles.actionText}>查看</Text>
        </Pressable>
        <Pressable onPress={onEdit} style={styles.actionBtn} accessibilityRole="button">
          <Text style={[styles.actionText, { color: colors.brandInk }]}>编辑</Text>
        </Pressable>
        <Pressable onPress={onAnalytics} style={styles.actionBtn} accessibilityRole="button">
          <Text style={[styles.actionText, { color: colors.brandInk }]}>数据</Text>
        </Pressable>
        <Pressable
          onPress={onRemove}
          disabled={removing}
          style={[styles.actionBtn, styles.actionDanger]}
          accessibilityRole="button"
        >
          <Text style={[styles.actionText, { color: colors.danger }]}>
            {removing ? "下架中…" : "下架"}
          </Text>
        </Pressable>
      </View>
    </Pressable>
  );
}

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    centered: { flex: 1, justifyContent: "center" },

    draftEntry: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.md,
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      padding: spacing.md,
      marginBottom: spacing.lg,
      ...elevation.cardSm,
    },
    draftIcon: {
      width: 38,
      height: 38,
      borderRadius: radius.md,
      backgroundColor: colors.brandSoft,
      alignItems: "center",
      justifyContent: "center",
    },
    draftTitle: { fontSize: fontSize.footnote, fontWeight: "700", color: colors.text },
    draftHint: { marginTop: 1, fontSize: fontSize.caption, color: colors.textTertiary },
    rowPressed: { opacity: 0.88 },

    sectionLabel: {
      fontSize: fontSize.footnote,
      fontWeight: "700",
      color: colors.textSecondary,
      marginBottom: spacing.sm,
    },

    card: {
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      padding: spacing.md,
      ...elevation.cardSm,
    },
    cardPressed: { opacity: 0.9 },
    cardBody: { flexDirection: "row", gap: spacing.md },
    thumb: { width: 76, height: 76, borderRadius: radius.md, backgroundColor: colors.skeleton },
    thumbFallback: { alignItems: "center", justifyContent: "center" },
    cardText: { flex: 1 },
    title: {
      fontSize: fontSize.body,
      lineHeight: lineHeight.body,
      fontWeight: "700",
      color: colors.text,
    },
    metaRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.sm,
      marginTop: spacing.xs + 1,
    },
    time: { fontSize: fontSize.caption, color: colors.textTertiary },
    statusPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      backgroundColor: colors.successSoft,
      paddingHorizontal: 6,
      paddingVertical: 1,
      borderRadius: radius.sm,
    },
    statusDot: { width: 5, height: 5, borderRadius: 3 },
    statusText: { fontSize: fontSize.badge, fontWeight: "700", color: colors.success },
    interRow: { flexDirection: "row", alignItems: "center", marginTop: spacing.xs + 2 },
    interNum: {
      marginLeft: 3,
      fontSize: fontSize.caption,
      color: colors.textTertiary,
      fontVariant: ["tabular-nums"],
    },

    actionRow: {
      flexDirection: "row",
      marginTop: spacing.md,
      paddingTop: spacing.sm,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    actionBtn: {
      flex: 1,
      alignItems: "center",
      paddingVertical: spacing.xs + 2,
      borderRadius: radius.sm,
    },
    actionDanger: { backgroundColor: colors.dangerSoft },
    actionText: { fontSize: fontSize.footnote, fontWeight: "600", color: colors.textSecondary },
  });
}
