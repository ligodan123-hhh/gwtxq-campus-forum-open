import { accents, contentKinds, contentKindsDark, type Accent, type AccentName } from "./tokens";
import { useTheme } from "./ThemeContext";

/** Structural tone shape shared by `accents` and `contentKinds`. */
export type KindTone = { base: string; soft: string; ink: string };

/**
 * Maps a server-supplied tone string onto one of the brand accent families.
 *
 * Content carries `visualTone` and `origin.tone`, which are free-form strings
 * (they track circle accents on the web). Unknown or missing tones fall back
 * to teal so a new server value can never render an unstyled chip.
 */
const TONE_ALIASES: Record<string, AccentName> = {
  teal: "teal",
  primary: "teal",
  brand: "teal",
  blue: "blue",
  gold: "gold",
  amber: "gold",
  coral: "coral",
  red: "coral",
  mint: "mint",
  green: "mint",
  ink: "ink",
  slate: "ink",
  neutral: "ink",
  gray: "ink",
  grey: "ink",
};

export function resolveAccent(tone?: string | null): Accent {
  if (!tone) return accents.teal;
  const key = TONE_ALIASES[tone.trim().toLowerCase()];
  return key ? accents[key] : accents.teal;
}

export function accentName(tone?: string | null): AccentName {
  if (!tone) return "teal";
  return TONE_ALIASES[tone.trim().toLowerCase()] ?? "teal";
}

/**
 * Content-kind labels.
 *
 * Mirrors the web's `kindMeta` so the same vocabulary appears in both
 * surfaces. Buddy and market are the two kinds the web emphasises with the
 * primary tint; everything else stays neutral.
 */
export const CONTENT_KIND: Record<
  string,
  { label: string; accent: AccentName; emphasised: boolean }
> = {
  // Server `kind` values, mirroring lib/community/types.ts (Web + App share the
  // same vocabulary — see docs/APP_PRODUCT_CONTRACT.md §3).
  daily: { label: "校园日常", accent: "teal", emphasised: true },
  post: { label: "校园日常", accent: "ink", emphasised: false },
  circle: { label: "圈子", accent: "ink", emphasised: false },
  buddy: { label: "搭子", accent: "teal", emphasised: true },
  market: { label: "闲置", accent: "teal", emphasised: true },
  errand: { label: "互助", accent: "mint", emphasised: true },
  lost: { label: "失物", accent: "gold", emphasised: true },
  skills: { label: "技能", accent: "blue", emphasised: true },
  game: { label: "游戏", accent: "ink", emphasised: false },
  treehole: { label: "树洞", accent: "coral", emphasised: true },
  topic: { label: "话题", accent: "ink", emphasised: false },
};

export function kindMeta(kind?: string) {
  return CONTENT_KIND[kind ?? ""] ?? CONTENT_KIND.post;
}

/**
 * 2.0 content-kind emotion colour map.
 *
 * 日常→teal(brand)、搭子→cyan、闲置→amber、互助→rose、技能→blue、失物→green、
 * 树洞→indigo. Anything unmapped (circle/game/topic) falls back to brand teal so
 * a new server value never renders an unstyled badge.
 */
const KIND_TONE: Record<string, KindTone> = {
  daily: accents.teal,
  post: accents.teal,
  circle: accents.teal,
  topic: accents.teal,
  game: accents.teal,
  buddy: contentKinds.buddy,
  market: contentKinds.market,
  errand: contentKinds.errand,
  skills: contentKinds.skills,
  lost: contentKinds.lost,
  treehole: contentKinds.treehole,
};

export function contentKindTone(kind?: string | null): KindTone {
  if (!kind) return accents.teal;
  return KIND_TONE[kind.trim().toLowerCase()] ?? accents.teal;
}

/**
 * Dark-mode-aware content-kind tone (W6.1 P1-3).
 *
 * `contentKindTone()` always returns the light soft/ink trio, which on a dark
 * surface renders as a glowing light fill. This hook picks the dark alpha-wash
 * soft + lifted ink when the active theme is dark. Non-hook callers that already
 * render on a fixed bright accent surface should keep using the plain function.
 */
export function useContentKindTone(kind?: string | null): KindTone {
  const { isDark, colors } = useTheme();
  if (!isDark) return contentKindTone(kind);
  const key = (kind ?? "").trim().toLowerCase();
  return (contentKindsDark as Record<string, KindTone>)[key] ?? {
    base: colors.brand,
    soft: colors.brandSoft,
    ink: colors.brandInk,
  };
}

/** A short label for a content kind, reusing the existing CONTENT_KIND table. */
export function contentKindLabel(kind?: string | null): string {
  return kindMeta(kind ?? "").label;
}
