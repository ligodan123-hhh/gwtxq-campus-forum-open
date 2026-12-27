import { AppIcon } from "@/components/AppIcon";
import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";

import { resolveMediaUrl } from "@/lib/media";
import { contentKindLabel, useContentKindTone } from "@/theme/accent";
import { accents, elevation, fontSize, lineHeight, radius, spacing, type Accent } from "@/theme/tokens";
import { useColors, type Palette } from "@/theme/ThemeContext";

/**
 * Icon name contract across the app. Names are the historical Ionicons-style
 * kebab strings (see AppIcon.tsx); they are translated to lucide components at
 * render time so the app and web share one visual icon set.
 */
export type IconName = string;

export { MediaCard } from "./media-card";

/**
 * Shared UI kit. Every colour resolves from the active theme via `useThemeStyles()`
 * so the whole kit flips together in dark mode; structural tokens (radius,
 * spacing, type scale) stay constant.
 */
function useThemeStyles(): { colors: Palette; styles: ReturnType<typeof buildStyles> } {
  const colors = useColors();
  return { colors, styles: buildStyles(colors) };
}

/* ------------------------------------------------------------------ Avatar */

/** Named avatar sizes (2.0). A raw number still works for legacy call sites. */
export const AVATAR_SIZES = { xs: 20, sm: 28, md: 36, lg: 44, xl: 64, xxl: 88 } as const;

export function Avatar({
  uri,
  initials,
  size = 40,
  accentColor,
  ring,
  variant = "soft",
  online,
  showOnline,
}: {
  uri?: string | null;
  initials: string;
  size?: number | keyof typeof AVATAR_SIZES;
  accentColor?: string;
  ring?: boolean;
  /** "soft" is a tinted tile with a coloured initial; "solid" fills brand. */
  variant?: "soft" | "solid";
  /** Green presence dot (optional). */
  online?: boolean;
  /** @deprecated use `online`. */
  showOnline?: boolean;
}) {
  const { colors, styles } = useThemeStyles();
  const resolved = uri ? resolveMediaUrl(uri) : null;
  const px = typeof size === "number" ? size : AVATAR_SIZES[size];
  const dimension = { width: px, height: px, borderRadius: px / 2 };
  const tint = accentColor ?? accents.teal.base;
  const dotSize = Math.max(8, Math.round(px * 0.28));
  const showDot = online ?? showOnline ?? false;

  // W12.2: a failed avatar network image falls back to the initial tile instead
  // of rendering a broken/empty circle.
  const [imgFailed, setImgFailed] = useState(false);
  useEffect(() => {
    setImgFailed(false);
  }, [resolved]);
  const showImg = Boolean(resolved) && !imgFailed;

  const inner = showImg ? (
    <Image
      source={{ uri: resolved as string }}
      style={[StyleSheet.absoluteFill, { borderRadius: dimension.width / 2 }, ring && styles.avatarRing]}
      contentFit="cover"
      transition={150}
      cachePolicy="memory-disk"
      onError={() => setImgFailed(true)}
    />
  ) : (
    <View
      style={[
        dimension,
        StyleSheet.absoluteFill,
        variant === "solid" ? styles.avatarSolid : styles.avatarFallback,
        variant === "solid" && { backgroundColor: tint },
        variant === "soft" && { backgroundColor: colors.brandSoft },
        ring && styles.avatarRing,
      ]}
    >
      <Text
        style={[
          styles.avatarInitials,
          { fontSize: dimension.width * 0.36, color: variant === "solid" ? "#FFFFFF" : tint },
        ]}
      >
        {initials.slice(0, 2)}
      </Text>
    </View>
  );

  return (
    <View style={{ width: dimension.width, height: dimension.height }}>
      {inner}
      {showDot ? (
        <View
          style={[
            styles.onlineDot,
            { width: dotSize, height: dotSize, borderRadius: dotSize / 2, right: 0, bottom: 0 },
          ]}
        />
      ) : null}
    </View>
  );
}

/* ----------------------------------------------------------- Hero Band */

