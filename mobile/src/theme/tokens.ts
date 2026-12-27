/**
 * Design tokens for the native app.
 *
 * Base semantic colours map to the current Web v2 sunrise/night variables in
 * app/globals.css. Cross-platform tests pin their meaning and foreground
 * contrast; native spacing, line heights and touch interactions stay native.
 */

import { Platform } from "react-native";

export const colors = {
  // Web v2 paper, card, popover and muted surfaces.
  background: "#F4F5F0",
  surface: "#FFFFFF",
  surfaceElevated: "#FFFFFF",
  surfaceMuted: "#EDF0EB",
  surfaceSunken: "#EAECEA",

  border: "#DCE0D7",
  borderStrong: "#D3D9D6",
  /** Web uses borders with implicit alpha (border-border/45, /55, /70). */
  borderSoft: "rgba(24, 33, 30, 0.08)",

  // Web foreground and muted-foreground. Smaller captions retain contrast.
  text: "#18211E",
  textSecondary: "#66706C",
  textTertiary: "#66706C",
  textInverse: "#FFFFFF",

  // Web v2 --letter / --letter-foreground, with the muted text wash used on letters.
  letter: "#1D2230",
  letterForeground: "#E4E9F1",
  letterMuted: "rgba(228, 233, 241, 0.72)",

  // Web --primary HSL(169 78% 27%) and its semantic foreground.
  brand: "#0F7B67",
  brandForeground: "#FFFFFF",
  brandPressed: "#0C6454",
  brandSoft: "rgba(15, 122, 102, 0.08)",
  brandInk: "#0C5E4F",

  danger: "#D43D25",
  dangerForeground: "#FFFFFF",
  dangerPressed: "#BF3722",
  dangerSoft: "#FDECEC",
  dangerInk: "#C4333A",
  success: "#2E9E6B",
  successSoft: "#E9F6EF",
  warning: "#E08B1F",
  warningSoft: "#FDF3E4",

  /** Web status tints used for notification and badge surfaces. */
  accentBlueBg: "#EAF2FB",
  accentBlueFg: "#1F63AD",
  accentAmberBg: "#FDF3E4",
  accentAmberFg: "#B8861F",
  accentRoseBg: "#FDEEEB",
  accentRoseFg: "#C75847",

  /** Chinese market convention: gains are red, losses are green. */
  up: "#E5484D",
  down: "#2E9E6B",

  skeleton: "#E8ECEA",
  overlay: "rgba(0,0,0,0.45)",
} as const;

/**
 * Web v2 night surfaces and readable foreground pairs. ThemeContext selects
 * this palette without changing the saved light/dark/system preference.
 */
export const colorsDark = {
  background: "#121615",
  surface: "#1A1F1E",
  surfaceElevated: "#1A1F1E",
  surfaceMuted: "#232A28",
  surfaceSunken: "#0E1012",

  border: "#2A3230",
  borderStrong: "#464D54",
  /** Light-on-dark hairline wash. */
  borderSoft: "rgba(255, 255, 255, 0.08)",

  text: "#E8EDEB",
  textSecondary: "#8F9995",
  textTertiary: "#8F9995",
  /** In dark surfaces the "inverse" foreground is the dark base itself. */
  textInverse: "#121416",

  letter: "#171B26",
  letterForeground: "#E4E9F1",
  letterMuted: "rgba(228, 233, 241, 0.72)",

  /** Lifted teal for contrast on dark; soft becomes an alpha wash. */
  brand: "#3CC3A6",
  brandForeground: "#0B1E19",
  brandPressed: "#35AC92",
  brandSoft: "rgba(60, 194, 166, 0.12)",
  brandInk: "#6FD8C1",

  danger: "#DF5D49",
  dangerForeground: "#0B1E19",
  dangerPressed: "#E26C5A",
  dangerSoft: "rgba(229, 72, 77, 0.16)",
  dangerInk: "#FF9AA0",
  success: "#34C98E",
  successSoft: "rgba(46, 158, 107, 0.18)",
  successInk: "#7FE6B8",
  warning: "#F0A94A",
  warningSoft: "rgba(224, 139, 31, 0.18)",
  warningInk: "#FCD28A",

  accentBlueBg: "rgba(59, 130, 246, 0.16)",
  accentBlueFg: "#7FB0FF",
  accentAmberBg: "rgba(232, 145, 58, 0.16)",
  accentAmberFg: "#F2C078",
  accentRoseBg: "rgba(229, 88, 95, 0.16)",
  accentRoseFg: "#F59AA0",

  up: "#F26D72",
  down: "#34C98E",

  skeleton: "#22262A",
  overlay: "rgba(0, 0, 0, 0.6)",
} as const;

