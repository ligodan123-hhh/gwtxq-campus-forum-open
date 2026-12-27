import { AppIcon } from "@/components/AppIcon";
import { Image } from "expo-image";
import { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import type { ContentViewModel, MediaRef } from "@/api/types";
import { contentKindLabel, contentKindTone } from "@/theme/accent";
import { resolveMediaUrl } from "@/lib/media";
import { useColors } from "@/theme/ThemeContext";
import { colors as lightColors, elevation, fontSize, lineHeight, radius, spacing } from "@/theme/tokens";

/* ------------------------------------------------------------- data helpers */

function firstMedia(post: ContentViewModel): MediaRef | null {
  const ref = post.bodyMedia?.[0] ?? post.media?.[0] ?? null;
  return ref && ref.publicUrl ? ref : null;
}

function hasMedia(post: ContentViewModel): boolean {
  return Boolean(firstMedia(post));
}

/** Estimated cover height (px) for a card of the given column width. */
function coverHeight(post: ContentViewModel, cardWidth: number): number {
  const ref = firstMedia(post);
  if (ref?.width && ref?.height && ref.width > 0) {
    const h = (cardWidth * ref.height) / ref.width;
    return Math.max(140, Math.min(cardWidth * 1.5, h));
  }
  // No real dims: a 3:4 portrait cover reads as the wall's signature ratio.
  return Math.round(cardWidth * 1.33);
}

/** Greedy two-column balance by estimated card height (pure JS, no lib). */
export function buildWallColumns(
  posts: ContentViewModel[],
  cardWidth: number,
): [ContentViewModel[], ContentViewModel[]] {
  const left: ContentViewModel[] = [];
  const right: ContentViewModel[] = [];
  let leftH = 0;
  let rightH = 0;
  for (const post of posts) {
    const h = hasMedia(post) ? coverHeight(post, cardWidth) : 132;
    if (leftH <= rightH) {
      left.push(post);
      leftH += h;
    } else {
      right.push(post);
      rightH += h;
    }
  }
  return [left, right];
}

function compactCount(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return String(n);
}

/* ------------------------------------------------------------- Wall card */

/**
 * 小红书式图文墙卡片（2.0）。
 *
 * 有图帖：封面图 + 底部暗色渐变遮罩 + 白色两行标题 + 点赞数。
 * 无图帖：主题文字卡 + 标题 + 摘要 + 互动数。
 *
 * 标题直接压在封面底部遮罩上（与首页 WaterfallCard 的「标题在封面下」不同），
 * 这是「我的」图文墙的标志性版式。
 */
export function ProfileWallCard({
  post,
  width,
  onPress,
}: {
  post: ContentViewModel;
  width: number;
  onPress: (post: ContentViewModel) => void;
}) {
  const image = useMemo(() => {
    const ref = firstMedia(post);
    return resolveMediaUrl(ref?.publicUrl ?? null);
  }, [post]);

  if (image) {
    return (
      <ImageWallCard post={post} width={width} image={image} onPress={onPress} />
    );
  }
  return <TextWallCard post={post} width={width} onPress={onPress} />;
}

function ImageWallCard({
  post,
  width,
  image,
  onPress,
}: {
  post: ContentViewModel;
  width: number;
  image: string;
  onPress: (post: ContentViewModel) => void;
}) {
  const tone = contentKindTone(post.kind);
  const kindLabel = contentKindLabel(post.kind);
  const ch = coverHeight(post, width);

  return (
    <Pressable
      onPress={() => onPress(post)}
      accessibilityRole="button"
      accessibilityLabel={post.title || "查看帖子"}
      style={({ pressed }) => [styles.imgCard, { width, height: ch }, pressed && styles.cardPressed]}
    >
      <Image
        source={{ uri: image }}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        transition={180}
        cachePolicy="memory-disk"
      />
      {/* kind pill, top-left */}
      <View style={[styles.kindPill, { backgroundColor: tone.base }]}>
        <Text style={styles.kindText} numberOfLines={1}>
          {kindLabel}
        </Text>
      </View>
      {/* bottom mask */}
      <View style={styles.mask}>
        <Text style={styles.imgTitle} numberOfLines={2}>
          {post.title || post.summary}
        </Text>
        <View style={styles.likeRow}>
          <AppIcon name="heart" size={11} color={lightColors.textInverse} />
          <Text style={styles.likeText} numberOfLines={1}>
            {compactCount(post.interaction.likeCount)}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

function TextWallCard({
  post,
  width,
  onPress,
}: {
  post: ContentViewModel;
  width: number;
  onPress: (post: ContentViewModel) => void;
}) {
  const colors = useColors();
  return (
    <Pressable
      onPress={() => onPress(post)}
      accessibilityRole="button"
      accessibilityLabel={post.title || "查看帖子"}
      style={({ pressed }) => [
        styles.textCard,
        { width, backgroundColor: colors.surface },
        pressed && styles.cardPressed,
      ]}
    >
      <Text style={[styles.textTitle, { color: colors.text }]} numberOfLines={3}>
        {post.title || post.summary}
      </Text>
      {post.summary ? (
        <Text style={[styles.textSum, { color: colors.textSecondary }]} numberOfLines={2}>
          {post.summary}
        </Text>
      ) : null}
      <View style={styles.textFoot}>
        <View style={styles.textFootItem}>
          <AppIcon name="heart" size={11} color={colors.textTertiary} />
          <Text style={[styles.textFootText, { color: colors.textTertiary }]}>{compactCount(post.interaction.likeCount)}</Text>
        </View>
        <View style={styles.textFootItem}>
          <AppIcon name="chatbubble-outline" size={11} color={colors.textTertiary} />
          <Text style={[styles.textFootText, { color: colors.textTertiary }]}>{compactCount(post.interaction.commentCount)}</Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  imgCard: {
    borderRadius: radius.lg,
    overflow: "hidden",
    marginBottom: spacing.sm + 2,
    backgroundColor: lightColors.skeleton,
    ...elevation.cardSm,
  },
  textCard: {
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: spacing.sm + 2,
    minHeight: 132,
    justifyContent: "space-between",
    ...elevation.cardSm,
  },
  cardPressed: { opacity: 0.9 },
  kindPill: {
    position: "absolute",
    top: 8,
    left: 8,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.pill,
    zIndex: 2,
  },
  kindText: { color: lightColors.textInverse, fontSize: fontSize.badge, fontWeight: "700" },
  mask: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.sm + 2,
    paddingTop: spacing.xl + 4,
    paddingBottom: spacing.sm + 2,
    backgroundColor: "rgba(10,14,16,0.42)",
  },
  imgTitle: {
    color: lightColors.textInverse,
    fontSize: fontSize.caption,
    lineHeight: lineHeight.caption + 2,
    fontWeight: "600",
  },
  likeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    marginTop: spacing.xxs + 1,
  },
  likeText: {
    color: lightColors.textInverse,
    fontSize: fontSize.badge,
    fontWeight: "700",
  },
  textTitle: {
    fontSize: fontSize.footnote,
    lineHeight: lineHeight.footnote + 2,
    fontWeight: "700",
  },
  textSum: {
    marginTop: spacing.xxs + 1,
    fontSize: fontSize.caption,
    lineHeight: lineHeight.caption,
    flex: 1,
  },
  textFoot: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginTop: spacing.sm,
  },
  textFootItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  textFootText: {
    fontSize: fontSize.caption,
  },
});
