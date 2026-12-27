import { AppIcon } from "@/components/AppIcon";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { Animated, Pressable, Share, StyleSheet, Text, View } from "react-native";

import { getApiBaseUrl } from "@/api/client";
import type { ContentViewModel } from "@/api/types";
import { ActionSheet, type ActionSheetItem } from "@/components/action-sheet";
import { confirm } from "@/components/feedback";
import { Avatar, ContentKindBadge, MediaCard, Tag, type IconName } from "@/components/ui";
import { SmartImage } from "@/components/smart-image";
import { IdentityNameplate } from "@/components/identity-nameplate";
import { useAuth } from "@/auth/auth-context";
import { useBlockProfile, useDeletePost } from "@/hooks/queries";
import { hapticLight, hapticMedium } from "@/lib/haptics";
import type { RootStackParamList } from "@/navigation/types";

type Nav = NativeStackNavigationProp<RootStackParamList>;
import { formatRelativeTime } from "@/lib/format";
import { isLetterContent, LETTER_SURFACE } from "@/lib/content-letter";
import { resolveMediaUrl } from "@/lib/media";
import { kindMeta } from "@/theme/accent";
import { accents, animation, elevation, fontSize, lineHeight, radius, spacing } from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";

/**
 * One feed item — a floating white card and the design-system master for any
 * content surface (feed, circle, profile, search).
 *
 * Memoised on the content id plus interaction counters so a single like does
 * not re-render every visible card.
 */
export const PostCard = memo(
  function PostCard({
    post,
    onPress,
    onPressAuthor,
    onToggleLike,
    onToggleSave,
  }: {
    post: ContentViewModel;
    onPress: (post: ContentViewModel) => void;
    onPressAuthor?: (authorId: string) => void;
    onToggleLike?: (post: ContentViewModel) => void;
    onToggleSave?: (post: ContentViewModel) => void;
  }) {
    const colors = useColors();
    const styles = useStyles();
    const images = collectImages(post);
    const interaction = post.interaction;
    const navigation = useNavigation<Nav>();
    const queryClient = useQueryClient();
    const { session } = useAuth();
    const blockAuthor = useBlockProfile(post.author.id);
    const deletePost = useDeletePost();
    const [sheetOpen, setSheetOpen] = useState(false);
    const isOwn = Boolean(post.isOwn || (post.author.id && session?.user.id === post.author.id));
    const letter = isLetterContent(post);

    const share = useCallback(() => {
      const url = `${getApiBaseUrl()}${post.detailHref}`;
      const title = post.hasExplicitTitle && post.title ? post.title : "校园同学圈";
      void Share.share({ message: `${title}\n${url}`, url }).catch(() => undefined);
    }, [post.detailHref, post.hasExplicitTitle, post.title]);

    // Lightweight native touch feedback on the primary interactions.
    const handleLike = useCallback(() => {
      hapticLight();
      onToggleLike?.(post);
    }, [onToggleLike, post]);
    const handleSave = useCallback(() => {
      hapticLight();
      onToggleSave?.(post);
    }, [onToggleSave, post]);

    const openSheet = useCallback(() => {
      hapticMedium();
      setSheetOpen(true);
    }, []);

    const confirmBlock = useCallback(() => {
      void confirm({
        title: "屏蔽作者",
        message: `屏蔽后将不再展示「${post.author.name}」的内容，也不能继续私信，可在设置中解除。`,
        confirmLabel: "屏蔽",
        danger: true,
      }).then((ok) => {
        if (!ok) return;
        blockAuthor
          .mutateAsync("block")
          .then(() => queryClient.invalidateQueries({ queryKey: ["feed"] }))
          .catch(() => undefined);
      });
    }, [blockAuthor, post.author.name, queryClient]);

    const confirmDelete = useCallback(() => {
      void confirm({
        title: "删除内容",
        message: "确定删除这条发布吗？此操作不可撤销。",
        confirmLabel: "删除",
        danger: true,
      }).then((ok) => {
        if (ok) deletePost.mutateAsync(post.contentId).catch(() => undefined);
      });
    }, [deletePost, post.contentId]);

    const sheetItems: ActionSheetItem[] = isOwn
      ? [
          { key: "share", label: "分享", icon: "share-social-outline", onSelect: share },
          {
            key: "delete",
            label: "删除",
            description: "删除后不可恢复",
            icon: "trash-outline",
            danger: true,
            onSelect: confirmDelete,
          },
        ]
      : [
          ...(onToggleLike
            ? [
                {
                  key: "like",
                  label: interaction.liked ? "取消点赞" : "点赞",
                  icon: (interaction.liked ? "heart" : "heart-outline") as IconName,
                  onSelect: handleLike,
                },
              ]
            : []),
          ...(onToggleSave
            ? [
                {
                  key: "save",
                  label: interaction.saved ? "取消收藏" : "收藏",
                  icon: (interaction.saved ? "bookmark" : "bookmark-outline") as IconName,
                  onSelect: handleSave,
                },
              ]
            : []),
          { key: "share", label: "分享", icon: "share-social-outline", onSelect: share },
          {
            key: "report",
            label: "举报",
            description: "选择原因并提交审核",
            icon: "flag-outline",
            danger: true,
            onSelect: () =>
              navigation.navigate("Report", {
                targetType: "post",
                targetId: post.contentId,
                title: post.title,
              }),
          },
          ...(!post.author.anonymous ? [{
            key: "block",
            label: "屏蔽作者",
            description: "不再看到对方内容并停止私信",
            icon: "ban-outline",
            danger: true,
            onSelect: confirmBlock,
          } as ActionSheetItem] : []),
        ];

    return (
      <View style={[styles.card, letter && styles.cardLetter]}>
        <PostHeader post={post} onPressAuthor={onPressAuthor} onMore={openSheet} letter={letter} />

        <Pressable
          onPress={() => onPress(post)}
          onLongPress={openSheet}
          accessibilityRole="button"
          accessibilityLabel={post.title || "查看帖子"}
          testID="post-card"
          style={({ pressed }) => [pressed && styles.cardBodyPressed]}
        >
          <ContentKindBadge kind={post.kind} style={styles.kindBadge} />

          {post.hasExplicitTitle && post.title ? (
            <Text style={[styles.title, letter && styles.titleLetter]} numberOfLines={2}>
              {post.title}
            </Text>
          ) : null}

          {post.summary ? (
            <Text style={[styles.body, letter && styles.bodyLetter]} numberOfLines={4}>
              {post.summary}
            </Text>
          ) : null}

          {images.length > 0 ? <PostMedia post={post} images={images} /> : null}

          {post.tags.length > 0 ? (
            <View style={styles.tagRow}>
              {post.tags.slice(0, 3).map((tag) => (
                <Tag key={tag} label={`#${tag}`} accent={accents.teal} emphasised />
              ))}
            </View>
          ) : null}
        </Pressable>

        <PostActions
          interaction={interaction}
          onComment={() => onPress(post)}
          onLike={handleLike}
          onSave={handleSave}
          onShare={share}
          likeEnabled={Boolean(onToggleLike)}
          saveEnabled={Boolean(onToggleSave)}
          letter={letter}
        />

        <ActionSheet
          visible={sheetOpen}
          onClose={() => setSheetOpen(false)}
          title={post.hasExplicitTitle && post.title ? post.title : "更多操作"}
          items={sheetItems}
        />
      </View>
    );
  },
  (prev, next) =>
    prev.post.contentId === next.post.contentId &&
    prev.post.interaction.liked === next.post.interaction.liked &&
    prev.post.interaction.likeCount === next.post.interaction.likeCount &&
    prev.post.interaction.commentCount === next.post.interaction.commentCount &&
    prev.post.interaction.saved === next.post.interaction.saved &&
    prev.post.interaction.saveCount === next.post.interaction.saveCount,
);

