"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useQuery } from "@tanstack/react-query";

import {
  DEFAULT_THEME,
  THEME_STORAGE_KEY,
  isThemeKey,
  isThemeAvailable,
  themeMap,
  themeOptions,
  type ThemeKey,
} from "@/lib/themes";
import { apiRequest } from "@/lib/api-client";
import { useDatabaseBackend } from "@/components/server-state-provider";
import { useAppBootstrap } from "@/hooks/use-app-bootstrap";
import type { MembershipTier, MembershipViewModel } from "@/lib/membership";

type ThemeContextValue = {
  theme: ThemeKey;
  setTheme: (theme: ThemeKey) => void;
  themes: typeof themeOptions;
  membershipTier: MembershipTier;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

function applyTheme(theme: ThemeKey) {
  const root = document.documentElement;
  const mode = themeMap[theme].mode;

  root.dataset.theme = theme;
  root.classList.toggle("dark", mode === "dark");
  root.style.colorScheme = mode;
  // 浏览器状态栏颜色跟随主题，和顶栏连成一片
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", mode === "dark" ? "#121615" : "#f3f4ef");
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const databaseBackend = useDatabaseBackend();
  const bootstrap = useAppBootstrap();
  const membership = useQuery({
    queryKey: ["me", "membership"],
    queryFn: () => apiRequest<MembershipViewModel>("/api/me/membership"),
    enabled: databaseBackend && bootstrap.data?.authenticated === true,
    retry: false,
    staleTime: 30_000,
  });
  const membershipTier = membership.data?.tier ?? "free";
  const [theme, setThemeState] = useState<ThemeKey>(DEFAULT_THEME);

  useEffect(() => {
    try {
      const storedTheme = localStorage.getItem(THEME_STORAGE_KEY);
      const nextTheme = isThemeKey(storedTheme) ? storedTheme : DEFAULT_THEME;

      if (storedTheme && !isThemeKey(storedTheme)) {
        localStorage.removeItem(THEME_STORAGE_KEY);
      }

      setThemeState(nextTheme);
      applyTheme(nextTheme);
    } catch {
      setThemeState(DEFAULT_THEME);
      applyTheme(DEFAULT_THEME);
    }
  }, []);

  useEffect(() => {
    if (!databaseBackend || !bootstrap.data?.authenticated) return;
    const preferred = bootstrap.data.preferences.theme;
    if (isThemeAvailable(preferred, membershipTier)) {
      setThemeState(preferred);
      applyTheme(preferred);
      try {
        localStorage.setItem(THEME_STORAGE_KEY, preferred);
      } catch {
        // Browser storage is only a display preference cache.
      }
      return;
    }
    setThemeState(DEFAULT_THEME);
    applyTheme(DEFAULT_THEME);
  }, [bootstrap.data, databaseBackend, membershipTier]);

  const setTheme = useCallback((nextTheme: ThemeKey) => {
    if (!isThemeAvailable(nextTheme, membershipTier)) return;
    setThemeState(nextTheme);
    applyTheme(nextTheme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    } catch {
      // The visual theme still applies even if browser storage is unavailable.
    }
    document.cookie = `gdufs_theme=${nextTheme}; Path=/; Max-Age=31536000; SameSite=Lax`;
    if (databaseBackend) void apiRequest("/api/me/preferences", { method: "PATCH", body: JSON.stringify({ theme: nextTheme }) }).catch(() => undefined);
  }, [databaseBackend, membershipTier]);

  const value = useMemo(
    () => ({
      theme,
      setTheme,
      themes: themeOptions,
      membershipTier,
    }),
    [membershipTier, setTheme, theme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);

  if (!context) {
    throw new Error("useTheme must be used within ThemeProvider");
  }

  return context;
}