/**
 * Hero gradient stops used on the "我的" page band.
 *
 * The Web hero is a `radial-gradient(circle_at_84%_6%, rgba(153,246,228,.62), transparent 34%)
 * radial-gradient(circle_at_10%_45%, rgba(254,243,199,.5), transparent 36%),
 * radial-gradient(circle_at_64%_92%, rgba(186,232,255,.55), transparent 38%),
 * #ffffff`. Two overlapping radials approximate this on RN using
 * `expo-linear-gradient` (see `HeroBand`).
 */
export const hero = {
  mintTopRight: "rgba(153, 246, 228, 0.62)",
  creamCenter: "rgba(254, 243, 199, 0.5)",
  blueBottomLeft: "rgba(186, 232, 255, 0.55)",
  base: "#FFFFFF",
} as const;

/**
 * Accent families.
 *
 * The web tints circles and content kinds with five accent colours. Each
 * family carries the base colour plus a background tint and a readable ink
 * variant, so a tag never has to invent its own contrast.
 */
export const accents = {
  teal: { base: colors.brand, soft: colors.brandSoft, ink: colors.brandInk },
  blue: { base: "#2D7DD2", soft: "#EAF2FB", ink: "#1F63AD" },
  gold: { base: "#F2B84B", soft: "#FDF6E7", ink: "#B8861F" },
  coral: { base: "#EF7B68", soft: "#FDEEEB", ink: "#C75847" },
  mint: { base: "#5ED2B3", soft: "#E8F8F3", ink: "#2E8F75" },
  ink: { base: "#263238", soft: "#EFF2F3", ink: "#3F5158" },
} as const;

/**
 * Content-kind emotion colours (2.0).
 *
 * Six community content types each get a base / soft-tint / readable-ink trio.
 * These live alongside `accents` (which stays the legacy circle/accent source)
 * so neither existing call site breaks. Map a server `kind` to these with
 * `contentKindTone()` in `theme/accent.ts`; the badge/pill UI reads this object.
 */
export const contentKinds = {
  /** 闲置二手 · amber. */
  market: { base: "#E8913A", soft: "#FBEEDD", ink: "#9A5A14" },
  /** 校园互助 · rose. */
  errand: { base: "#E5585F", soft: "#FBE7E8", ink: "#A8333B" },
  /** 同校技能 · blue. */
  skills: { base: "#3B82F6", soft: "#E5EEFD", ink: "#1D4ED8" },
  /** 寻找搭子 · cyan. */
  buddy: { base: "#14B8A6", soft: "#DDF3F0", ink: "#0F766E" },
  /** 失物招领 · green. */
  lost: { base: "#22C55E", soft: "#E2F7E9", ink: "#147A3A" },
  /** 树洞吐槽 · indigo. */
  treehole: { base: "#6366F1", soft: "#E8E8FD", ink: "#4338CA" },
} as const;

/** Dark-theme soft backgrounds for the content kinds (alpha washes). */
export const contentKindsDark = {
  market: { base: "#E8913A", soft: "rgba(232, 145, 58, 0.16)", ink: "#F2C078" },
  errand: { base: "#E5585F", soft: "rgba(229, 88, 95, 0.16)", ink: "#F59AA0" },
  skills: { base: "#3B82F6", soft: "rgba(59, 130, 246, 0.16)", ink: "#7FB0FF" },
  buddy: { base: "#14B8A6", soft: "rgba(20, 184, 166, 0.16)", ink: "#5FE0CF" },
  lost: { base: "#22C55E", soft: "rgba(34, 197, 94, 0.16)", ink: "#86EFAC" },
  treehole: { base: "#6366F1", soft: "rgba(99, 102, 241, 0.16)", ink: "#A5B4FC" },
} as const;

export type ContentKindToneName = keyof typeof contentKinds;
export type ContentKindTone = (typeof contentKinds)[ContentKindToneName];

export type AccentName = keyof typeof accents;
export type Accent = (typeof accents)[AccentName];

export const spacing = {
  none: 0,
  /** 2px hairline gap (icon↔label, divider breathing room). */
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  /** 48px large section block rhythm. */
  xxxl: 48,
} as const;

/**
 * Web --radius is 0.75rem (12px); the larger web radii (16/20/24) are carried
 * over as lg/xl/xxl so cards and sheets feel like the same product.
 */
export const radius = {
  sm: 6,
  md: 10,
  lg: 14,
  xl: 20,
  xxl: 24,
  /** Web chip-bar outer container. */
  chipBarOuter: 22,
  /** Web chip-bar active segment. */
  chipBarInner: 16,
  pill: 999,
  /** Fully round (circular) corners. */
  full: 999,
} as const;

/**
 * Typography hierarchy mirrors the web product (see docs/APP_PRODUCT_CONTRACT.md).
 */
