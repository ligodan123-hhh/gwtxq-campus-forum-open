import { AppIcon } from "@/components/AppIcon";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { ReactNode } from "react";

import { fontSize, lineHeight, radius, spacing } from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";

/**
 * Reusable native bottom filter sheet.
 *
 * Replaces the always-on horizontal chip rail on Home: the web mobile product
 * keeps content-type filters behind a funnel button that opens a bottom sheet
 * with large, three-column chips. Moving the chips here removes the cramped,
 * clipped rail while preserving every filter, and gives each option a
 * comfortable touch target.
 */
export function ContentFilterSheet<T extends string>({
  visible,
  title,
  subtitle,
  value,
  options,
  onChange,
  onClose,
  footer,
}: {
  visible: boolean;
  title: string;
  subtitle?: string;
  value: T;
  options: Array<{ key: T; label: string }>;
  onChange: (next: T) => void;
  onClose: () => void;
  footer?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const styles = useStyles();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.root}>
        <Pressable accessibilityRole="button" accessibilityLabel="关闭筛选" style={styles.backdrop} onPress={onClose} />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.lg }]}>
          <View style={styles.grab} />
          <View style={styles.headerRow}>
            <View style={styles.headerText}>
              <Text style={styles.title}>{title}</Text>
              {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
            </View>
            <Pressable
              onPress={onClose}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="关闭"
              style={({ pressed }) => [styles.close, pressed && styles.closePressed]}
            >
              <AppIcon name="close" size={20} color={colors.textSecondary} />
            </Pressable>
          </View>
          <View style={styles.grid}>
            {options.map((option) => {
              const active = option.key === value;
              return (
                <Pressable
                  key={option.key}
                  onPress={() => {
                    onChange(option.key);
                    onClose();
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={({ pressed }) => [
                    styles.chip,
                    active && styles.chipActive,
                    pressed && !active && styles.chipPressed,
                  ]}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]} numberOfLines={1}>
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {footer}
        </View>
      </View>
    </Modal>
  );
}

function useStyles() {
const colors = useColors();
return StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end", backgroundColor: colors.overlay },
  backdrop: { ...StyleSheet.absoluteFillObject },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xxl + 4,
    borderTopRightRadius: radius.xxl + 4,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm + 2,
  },
  grab: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.surfaceSunken,
    marginBottom: spacing.md + 2,
  },
  headerRow: { flexDirection: "row", alignItems: "flex-start", marginBottom: spacing.lg },
  headerText: { flex: 1, paddingRight: spacing.md },
  title: {
    fontSize: fontSize.h2,
    lineHeight: lineHeight.h2,
    fontWeight: "900",
    color: colors.text,
    letterSpacing: -0.3,
  },
  subtitle: {
    marginTop: 6,
    fontSize: fontSize.body,
    lineHeight: lineHeight.body + 2,
    color: colors.textSecondary,
  },
  close: {
    width: 44,
    height: 44,
    borderRadius: 20,
    backgroundColor: colors.surfaceMuted,
    alignItems: "center",
    justifyContent: "center",
  },
  closePressed: { backgroundColor: colors.surfaceSunken },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm + 2 },
  chip: {
    width: "30%",
    flexGrow: 1,
    height: 56,
    borderRadius: radius.lg + 2,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.sm,
  },
  chipActive: { backgroundColor: colors.brand, borderColor: colors.brand },
  chipPressed: { backgroundColor: colors.surfaceMuted },
  chipText: {
    fontSize: fontSize.bodyLarge,
    lineHeight: lineHeight.bodyLarge,
    fontWeight: "800",
    color: colors.text,
  },
  chipTextActive: { color: colors.textInverse },
});
}
