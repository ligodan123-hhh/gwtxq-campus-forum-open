import { AppIcon } from "@/components/AppIcon";
import { Component, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { colors, fontSize, radius, spacing } from "@/theme/tokens";

/**
 * Top-level error boundary (2.0 W6).
 *
 * A render-time exception in any screen would otherwise drop the user to the
 * red dev screen (and, in release, to a silent white/black hang). This catches
 * it and shows a branded, recoverable fallback with a restart action instead.
 */
type Props = { children: ReactNode };
type State = { hasError: boolean };

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: unknown, info: unknown) {
    // Surface in the Metro console; never crash the host.
    if (__DEV__) console.error("[ErrorBoundary]", error, info);
  }

  private reset = () => this.setState({ hasError: false });

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <View style={styles.center}>
        <View style={styles.iconCircle}>
          <AppIcon name="warning-outline" size={40} color={colors.danger} />
        </View>
        <Text style={styles.title}>页面出了点问题</Text>
        <Text style={styles.description}>
          别担心，你的数据没有丢失。点下面的按钮重新加载试试。
        </Text>
        <Pressable
          onPress={this.reset}
          style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
        >
          <Text style={styles.buttonLabel}>重新加载</Text>
        </Pressable>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xl,
    backgroundColor: colors.background,
  },
  iconCircle: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: colors.dangerSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    marginTop: spacing.lg,
    fontSize: fontSize.bodyLarge,
    fontWeight: "700",
    color: colors.text,
  },
  description: {
    marginTop: spacing.xs,
    fontSize: fontSize.footnote,
    color: colors.textSecondary,
    textAlign: "center",
    lineHeight: 20,
  },
  button: {
    marginTop: spacing.lg,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.sm + 2,
    borderRadius: radius.pill,
    backgroundColor: colors.brand,
  },
  buttonPressed: { backgroundColor: colors.brandPressed },
  buttonLabel: { color: colors.textInverse, fontSize: fontSize.body, fontWeight: "600" },
});
