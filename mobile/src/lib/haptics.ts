import { Platform, Vibration } from "react-native";

/**
 * Lightweight haptics wrapper (W7).
 *
 * expo-haptics is bundled in the W1 dev build; if an older build predates it we
 * fall back to the core Vibration API so the feed can never crash on a missing
 * native module. Selection ticks on mode switches / long-press menus; light
 * impact powers the primary like/save taps.
 *
 * All call sites MUST go through these helpers (never call `Vibration`
 * directly) so the fallback behaviour stays in one place.
 */
import * as Haptics from "expo-haptics";

const enabled = typeof Haptics?.selectionAsync === "function";

function fallback(ms = 10) {
  try {
    Vibration.vibrate(ms);
  } catch {
    /* never let haptics crash a tap */
  }
}

/** Subtle tick for a selection (long-press menu open, mode/segment switch). */
export function hapticSelection() {
  try {
    if (enabled) {
      void Haptics.selectionAsync();
      return;
    }
  } catch {
    /* ignore */
  }
  fallback(8);
}

/** Light impact for the primary like / save tap. */
export function hapticLight() {
  try {
    if (enabled) {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      return;
    }
  } catch {
    /* ignore */
  }
  fallback(10);
}

/** Medium impact — primary CTAs (发布 / 我想要 / 一键加入 / 我来帮 / 预约 / 认领) and card long-press. */
export function hapticMedium() {
  try {
    if (enabled) {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      return;
    }
  } catch {
    /* ignore */
  }
  fallback(15);
}

/** Heavy impact — destructive confirmations. */
export function hapticHeavy() {
  try {
    if (enabled) {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      return;
    }
  } catch {
    /* ignore */
  }
  fallback(25);
}

/** Generic impact by level ("light" | "medium" | "heavy"). */
export function hapticImpact(level: "light" | "medium" | "heavy" = "medium") {
  if (level === "heavy") return hapticHeavy();
  if (level === "light") return hapticLight();
  return hapticMedium();
}

/** Notification feedback (success / warning / error). */
export function hapticNotification(type: "success" | "warning" | "error" = "success") {
  try {
    if (enabled) {
      const style =
        type === "success"
          ? Haptics.NotificationFeedbackType.Success
          : type === "warning"
            ? Haptics.NotificationFeedbackType.Warning
            : Haptics.NotificationFeedbackType.Error;
      void Haptics.notificationAsync(style);
      return;
    }
  } catch {
    /* ignore */
  }
  fallback(type === "error" ? 30 : 15);
}

/**
 * Themed keyboard appearance for inputs. In dark mode the native text cursor /
 * caret and the iOS text selection bar follow this; Android uses the cursor
 * colour we set explicitly on each TextInput.
 */
export function keyboardAppearance(isDark: boolean): "light" | "dark" {
  return isDark ? "dark" : "light";
}

export const HapticPlatform = Platform;
