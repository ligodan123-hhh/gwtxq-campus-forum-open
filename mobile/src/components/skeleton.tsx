import { useEffect, useRef } from "react";
import { Animated, StyleSheet, View, type ViewStyle } from "react-native";

import { radius } from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";

type Colors = ReturnType<typeof useColors>;

/**
 * Shimmering placeholder block.
 *
 * Uses the native driver so the animation never competes with list scrolling,
 * which is the main reason loading states feel janky in RN.
 */
export function Skeleton({
  width,
  height,
  style,
  rounded = radius.sm,
}: {
  width?: number | `${number}%`;
  height: number;
  style?: ViewStyle;
  rounded?: number;
}) {
  const pulse = useRef(new Animated.Value(0.4)).current;
  const colors = useColors();
  const styles = useStyles(colors);

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 700,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0.4,
          duration: 700,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return (
    <Animated.View
      style={[
        styles.block,
        { width: width ?? "100%", height, borderRadius: rounded, opacity: pulse },
        style,
      ]}
    />
  );
}

/** Placeholder shaped like a feed card, so layout does not jump when data lands. */
export function PostCardSkeleton() {
  const styles = useStyles(useColors());
  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <Skeleton width={40} height={40} rounded={20} />
        <View style={styles.rowText}>
          <Skeleton width="45%" height={13} />
          <Skeleton width="30%" height={11} style={styles.gapTop} />
        </View>
      </View>
      <Skeleton width="85%" height={15} style={styles.gapTop} />
      <Skeleton width="70%" height={15} style={styles.gapSmall} />
      <Skeleton width="100%" height={120} style={styles.gapTop} rounded={radius.md} />
      <View style={[styles.row, styles.gapTop]}>
        <Skeleton width={56} height={13} />
        <Skeleton width={56} height={13} />
      </View>
    </View>
  );
}

export function FeedSkeleton({ count = 3 }: { count?: number }) {
  return (
    <View>
      {Array.from({ length: count }, (_, index) => (
        <PostCardSkeleton key={index} />
      ))}
    </View>
  );
}

/** Image-led feed card skeleton: 16:9 cover block + author/text rows (2.0). */
export function MediaCardSkeleton() {
  const styles = useStyles(useColors());
  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <Skeleton width={40} height={40} rounded={20} />
        <View style={styles.rowText}>
          <Skeleton width="45%" height={13} />
          <Skeleton width="30%" height={11} style={styles.gapTop} />
        </View>
      </View>
      <Skeleton width="100%" height={180} style={styles.gapTop} rounded={radius.lg} />
      <Skeleton width="80%" height={15} style={styles.gapTop} />
      <Skeleton width="60%" height={15} style={styles.gapSmall} />
    </View>
  );
}

function useStyles(colors: Colors) {
  return StyleSheet.create({
    block: {
      backgroundColor: colors.skeleton,
    },
    card: {
      backgroundColor: colors.surface,
      borderRadius: radius.xl,
      borderWidth: 1,
      borderColor: colors.borderSoft,
      paddingHorizontal: 15,
      paddingTop: 15,
      paddingBottom: 12,
      marginHorizontal: 16,
      marginBottom: 12,
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
    },
    rowText: {
      flex: 1,
      marginLeft: 10,
    },
    gapTop: {
      marginTop: 10,
    },
    gapSmall: {
      marginTop: 6,
    },
  });
}