export const fontSize = {
  caption: 12,
  footnote: 13,
  body: 15,
  /** Emphasised body copy (same size, semibold weight — set at the call site). */
  bodyStrong: 15,
  bodyLarge: 16,
  title: 17,
  /** Page-level H1 (e.g. "我的" page). Web uses 26 px. */
  h1: 26,
  /** Section H2 (e.g. "我创建的", "校园即时"). Web uses 22 px. */
  h2: 22,
  /** Big card title. Web uses 19 px. */
  titleLg: 19,
  /** Tab label. Web uses 11–12 px. */
  tab: 11,
  /** Badge / count. Web uses 10 px. */
  badge: 10,
  // Legacy aliases kept so older screens keep compiling while being reworked.
  /** @deprecated prefer titleLg. */
  headline: 19,
  /** @deprecated prefer h1. */
  large: 26,
  /** @deprecated prefer h1 (display was too large for mobile). */
  display: 26,
} as const;

/**
 * Absolute line heights.
 *
 * React Native needs concrete numbers; these pair with `fontSize` so a body
 * style is written once instead of hand-tuning 22 vs 23 at every call site.
 */
export const lineHeight = {
  caption: 16,
  footnote: 18,
  body: 22,
  bodyStrong: 22,
  bodyLarge: 25,
  title: 25,
  h1: 32,
  h2: 28,
  titleLg: 26,
  tab: 14,
  badge: 13,
  // Legacy aliases kept so older screens keep compiling while being reworked.
  /** @deprecated prefer titleLg (was 28 → 26 to match headings). */
  headline: 26,
  /** @deprecated prefer h1 (was 32 → 32). */
  large: 32,
  /** @deprecated prefer h1. */
  display: 38,
} as const;

/** Minimum comfortable touch target, per iOS HIG / Material. */
export const touchTarget = 44;

/**
 * Tabular figures for numeric readouts (like counts, prices, stats). Spread
 * onto a Text style as `...fontVariant` so digit widths stay fixed and columns
 * don't jiggle while counts tick.
 */
export const fontVariant = {
  tabularNums: ["tabular-nums"] as const,
};

type Shadow = {
  shadowColor?: string;
  shadowOffset?: { width: number; height: number };
  shadowOpacity?: number;
  shadowRadius?: number;
  elevation?: number;
};

/**
 * Elevation.
 *
 * iOS draws real shadows; Android needs `elevation`. Both are derived from the
 * web's soft/card shadows so a lifted surface looks alike on each platform.
 */
export const elevation: Record<
  "none" | "xs" | "sm" | "md" | "lg" | "glow" | "chipBar" | "nav" | "cardSm" | "cardMd",
  Shadow
> = {
  none: {},
  xs:
    Platform.OS === "ios"
      ? { shadowColor: "#1C2838", shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.04, shadowRadius: 2 }
      : { elevation: 1 },
  sm:
    Platform.OS === "ios"
      ? { shadowColor: "#1C2838", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 4 }
      : { elevation: 2 },
  md:
    Platform.OS === "ios"
      ? { shadowColor: "#1C2838", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.1, shadowRadius: 10 }
      : { elevation: 4 },
  lg:
    Platform.OS === "ios"
      ? { shadowColor: "#1C2838", shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.16, shadowRadius: 18 }
      : { elevation: 8 },
  /** Brand glow under the primary publish action. */
  glow:
    Platform.OS === "ios"
      ? { shadowColor: colors.brand, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 10 }
      : { elevation: 6 },
  /** Web `shadow-navA` (top bar / chip-bar lift). */
  chipBar:
    Platform.OS === "ios"
      ? { shadowColor: "#1C2838", shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 3 }
      : { elevation: 2 },
  /**
   * Top navigation bar. Bumped on Android (elevation 3) so the bar is visibly
   * separated from scrolling content — chipBar's elevation 2 was too faint.
   */
  nav:
    Platform.OS === "ios"
      ? { shadowColor: "#1C2838", shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.06, shadowRadius: 3 }
      : { elevation: 3 },
  /** Light resting card (feed cards at rest). */
  cardSm:
    Platform.OS === "ios"
      ? { shadowColor: "#1C2838", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 4 }
      : { elevation: 2 },
  /** Raised / floating card (bottom sheets, elevated media cards). */
  cardMd:
    Platform.OS === "ios"
      ? { shadowColor: "#1C2838", shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.12, shadowRadius: 14 }
      : { elevation: 4 },
};

export const hairline = 1 / 3;

/**
 * Unified spring / timing curves (2.0).
 *
 * Consumed by react-native-reanimated (already a dependency) and gesture
 * handlers. Keep these as plain numbers so a `withSpring` / `withTiming` call
 * reads the same values across like/heart beats, tab switches and bottom
 * sheets — no per-screen hand-tuned springs.
 */
export const animation = {
  /** Light bouncy feedback: like, favourite, tab selection. */
  spring: { damping: 15, stiffness: 150, mass: 1 },
  /** Snappier, less bouncy: bottom sheets and drawers. */
  sheet: { damping: 20, stiffness: 200, mass: 1 },
  /** Ordinary cross-fades / colour transitions. */
  timing: { duration: 200, easing: "ease-in-out" },
} as const;