/* --------------------------------------------------------------- Post header */

export function PostHeader({
  post,
  onPressAuthor,
  onMore,
  letter = false,
}: {
  post: ContentViewModel;
  onPressAuthor?: (authorId: string) => void;
  onMore?: () => void;
  letter?: boolean;
}) {
  const colors = useColors();
  const styles = useStyles();

  const meta = kindMeta(post.kind);
  const time = formatRelativeTime(post.createdAtIso ?? post.createdAt);
  const handle = post.author.handle ? `@${post.author.handle}` : null;
  const originName = post.origin?.name ?? post.source?.name;
  const metaParts = [handle, originName && post.source?.type === "circle" ? originName : meta.label, time];

  const pressAuthor = useCallback(() => {
    if (!post.author.anonymous && post.author.id) onPressAuthor?.(post.author.id);
  }, [onPressAuthor, post.author.anonymous, post.author.id]);

  return (
    <View style={styles.header}>
      <Pressable
        onPress={pressAuthor}
        disabled={!onPressAuthor || post.author.anonymous || !post.author.id}
        style={styles.authorButton}
        accessibilityRole="button"
        accessibilityLabel={`查看 ${post.author.name} 的主页`}
      >
        <Avatar uri={post.author.avatarUrl} initials={post.author.initials} size={40} variant="solid" />
        <View style={styles.authorText}>
          <View style={styles.authorNameRow}>
            <Text style={[styles.authorName, letter && styles.authorNameLetter]} numberOfLines={1}>
              {post.author.name}
            </Text>
            <IdentityNameplate author={post.author} />
          </View>
          <Text style={[styles.metaLine, letter && styles.metaLineLetter]} numberOfLines={1}>
            {metaParts.filter(Boolean).join(" · ")}
          </Text>
        </View>
      </Pressable>

      {onMore ? (
        <Pressable
          onPress={onMore}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="更多操作"
          testID="post-more"
          style={({ pressed }) => [styles.moreBtn, letter && styles.moreBtnLetter, pressed && styles.moreBtnPressed]}
        >
          <AppIcon name="ellipsis-horizontal" size={18} color={letter ? colors.letterForeground : colors.textSecondary} />
        </Pressable>
      ) : null}
    </View>
  );
}

