import { AppIcon } from "@/components/AppIcon";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { fontSize, radius, spacing } from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";
/**
 * Shared state surfaces.
 *
 * Every list in the app renders one of these instead of inventing its own
 * empty/error copy, which keeps tone consistent and guarantees that a failed
 * request always offers a retry rather than a dead end. Colours come from the
 * active theme so empty/error/loading read correctly in dark mode too.
 */

export function EmptyState({
  icon = "chatbubble-ellipses-outline",
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon?: string;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <View style={styles.center}>
      <View style={[styles.artCircle, { backgroundColor: colors.brandSoft }]}>
        <AppIcon name={icon} size={40} color={colors.brand} />
      </View>
      <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
      {description ? <Text style={[styles.description, { color: colors.textSecondary }]}>{description}</Text> : null}
      {actionLabel && onAction ? (
        <Pressable
          onPress={onAction}
          style={({ pressed }) => [styles.button, { backgroundColor: colors.brand }, pressed && styles.buttonPressed]}
        >
          <Text style={[styles.buttonLabel, { color: colors.textInverse }]}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message?: string;
  onRetry?: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <View style={styles.center}>
      <AppIcon name="cloud-offline-outline" size={44} color={colors.textTertiary} />
      <Text style={[styles.title, { color: colors.text }]}>加载失败</Text>
      <Text style={[styles.description, { color: colors.textSecondary }]}>
        {message ?? "网络似乎不太稳定，请稍后重试。"}
      </Text>
      {onRetry ? (
        <Pressable
          onPress={onRetry}
          style={({ pressed }) => [styles.button, { backgroundColor: colors.brand }, pressed && styles.buttonPressed]}
        >
          <Text style={[styles.buttonLabel, { color: colors.textInverse }]}>重新加载</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function LoadingState({ label }: { label?: string }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <View style={styles.center}>
      <ActivityIndicator color={colors.brand} />
      {label ? <Text style={[styles.description, { color: colors.textSecondary }]}>{label}</Text> : null}
    </View>
  );
}

/** Footer shown while an infinite list fetches its next page. */
export function ListFooter({
  loading,
  exhausted,
  exhaustedLabel = "没有更多了",
  errorMessage,
  onRetry,
}: {
  loading: boolean;
  exhausted: boolean;
  exhaustedLabel?: string;
  errorMessage?: string;
  onRetry?: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  if (loading) {
    return (
      <View style={styles.footer}>
        <ActivityIndicator size="small" color={colors.textTertiary} />
      </View>
    );
  }
  if (errorMessage) {
    return <View style={[styles.footer, { gap: spacing.sm, paddingHorizontal: spacing.lg }]}>
      <Text accessibilityRole="alert" style={[styles.footerText, { color: colors.textSecondary }]}>{errorMessage}</Text>
      {onRetry ? <Pressable accessibilityRole="button" accessibilityLabel="重试加载内容" onPress={onRetry} style={({ pressed }) => [styles.button, { minHeight: 44, backgroundColor: colors.brand }, pressed && styles.buttonPressed]}><Text style={[styles.buttonLabel, { color: colors.textInverse }]}>重试加载</Text></Pressable> : null}
    </View>;
  }
  if (exhausted) {
    return (
      <View style={styles.footer}>
        <Text style={[styles.footerText, { color: colors.textTertiary }]}>{exhaustedLabel}</Text>
      </View>
    );
  }
  return <View style={styles.footer} />;
}

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
    center: {
      alignItems: "center",
      justifyContent: "center",
      paddingVertical: spacing.xxl + spacing.lg,
      paddingHorizontal: spacing.xl,
    },
    artCircle: {
      width: 88,
      height: 88,
      borderRadius: 44,
      alignItems: "center",
      justifyContent: "center",
    },
    title: {
      marginTop: spacing.lg,
      fontSize: fontSize.bodyLarge,
      fontWeight: "600",
    },
    description: {
      marginTop: spacing.xs,
      fontSize: fontSize.footnote,
      textAlign: "center",
      lineHeight: 20,
    },
    button: {
      marginTop: spacing.lg,
      paddingHorizontal: spacing.xl,
      paddingVertical: spacing.sm + 2,
      borderRadius: radius.pill,
    },
    buttonPressed: { opacity: 0.85 },
    buttonLabel: {
      fontSize: fontSize.body,
      fontWeight: "600",
    },
    footer: {
      paddingVertical: spacing.lg,
      alignItems: "center",
    },
    footerText: {
      fontSize: fontSize.caption,
    },
  });
}