export function HeroBand({
  height = 156,
  children,
  style,
}: {
  height?: number;
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { styles } = useThemeStyles();
  return (
    <View style={[styles.hero, { height }, style]}>
      <View style={[styles.heroTint, styles.heroMint]} pointerEvents="none" />
      <View style={[styles.heroTint, styles.heroCream]} pointerEvents="none" />
      <View style={[styles.heroTint, styles.heroBlue]} pointerEvents="none" />
      <View style={styles.heroContent}>{children}</View>
    </View>
  );
}

/* -------------------------------------------------------------- Tag / Chip */

export function Tag({
  label,
  accent,
  emphasised = false,
  style,
}: {
  label: string;
  accent?: Accent;
  emphasised?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors, styles } = useThemeStyles();
  const tone = accent ?? accents.ink;
  return (
    <View
      style={[
        styles.tag,
        emphasised ? { backgroundColor: tone.soft } : { backgroundColor: colors.surfaceMuted },
        style,
      ]}
    >
      <Text
        style={[styles.tagText, { color: emphasised ? tone.ink : colors.textSecondary }]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </View>
  );
}

/** Small pill used for roles and identity marks next to an author name. */
export function Badge({
  label,
  accent = accents.teal,
  style,
}: {
  label: string;
  accent?: Accent;
  style?: StyleProp<ViewStyle>;
}) {
  const { styles } = useThemeStyles();
  return (
    <View style={[styles.badge, { backgroundColor: accent.soft }, style]}>
      <Text style={[styles.badgeText, { color: accent.ink }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/** Unread / numeric counter badge (red dot style). */
export function CounterBadge({
  count,
  style,
}: {
  count: number;
  style?: StyleProp<ViewStyle>;
}) {
  const { styles } = useThemeStyles();
  if (count <= 0) return null;
  return (
    <View style={[styles.counter, style]}>
      <Text style={styles.counterText} numberOfLines={1}>
        {count > 99 ? "99+" : String(count)}
      </Text>
    </View>
  );
}

/* -------------------------------------------------- Content kind badge */

/**
 * Content-kind emotion badge (2.0).
 *
 * Resolves a server `kind` to its own colour trio (see `contentKinds`) and renders
 * either a filled pill (default) or a compact dot + text. Unknown kinds fall
 * back to brand teal.
 */
export function ContentKindBadge({
  kind,
  variant = "pill",
  label,
  style,
}: {
  kind?: string | null;
  variant?: "pill" | "dot";
  label?: string | null;
  style?: StyleProp<ViewStyle>;
}) {
  const { styles } = useThemeStyles();
  const tone = useContentKindTone(kind);
  const text = label ?? contentKindLabel(kind);
  if (variant === "dot") {
    return (
      <View style={[styles.kindDotRow, style]}>
        <View style={[styles.kindDot, { backgroundColor: tone.base }]} />
        <Text style={[styles.kindDotText, { color: tone.ink }]} numberOfLines={1}>
          {text}
        </Text>
      </View>
    );
  }
  return (
    <View style={[styles.kindPill, { backgroundColor: tone.soft }, style]}>
      <View style={[styles.kindDot, { backgroundColor: tone.base }]} />
      <Text style={[styles.kindPillText, { color: tone.ink }]} numberOfLines={1}>
        {text}
      </Text>
    </View>
  );
}

/* ------------------------------------------------------------------ Toast */

/**
 * Lightweight global toast (2.0). Rendered from a Modal so it floats above every
 * screen; call sites control `visible` and `onDismiss` (it auto-dismisses after
 * ~2.2s). Three tones: success / error / info.
 */
export function Toast({
  visible,
  tone = "info",
  message,
  onDismiss,
}: {
  visible: boolean;
  tone?: "success" | "error" | "info";
  message: string;
  onDismiss?: () => void;
}) {
  const { colors, styles } = useThemeStyles();
  useEffect(() => {
    if (!visible || !onDismiss) return;
    const timer = setTimeout(onDismiss, 2200);
    return () => clearTimeout(timer);
  }, [visible, onDismiss]);

  if (!visible) return null;

  const accentColor = tone === "success" ? colors.success : tone === "error" ? colors.danger : colors.brand;
  const icon: IconName = tone === "success" ? "checkmark-circle" : tone === "error" ? "close-circle" : "information-circle";

  return (
    <Modal transparent visible={visible} animationType="fade" statusBarTranslucent onRequestClose={onDismiss}>
      <View style={styles.toastRoot} pointerEvents="box-none">
        <View style={styles.toastCard}>
          <AppIcon name={icon} size={18} color={accentColor} />
          <Text style={styles.toastText} numberOfLines={2}>
            {message}
          </Text>
        </View>
      </View>
    </Modal>
  );
}

/* ------------------------------------------------------------------ Button */

export function Button({
  label,
  onPress,
  variant = "primary",
  size = "md",
  disabled = false,
  loading = false,
  icon,
  style,
  fullWidth = false,
}: {
  label: string;
  onPress?: () => void;
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md";
  disabled?: boolean;
  loading?: boolean;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
  fullWidth?: boolean;
}) {
  const { colors, styles } = useThemeStyles();
  const inactive = disabled || loading;
  const foreground = inactive
    ? colors.text
    : variant === "primary"
      ? colors.brandForeground
      : variant === "danger"
        ? colors.dangerForeground
        : variant === "ghost"
          ? colors.brand
          : colors.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: loading }}
      style={({ pressed }) => [
        styles.button,
        size === "sm" && styles.buttonSm,
        fullWidth && styles.buttonFull,
        variant === "primary" && styles.buttonPrimary,
        variant === "secondary" && styles.buttonSecondary,
        variant === "ghost" && styles.buttonGhost,
        variant === "danger" && styles.buttonDanger,
        inactive && styles.buttonDisabled,
        pressed && !inactive && variant === "primary" && styles.buttonPrimaryPressed,
        pressed && !inactive && variant === "danger" && styles.buttonDangerPressed,
        pressed && !inactive && variant !== "primary" && variant !== "danger" && styles.buttonPressedSoft,
        style,
      ]}
    >
      {loading ? (
        <View style={styles.buttonSpinner}>
          <AppIcon name="refresh" size={16} color={foreground} />
        </View>
      ) : (
        <>
          {icon ? (
            <AppIcon
              name={icon}
              size={16}
              color={foreground}
            />
          ) : null}
          <Text
            style={[
              styles.buttonLabel,
              size === "sm" && styles.buttonLabelSm,
              { color: foreground },
            ]}
          >
            {label}
          </Text>
        </>
      )}
    </Pressable>
  );
}

/* -------------------------------------------------------------- IconButton */

export function IconButton({
  icon,
  onPress,
  size = 20,
  color,
  accessibilityLabel,
  disabled,
  style,
}: {
  icon: IconName;
  onPress?: () => void;
  size?: number;
  color?: string;
  accessibilityLabel?: string;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors, styles } = useThemeStyles();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [
        styles.iconButton,
        pressed && styles.iconButtonPressed,
        disabled && { opacity: 0.4 },
        style,
      ]}
    >
      <AppIcon name={icon} size={size} color={color ?? colors.text} />
    </Pressable>
  );
}

/* ------------------------------------------------------------------- Card */

export function Card({
  children,
  style,
  padded = false,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  padded?: boolean;
}) {
  const { styles } = useThemeStyles();
  return <View style={[styles.card, padded && styles.cardPadded, style]}>{children}</View>;
}

export function Divider({ style }: { style?: StyleProp<ViewStyle> }) {
  const { styles } = useThemeStyles();
  return <View style={[styles.divider, style]} />;
}

export function SectionLabel({
  children,
  action,
  onAction,
}: {
  children: string;
  action?: string;
  onAction?: () => void;
}) {
  const { styles } = useThemeStyles();
  return (
    <View style={styles.sectionLabelRow}>
      <Text style={styles.sectionLabel}>{children}</Text>
      {action && onAction ? (
        <Pressable onPress={onAction} hitSlop={6}>
          <Text style={styles.sectionAction}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/* --------------------------------------------------------- Press feedback */

export function pressOpacity(pressed: boolean, disabled?: boolean) {
  if (disabled) return 1;
  return pressed ? 0.92 : 1;
}

/* --------------------------------------------------------------- Meta text */

export function MetaLine({ parts }: { parts: Array<string | undefined | null> }) {
  const { styles } = useThemeStyles();
  const filled = parts.filter((part): part is string => Boolean(part && part.trim()));
  if (filled.length === 0) return null;
  return (
    <Text style={styles.metaLine} numberOfLines={1}>
      {filled.join(" · ")}
    </Text>
  );
}

/* ----------------------------------------------------------- Stat Pill */

export function Stat({
  value,
  label,
  onPress,
}: {
  value: number | string;
  label: string;
  onPress?: () => void;
}) {
  const { styles } = useThemeStyles();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.stat, pressed && onPress && styles.statPressed]}
      accessibilityRole={onPress ? "button" : "text"}
    >
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </Pressable>
  );
}

function buildStyles(colors: Palette) {
  return StyleSheet.create({
    avatarFallback: {
      alignItems: "center",
      justifyContent: "center",
    },
    avatarSolid: {
      alignItems: "center",
      justifyContent: "center",
    },
    avatarInitials: { fontWeight: "600" },
    avatarRing: {
      borderWidth: 2,
      borderColor: colors.surface,
    },
    onlineDot: {
      position: "absolute",
      backgroundColor: colors.success,
      borderWidth: 2,
      borderColor: colors.surface,
    },
    kindDotRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
    },
    kindDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
    },
    kindDotText: {
      fontSize: fontSize.caption,
      lineHeight: lineHeight.caption,
      fontWeight: "600",
    },
    kindPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: spacing.sm,
      paddingVertical: 3,
      borderRadius: radius.pill,
    },
    kindPillText: {
      fontSize: fontSize.caption,
      lineHeight: lineHeight.caption,
      fontWeight: "700",
    },
    toastRoot: {
      flex: 1,
      alignItems: "center",
      paddingTop: 64,
    },
    toastCard: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.sm,
      maxWidth: "82%",
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
      borderRadius: radius.lg,
      backgroundColor: colors.surfaceElevated,
      ...elevation.lg,
    },
    toastText: {
      flexShrink: 1,
      fontSize: fontSize.footnote,
      lineHeight: lineHeight.footnote,
      fontWeight: "600",
      color: colors.text,
    },
    hero: {
      position: "relative",
      backgroundColor: colors.surface,
      overflow: "hidden",
      borderTopLeftRadius: radius.xxl,
      borderTopRightRadius: radius.xxl,
    },
    heroTint: { position: "absolute" },
    heroMint: {
      top: 0,
      right: -20,
      width: 240,
      height: 240,
      borderRadius: 999,
      backgroundColor: "rgba(153, 246, 228, 0.62)",
      opacity: 0.7,
    },
    heroCream: {
      top: 36,
      left: -20,
      width: 220,
      height: 220,
      borderRadius: 999,
      backgroundColor: "rgba(254, 243, 199, 0.5)",
      opacity: 0.6,
    },
    heroBlue: {
      bottom: -40,
      right: 60,
      width: 200,
      height: 200,
      borderRadius: 999,
      backgroundColor: "rgba(186, 232, 255, 0.55)",
      opacity: 0.55,
    },
    heroContent: { flex: 1 },
    tag: {
      paddingHorizontal: spacing.sm,
      paddingVertical: 3,
      borderRadius: radius.sm,
    },
    tagText: {
      fontSize: fontSize.caption,
      lineHeight: lineHeight.caption,
      fontWeight: "500",
    },
    badge: {
      paddingHorizontal: 6,
      paddingVertical: 1,
      borderRadius: radius.sm,
    },
    badgeText: {
      fontSize: fontSize.badge,
      fontWeight: "600",
    },
    counter: {
      minWidth: 18,
      height: 18,
      paddingHorizontal: 5,
      borderRadius: 9,
      backgroundColor: colors.danger,
      alignItems: "center",
      justifyContent: "center",
    },
    counterText: {
      color: colors.textInverse,
      fontSize: fontSize.badge,
      lineHeight: lineHeight.badge,
      fontWeight: "700",
    },
    button: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: spacing.xs + 2,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.sm + 2,
      borderRadius: radius.pill,
      minHeight: 38,
    },
    buttonSm: {
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs + 2,
      minHeight: 30,
    },
    buttonFull: { alignSelf: "stretch" },
    buttonPrimary: { backgroundColor: colors.brand },
    buttonPrimaryPressed: { backgroundColor: colors.brandPressed },
    buttonSecondary: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    buttonGhost: { backgroundColor: "transparent" },
    buttonDanger: { backgroundColor: colors.danger },
    buttonDangerPressed: { backgroundColor: colors.dangerPressed },
    buttonDisabled: { backgroundColor: colors.borderStrong },
    buttonPressedSoft: { backgroundColor: colors.surfaceMuted },
    buttonLabel: {
      fontSize: fontSize.body,
      lineHeight: lineHeight.body,
      fontWeight: "600",
      color: colors.text,
    },
    buttonLabelSm: { fontSize: fontSize.footnote, lineHeight: lineHeight.footnote },
    buttonSpinner: { width: 16, height: 16, alignItems: "center", justifyContent: "center" },
    iconButton: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: "center",
      justifyContent: "center",
    },
    iconButtonPressed: { backgroundColor: colors.surfaceMuted },
    card: {
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
    },
    cardPadded: { padding: spacing.lg },
    divider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.border,
    },
    sectionLabelRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: spacing.sm,
    },
    sectionLabel: {
      fontSize: fontSize.footnote,
      lineHeight: lineHeight.footnote,
      fontWeight: "600",
      color: colors.textSecondary,
    },
    sectionAction: {
      fontSize: fontSize.caption,
      lineHeight: lineHeight.caption,
      fontWeight: "600",
      color: colors.brand,
    },
    metaLine: {
      fontSize: fontSize.caption,
      lineHeight: lineHeight.caption,
      color: colors.textTertiary,
    },
    stat: {
      flex: 1,
      alignItems: "center",
      paddingVertical: spacing.sm,
    },
    statPressed: { opacity: 0.6 },
    statValue: {
      fontSize: fontSize.titleLg,
      lineHeight: lineHeight.titleLg,
      fontWeight: "800",
      color: colors.text,
    },
    statLabel: {
      marginTop: 2,
      fontSize: fontSize.caption,
      color: colors.textTertiary,
    },
  });
}