/* ---------------------------------------------------------------- Post media */

export function PostMedia({ post, images }: { post: ContentViewModel; images: string[] }) {
  const colors = useColors();
  const styles = useStyles();

  if (images.length === 1) {
    return (
      <View style={styles.mediaSingleWrap}>
        <MediaCard
          uri={images[0]}
          aspect="16:9"
          kind={post.kind}
          authorName={post.author.name}
          authorUri={post.author.avatarUrl}
          likeCount={post.interaction.likeCount}
          liked={post.interaction.liked}
        />
      </View>
    );
  }

  if (images.length === 2) {
    return (
      <View style={styles.mediaPair}>
        {images.slice(0, 2).map((uri, index) => (
          <View key={`${uri}-${index}`} style={styles.mediaPairCell}>
            <MediaImage uri={uri} kind={post.kind} title={post.title} style={styles.mediaPairImage} />
          </View>
        ))}
      </View>
    );
  }

  const visible = images.slice(0, 3);
  const remaining = images.length - visible.length;
  return (
    <View style={styles.mediaGrid}>
      {visible.map((uri, index) => (
        <View key={`${uri}-${index}`} style={styles.mediaCell}>
          <MediaImage uri={uri} kind={post.kind} title={post.title} style={styles.mediaImage} />
          {index === visible.length - 1 && remaining > 0 ? (
            <View style={styles.mediaOverlay} pointerEvents="none">
              <Text style={styles.mediaOverlayText}>+{remaining}</Text>
            </View>
          ) : null}
        </View>
      ))}
    </View>
  );
}

function MediaImage({
  uri,
  kind,
  title,
  style,
}: {
  uri: string;
  kind?: string | null;
  title?: string | null;
  style: object;
}) {
  return (
    <SmartImage
      uri={uri}
      kind={kind}
      title={title}
      contentFit="cover"
      iconSize={22}
      style={style}
    />
  );
}

/* -------------------------------------------------------------- Post actions */

export function PostActions({
  interaction,
  onComment,
  onLike,
  onSave,
  onShare,
  likeEnabled = true,
  saveEnabled = true,
  letter = false,
}: {
  interaction: ContentViewModel["interaction"];
  onComment?: () => void;
  onLike?: () => void;
  onSave?: () => void;
  onShare?: () => void;
  likeEnabled?: boolean;
  saveEnabled?: boolean;
letter?: boolean;
}) {
  const colors = useColors();
  const styles = useStyles();
  const mutedTint = letter ? colors.letterMuted : colors.textSecondary;

  return (
    <View style={styles.actions}>
      <Action
        icon="chatbubble-outline"
        tint={mutedTint}
        label={String(interaction.commentCount)}
        onPress={onComment}
        testID="post-comment"
      />
      <LikeRow
        liked={interaction.liked}
        likeCount={interaction.likeCount}
        tint={interaction.liked ? colors.danger : mutedTint}
        onPress={likeEnabled ? onLike : undefined}
      />
      <Action
        icon={interaction.saved ? "bookmark" : "bookmark-outline"}
        tint={interaction.saved ? colors.brand : mutedTint}
        label={String(interaction.saveCount)}
        onPress={saveEnabled ? onSave : undefined}
        testID="post-save"
      />
      <Action icon="share-social-outline" tint={mutedTint} label="分享" onPress={onShare} testID="post-share" />
    </View>
  );
}

/** Like row with the unified spring pulse (2.0). */
function LikeRow({
  liked,
  likeCount,
  tint,
  onPress,
}: {
  liked: boolean;
  likeCount: number;
  tint: string;
  onPress?: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();

  const scale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!liked) return;
    Animated.sequence([
      Animated.spring(scale, { toValue: 1.3, ...animation.spring, useNativeDriver: true }),
      Animated.spring(scale, { toValue: 1, ...animation.spring, useNativeDriver: true }),
    ]).start();
  }, [liked, scale]);

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      hitSlop={6}
      testID="post-like"
      accessibilityRole="button"
      accessibilityLabel={liked ? "取消点赞" : "点赞"}
      style={({ pressed }) => [styles.action, pressed && onPress && styles.actionPressed]}
    >
      <Animated.View style={{ transform: [{ scale }] }}>
        <AppIcon name={liked ? "heart" : "heart-outline"} size={18} color={tint} />
      </Animated.View>
      <Text style={[styles.actionLabel, { color: tint }]} numberOfLines={1}>
        {String(likeCount)}
      </Text>
    </Pressable>
  );
}

