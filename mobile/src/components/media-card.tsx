import { AppIcon } from "@/components/AppIcon";
import { Image } from "expo-image";
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";

import { resolveMediaUrl } from "@/lib/media";
import { contentKindLabel, contentKindTone } from "@/theme/accent";
import { SmartImage } from "@/components/smart-image";
import { radius, spacing } from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";

export type MediaAspect = "16:9" | "4:3" | "1:1";

const ASPECT_RATIOS: Record<MediaAspect, number> = {
  "16:9": 16 / 9,
  "4:3": 4 / 3,
  "1:1": 1,
};

/**
 * Unified cover image card (2.0).
 *
 * A width-agnostic media block — the parent controls how wide it is; the card
 * only sets its own aspect ratio. Renders the cover, a top-left content-kind
 * pill, an optional bottom scrim with a mini author row and a like pill, and a
 * tinted placeholder with a type icon when there is no image.
 *
 * No fixed width and no extra native deps: it uses expo-image (already shipped)
 * and a translucent scrim instead of a gradient, so it drops straight into the
 * feed, circles and profile grids.
 */
export function MediaCard({
  uri,
  aspect = "16:9",
  kind,
  label,
  authorName,
  authorUri,
  likeCount,
  liked,
  onPress,
  style,
  accessibilityLabel,
}: {
  uri?: string | null;
  aspect?: MediaAspect;
  kind?: string | null;
  /** Override the auto kind label (e.g. a custom pill text). */
  label?: string | null;
  authorName?: string | null;
  authorUri?: string | null;
  likeCount?: number;
  liked?: boolean;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const colors = useColors();
  const styles = useStyles();

  const tone = contentKindTone(kind);
  const kindLabel = label ?? (kind ? contentKindLabel(kind) : null);
  const author = authorUri ? resolveMediaUrl(authorUri) : null;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="imagebutton"
      accessibilityLabel={accessibilityLabel ?? (kindLabel ? `${kindLabel}，查看大图` : "查看图片")}
      style={[styles.wrap, { borderRadius: radius.lg, aspectRatio: ASPECT_RATIOS[aspect] }, style]}
    >
      {/* W12.2: SmartImage owns the three-state cover (gradient placeholder while
          loading, tap-to-retry on error, fade-in on success). Kind pill + author
          footer stay as overlays above it and stay readable in every state. */}
      <SmartImage
        uri={uri ?? undefined}
        kind={kind}
        title={kindLabel}
        contentFit="cover"
        style={StyleSheet.absoluteFill}
      />

      {kindLabel ? (
        <View style={[styles.kindPill, { backgroundColor: tone.soft }]}>
          <View style={[styles.kindDot, { backgroundColor: tone.base }]} />
          <Text style={[styles.kindText, { color: tone.ink }]} numberOfLines={1}>
            {kindLabel}
          </Text>
        </View>
      ) : null}

      {authorName || typeof likeCount === "number" ? (
        <View style={styles.footer}>
          <View style={styles.footerRow}>
            {authorName ? (
              <View style={styles.authorRow}>
                {author ? (
                  <Image source={{ uri: author }} style={styles.miniAvatar} />
                ) : (
                  <View style={[styles.miniAvatar, styles.miniAvatarFallback]}>
                    <Text style={styles.miniAvatarText}>{authorName.slice(0, 1)}</Text>
                  </View>
                )}
                <Text style={styles.authorName} numberOfLines={1}>
                  {authorName}
                </Text>
              </View>
            ) : (
              <View />
            )}
            {typeof likeCount === "number" ? (
              <View style={styles.likePill}>
                <AppIcon
                  name={liked ? "heart" : "heart-outline"}
                  size={12}
                  color={liked ? "#FF6B74" : "rgba(255,255,255,0.95)"}
                />
                <Text style={styles.likeText} numberOfLines={1}>
                  {likeCount > 999 ? "1k+" : String(likeCount)}
                </Text>
              </View>
            ) : null}
          </View>
        </View>
      ) : null}
    </Pressable>
  );
}

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
  wrap: {
    width: "100%",
    overflow: "hidden",
    backgroundColor: colors.skeleton,
  },
  placeholder: {
    alignItems: "center",
    justifyContent: "center",
  },
  kindPill: {
    position: "absolute",
    top: spacing.sm,
    left: spacing.sm,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  kindDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  kindText: {
    fontSize: 11,
    fontWeight: "700",
  },
  footer: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(10, 14, 16, 0.42)",
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
  },
  footerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  authorRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexShrink: 1,
  },
  miniAvatar: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.surfaceMuted,
  },
  miniAvatarFallback: {
    alignItems: "center",
    justifyContent: "center",
  },
  miniAvatarText: {
    fontSize: 10,
    fontWeight: "700",
    color: colors.textInverse,
  },
  authorName: {
    color: colors.textInverse,
    fontSize: 12,
    fontWeight: "600",
    maxWidth: 120,
  },
  likePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingLeft: 6,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  likeText: {
    color: colors.textInverse,
    fontSize: 11,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  });
}
