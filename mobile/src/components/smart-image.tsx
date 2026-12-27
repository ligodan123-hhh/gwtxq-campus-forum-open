import { AppIcon } from "@/components/AppIcon";
import { Image } from "expo-image";
import { useEffect, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { useContentKindTone, type KindTone } from "@/theme/accent";
import { fontSize, lineHeight } from "@/theme/tokens";

type IconName = string;

const AnimatedImage = Animated.createAnimatedComponent(Image);

/** Max automatic retries before we drop into the tap-to-retry error state. */
const MAX_AUTO_RETRIES = 2;
/** Pause between an auto-retry and the next attempt (let the network settle). */
const RETRY_BACKOFF_MS = 500;

/**
 * Icon per content kind (shared by the feed cards so the placeholder reads the
 * same as the live cover's kind badge). Unknown kinds fall back to a generic
 * image glyph.
 */
export function contentKindIconName(kind?: string | null): IconName {
  switch ((kind ?? "").trim().toLowerCase()) {
    case "buddy":
      return "people-outline";
    case "market":
      return "pricetag-outline";
    case "errand":
      return "construct-outline";
    case "skills":
      return "school-outline";
    case "lost":
      return "search-outline";
    case "treehole":
      return "leaf-outline";
    default:
      return "image-outline";
  }
}

/**
 * SmartImage (W12.2) — the one network-image container for the whole app.
 *
 * Three visual states, never a dead white/grey block:
 *
 *  - **loading**: a two-tint vertical gradient built from the content kind's
 *    emotion colour (soft base + a lighter top wash + a deeper bottom wash,
 *    stacked Views because expo-linear-gradient is intentionally not added),
 *    a semi-transparent kind icon centred, and an optional sweeping shimmer.
 *  - **error/timeout**: the same gradient, a touch darker, with the kind icon,
 *    the post title (truncated) and a light "点击重试" cue. Tapping resets the
 *    loader so the image re-requests. expo-image has no built-in timeout, so
 *    `onError` drives up to `MAX_AUTO_RETRIES` automatic retries (key change
 *    remount forces a fresh load) before showing this state.
 *  - **success**: expo-image renders the bitmap with `contentFit`; on `onLoad`
 *    it fades in (260ms) over the gradient placeholder instead of popping in.
 *
 * The parent keeps the kind badge / title / author / counts as its own layer
 * above or beside this container, so that text stays fully readable in every
 * state. A `uri` of `undefined`/empty means "no image at all" — it renders the
 * static gradient placeholder with no retry affordance.
 */
export function SmartImage({
  uri,
  kind,
  style,
  contentFit = "cover",
  title,
  onPress,
  onLongPress,
  showShimmer = true,
  iconSize = 34,
  priority = "high",
  accessibilityLabel,
}: {
  uri?: string | null;
  kind?: string | null;
  style?: StyleProp<ViewStyle>;
  contentFit?: "cover" | "contain";
  title?: string | null;
  onPress?: () => void;
  onLongPress?: () => void;
  showShimmer?: boolean;
  iconSize?: number;
  priority?: "high" | "normal";
  accessibilityLabel?: string;
}) {
  const tone = useContentKindTone(kind);

  const hasUri = Boolean(uri);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [retrying, setRetrying] = useState(false);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Reset the machine whenever the source changes (e.g. a different post, or a
  // manual retry that bumped the uri-derived key).
  useEffect(() => {
    if (retryTimer.current) clearTimeout(retryTimer.current);
    setLoaded(false);
    setFailed(false);
    setRetry(0);
    setRetrying(false);
  }, [uri]);

  useEffect(() => {
    return () => {
      if (retryTimer.current) clearTimeout(retryTimer.current);
    };
  }, []);

  const fade = useRef(new Animated.Value(0)).current;
  const shimmer = useRef(new Animated.Value(0)).current;

  const isLoading = hasUri && !loaded && !failed;

  // Shimmer sweep only while genuinely waiting on the bytes.
  useEffect(() => {
    if (!showShimmer || !isLoading) return;
    shimmer.setValue(0);
    const loop = Animated.loop(
      Animated.timing(shimmer, {
        toValue: 1,
        duration: 1400,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [showShimmer, isLoading, shimmer]);

  const shimmerTranslate = shimmer.interpolate({
    inputRange: [0, 1],
    outputRange: [-140, 480],
  });

  const handleLoad = () => {
    setRetrying(false);
    setLoaded(true);
    Animated.timing(fade, {
      toValue: 1,
      duration: 260,
      easing: Easing.out(Easing.ease),
      useNativeDriver: true,
    }).start();
  };

  const handleError = () => {
    if (failed) return;
    if (retry < MAX_AUTO_RETRIES) {
      setRetrying(true);
      retryTimer.current = setTimeout(() => {
        setRetry((c) => c + 1);
        setRetrying(false);
      }, RETRY_BACKOFF_MS);
    } else {
      setFailed(true);
    }
  };

  const manualRetry = () => {
    if (retryTimer.current) clearTimeout(retryTimer.current);
    setFailed(false);
    setLoaded(false);
    setRetrying(false);
    // Bumping retry forces a remount of the same uri.
    setRetry((c) => c + 1);
  };

  const glyph = failed
    ? "cloud-offline-outline"
    : contentKindIconName(kind);

  const body = (
    <>
      <GradientPlaceholder tone={tone} />

      {/* Center content: kind icon (loading / no image) or icon+title+retry (error). */}
      {failed ? (
        <Pressable
          onPress={manualRetry}
          onLongPress={onLongPress}
          delayLongPress={260}
          accessibilityRole="button"
          accessibilityLabel="图片加载失败，点击重试"
          style={styles.errorLayer}
        >
          <View style={styles.errorScrim} />
          <AppIcon name={glyph} size={iconSize + 2} color="#FFFFFF" />
          {title ? (
            <Text style={styles.errorTitle} numberOfLines={2}>
              {title}
            </Text>
          ) : null}
          <View style={styles.retryRow}>
            <AppIcon name="refresh" size={11} color="#FFFFFF" />
            <Text style={styles.retryText}>点击重试</Text>
          </View>
        </Pressable>
      ) : (
        <View style={styles.centerIcon} pointerEvents="none">
          <AppIcon name={glyph} size={iconSize} color={tone.base} />
        </View>
      )}

      {/* Shimmer sweep while waiting on the bytes. */}
      {showShimmer && isLoading ? (
        <Animated.View
          pointerEvents="none"
          style={[styles.shimmerBand, { transform: [{ translateX: shimmerTranslate }] }]}
        />
      ) : null}

      {/* The real bitmap fades in over the placeholder. During a retry back-off
          window we keep it unmounted so the placeholder stays up. */}
      {hasUri && !failed && !retrying ? (
        <AnimatedImage
          key={`${uri}#${retry}`}
          source={{ uri: uri as string }}
          cachePolicy="memory-disk"
          priority={priority}
          style={[StyleSheet.absoluteFill, { opacity: fade }]}
          contentFit={contentFit}
          onLoad={handleLoad}
          onError={handleError}
        />
      ) : null}
    </>
  );

  if (onPress || (onLongPress && !failed)) {
    return (
      <Pressable
        onPress={onPress}
        onLongPress={failed ? undefined : onLongPress}
        delayLongPress={260}
        accessibilityRole="imagebutton"
        accessibilityLabel={accessibilityLabel ?? title ?? "查看图片"}
        style={[styles.container, style]}
      >
        {body}
      </Pressable>
    );
  }
  return <View style={[styles.container, style]}>{body}</View>;
}

/**
 * Two-tint vertical gradient built from stacked Views (no expo-linear-gradient
 * dependency). Base = the kind's soft tint; a translucent base-colour wash sits
 * on top (lighter) and a deeper wash on the bottom, so the block reads as a
 * designed placeholder rather than a flat colour.
 */
function GradientPlaceholder({ tone }: { tone: KindTone }) {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <View style={[StyleSheet.absoluteFill, { backgroundColor: tone.soft }]} />
      <View style={[styles.gradTop, { backgroundColor: tone.base, opacity: 0.16 }]} />
      <View style={[styles.gradBottom, { backgroundColor: tone.base, opacity: 0.1 }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    overflow: "hidden",
    backgroundColor: "transparent",
  },
  gradTop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: "55%",
  },
  gradBottom: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    height: "45%",
  },
  centerIcon: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
  },
  shimmerBand: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: 110,
    backgroundColor: "rgba(255,255,255,0.28)",
  },
  errorLayer: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  errorScrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.12)",
  },
  errorTitle: {
    marginTop: 8,
    color: "#FFFFFF",
    fontSize: fontSize.caption,
    lineHeight: lineHeight.caption + 2,
    fontWeight: "600",
    textAlign: "center",
    opacity: 0.95,
  },
  retryRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.22)",
  },
  retryText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "700",
  },
});
