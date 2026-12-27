import { AppIcon } from "@/components/AppIcon";
import type { ReactNode } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { fontSize, radius, spacing } from "@/theme/tokens";
import { useTheme, type Palette } from "@/theme/ThemeContext";
import type { IconName } from "@/components/ui";

export type ActionSheetItem = {
  key: string;
  label: string;
  description?: string;
  icon: IconName;
  danger?: boolean;
  onSelect: () => void;
};

/**
 * Lightweight bottom action sheet (no native dependency). The canonical
 * "more" surface for cards, detail screens, comments and messages.
 */
export function ActionSheet({
  visible,
  onClose,
  title,
  description,
  items,
  headerSlot,
  cancelLabel = "取消",
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  items: ActionSheetItem[];
  /** Optional content rendered above the item group (e.g. an emoji reaction bar). */
  headerSlot?: ReactNode;
  cancelLabel?: string;
}) {
  const insets = useSafeAreaInsets();
  const { colors, styles } = useStyles();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="关闭操作菜单" />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.sm }]}>
          <View style={styles.grabber} />
          {title ? (
            <View style={styles.header}>
              <Text style={styles.title} numberOfLines={1}>
                {title}
              </Text>
              {description ? (
                <Text style={styles.description} numberOfLines={2}>
                  {description}
                </Text>
              ) : null}
            </View>
          ) : null}

          {headerSlot ? <View>{headerSlot}</View> : null}

          <View style={styles.group}>
            {items.map((item, index) => (
              <Pressable
                key={item.key}
                onPress={() => {
                  onClose();
                  // Defer until after the modal dismiss so nested dialogs/navigation
                  // animate from a clean state.
                  requestAnimationFrame(() => item.onSelect());
                }}
                style={({ pressed }) => [
                  styles.item,
                  index > 0 && styles.itemBorder,
                  pressed && styles.itemPressed,
                ]}
                accessibilityRole="button"
              >
                <View style={[styles.iconWrap, item.danger && styles.iconWrapDanger]}>
                  <AppIcon
                    name={item.icon}
                    size={19}
                    color={item.danger ? colors.danger : colors.brand}
                  />
                </View>
                <View style={styles.itemText}>
                  <Text style={[styles.itemLabel, item.danger && styles.itemLabelDanger]}>
                    {item.label}
                  </Text>
                  {item.description ? (
                    <Text style={styles.itemDescription} numberOfLines={2}>
                      {item.description}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            ))}
          </View>

          <Pressable
            onPress={onClose}
            style={({ pressed }) => [styles.cancel, pressed && styles.itemPressed]}
            accessibilityRole="button"
          >
            <Text style={styles.cancelLabel}>{cancelLabel}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function useStyles(): { colors: Palette; styles: ReturnType<typeof buildStyles> } {
  const { colors, isDark } = useTheme();
  return { colors, styles: buildStyles(colors, isDark) };
}

function buildStyles(colors: Palette, isDark: boolean) {
  return StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(15,23,42,0.42)" },
  backdrop: { ...StyleSheet.absoluteFillObject },
  sheet: {
    backgroundColor: isDark ? colors.surfaceElevated : colors.background,
    borderTopLeftRadius: radius.xxl,
    borderTopRightRadius: radius.xxl,
    paddingTop: spacing.xs,
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
  },
  grabber: {
    alignSelf: "center",
    width: 44,
    height: 5,
    borderRadius: radius.full,
    backgroundColor: colors.borderStrong,
    marginBottom: spacing.xxs,
  },
  header: { paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: spacing.xs },
  title: { fontSize: fontSize.body, fontWeight: "700", color: colors.text, textAlign: "center" },
  description: {
    marginTop: 2,
    fontSize: fontSize.caption,
    color: colors.textTertiary,
    textAlign: "center",
  },
  group: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    overflow: "hidden",
  },
  item: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    minHeight: 58,
  },
  itemBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  itemPressed: { backgroundColor: colors.surfaceMuted },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.brandSoft,
  },
  iconWrapDanger: { backgroundColor: colors.dangerSoft },
  itemText: { flex: 1 },
  itemLabel: { fontSize: fontSize.body, color: colors.text, fontWeight: "600" },
  itemLabelDanger: { color: colors.danger },
  itemDescription: { marginTop: 2, fontSize: fontSize.caption, color: colors.textTertiary },
  cancel: {
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    paddingVertical: spacing.md + 1,
    alignItems: "center",
  },
  cancelLabel: { fontSize: fontSize.body, fontWeight: "700", color: colors.textSecondary },
  });
}