function Action({
  icon,
  tint,
  label,
  onPress,
  testID,
}: {
  icon: IconName;
  tint: string;
  label: string;
  onPress?: () => void;
  testID?: string;
}) {
  const colors = useColors();
  const styles = useStyles();

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      hitSlop={6}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.action, pressed && onPress && styles.actionPressed]}
    >
      <AppIcon name={icon} size={18} color={tint} />
      <Text style={[styles.actionLabel, { color: tint }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Pulls image URLs out of whichever media field this content shape uses. */
export function collectImages(post: ContentViewModel): string[] {
  const refs = [...(post.bodyMedia ?? []), ...(post.media ?? [])];
  const urls: string[] = [];
  for (const ref of refs) {
    const url = resolveMediaUrl(ref.publicUrl);
    if (url) urls.push(url);
  }
  return urls;
}

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    marginHorizontal: spacing.lg - 2,
    marginBottom: spacing.sm + 2,
    paddingHorizontal: 13,
    paddingTop: 13,
    ...elevation.cardMd,
  },
  cardBodyPressed: { opacity: 0.85 },
  cardLetter: {
    backgroundColor: colors.letter,
    borderColor: LETTER_SURFACE.border,
    borderWidth: StyleSheet.hairlineWidth,
    shadowOpacity: 0,
    elevation: 0,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
  },
  authorButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    marginRight: spacing.sm,
  },
  authorText: {
    flex: 1,
    marginLeft: spacing.sm + 2,
  },
  authorNameRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  authorName: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "700",
    color: colors.text,
    maxWidth: "60%",
  },
  metaLine: {
    marginTop: 2,
    fontSize: fontSize.caption,
    lineHeight: lineHeight.caption + 1,
    color: colors.textTertiary,
  },
  authorNameLetter: { color: colors.letterForeground },
  metaLineLetter: { color: colors.letterMuted },
  moreBtnLetter: { backgroundColor: LETTER_SURFACE.raised },
  moreBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.surfaceMuted,
    alignItems: "center",
    justifyContent: "center",
  },
  moreBtnPressed: { backgroundColor: colors.surfaceSunken },
  kindBadge: {
    alignSelf: "flex-start",
    marginBottom: spacing.xs + 2,
  },
  title: {
    marginTop: 9,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "700",
    color: colors.text,
    letterSpacing: -0.1,
  },
  body: {
    marginTop: spacing.sm - 2,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
  },
  titleLetter: { color: colors.letterForeground },
  bodyLetter: { color: colors.letterMuted },
  mediaSingleWrap: {
    marginTop: spacing.md,
    borderRadius: radius.lg,
    overflow: "hidden",
    backgroundColor: colors.skeleton,
  },
  mediaSingle: {
    width: "100%",
    aspectRatio: 4 / 3,
  },
  mediaPair: {
    marginTop: spacing.md,
    flexDirection: "row",
    gap: 5,
  },
  mediaPairCell: {
    flex: 1,
    aspectRatio: 1,
    borderRadius: radius.lg,
    overflow: "hidden",
    backgroundColor: colors.skeleton,
  },
  mediaPairImage: { width: "100%", height: "100%" },
  mediaGrid: {
    marginTop: spacing.md,
    flexDirection: "row",
    gap: 5,
  },
  mediaCell: {
    flex: 1,
    aspectRatio: 1,
    borderRadius: radius.md + 2,
    overflow: "hidden",
    backgroundColor: colors.skeleton,
  },
  mediaImage: {
    width: "100%",
    height: "100%",
  },
  mediaFailed: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceMuted,
  },
  mediaOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.overlay,
    alignItems: "center",
    justifyContent: "center",
  },
  mediaOverlayText: {
    color: colors.textInverse,
    fontSize: fontSize.h2,
    fontWeight: "800",
  },
  tagRow: {
    marginTop: spacing.md,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  actions: {
    marginTop: spacing.sm,
    marginHorizontal: -13,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    flexDirection: "row",
    alignItems: "center",
  },
  action: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    height: 40,
  },
  actionPressed: { opacity: 0.55 },
  actionLabel: {
    fontSize: fontSize.footnote,
    fontWeight: "600",
  },
  });
}
