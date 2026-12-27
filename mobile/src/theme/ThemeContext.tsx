import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useColorScheme } from "react-native";

import { colors as lightPalette, colorsDark, type ContentKindToneName } from "./tokens";

/**
 * Global theme (2.0 W6 / W7).
 *
 * One source of truth for the light/dark palette. Screens and components read
 * colours through `useTheme()` / `useColors()` instead of importing the static
 * `colors` from tokens, so flipping the persisted preference re-renders the
 * whole tree against `colorsDark`.
 *
 * W7: three-state preference — "light" | "dark" | "system". `darkMode` on the
 * context is the raw override: `true`/`false` force a mode, `undefined` means
 * follow the OS colour scheme (RN's `useColorScheme`), which tracks live.
 *
 * Persistence reuses the W5/W6 key (`app:preferences:darkMode:v1`) but now stores
 * the string "light" | "dark" | "system". The legacy "1" / "0" booleans are
 * migrated once on read.
 */

export type Palette = typeof lightPalette;

export const DARK_PREF_KEY = "app:preferences:darkMode:v1";

/** Persisted preference string. */
export type DarkPref = "light" | "dark" | "system";

type ThemeValue = {
  /** Effective dark state (manual override wins over system). */
  isDark: boolean;
  /** The active palette — pass this to `useStyles(colors)` helpers. */
  colors: Palette;
  /** Raw manual preference: undefined = follow system. */
  darkMode: boolean | undefined;
  /** Persisted three-state preference ("light" | "dark" | "system"). */
  darkPref: DarkPref;
  /** Set the raw override (true/false) or clear it to follow system (undefined). */
  setDarkMode: (value: boolean | undefined) => void;
  /** Set the three-state preference directly from a settings control. */
  setDarkPref: (pref: DarkPref) => void;
  toggleDarkMode: () => void;
};

const ThemeContext = createContext<ThemeValue | null>(null);

/** Normalise a stored value into the three-state preference. */
function parsePref(raw: string | null): DarkPref {
  if (raw === null) return "system";
  if (raw === "light" || raw === "dark" || raw === "system") return raw;
  // Legacy W5/W6 booleans.
  if (raw === "1") return "dark";
  if (raw === "0") return "light";
  return "system";
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const systemScheme = useColorScheme();
  const [darkPref, setDarkPrefState] = useState<DarkPref>("system");

  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(DARK_PREF_KEY)
      .then((raw) => {
        if (!alive) return;
        setDarkPrefState(parsePref(raw));
      })
      .catch(() => {
        /* storage best-effort: fall back to system */
      });
    return () => {
      alive = false;
    };
  }, []);

  const setDarkPref = (pref: DarkPref) => {
    setDarkPrefState(pref);
    void AsyncStorage.setItem(DARK_PREF_KEY, pref).catch(() => {});
  };

  const setDarkMode = (value: boolean | undefined) => {
    setDarkPref(value === undefined ? "system" : value ? "dark" : "light");
    void AsyncStorage.setItem(
      DARK_PREF_KEY,
      value === undefined ? "system" : value ? "dark" : "light",
    ).catch(() => {});
  };

  // While the persisted pref is loading, follow the system.
  const systemDark = systemScheme === "dark";
  const darkMode = darkPref === "system" ? undefined : darkPref === "dark";
  const resolvedIsDark = darkMode === undefined ? systemDark : darkMode;

  const toggleDarkMode = () => setDarkMode(!resolvedIsDark);

  const value = useMemo<ThemeValue>(
    () => ({
      isDark: resolvedIsDark,
      colors: resolvedIsDark ? (colorsDark as unknown as Palette) : lightPalette,
      darkMode,
      darkPref,
      setDarkMode,
      setDarkPref,
      toggleDarkMode,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [resolvedIsDark, darkMode, darkPref],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside <ThemeProvider>");
  return ctx;
}

/** Convenience hook: just the active colour palette. */
export function useColors(): Palette {
  return useTheme().colors;
}

/** Re-exported for call sites that need the content-kind tone for the current mode. */
export type { ContentKindToneName };
