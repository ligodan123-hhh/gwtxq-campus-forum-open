"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, LockKeyhole, Moon, Palette, Sun } from "lucide-react";
import Link from "next/link";

import { useTheme } from "@/components/theme-provider";
import { cn } from "@/lib/utils";
import { isThemeAvailable } from "@/lib/themes";
import { useAppBootstrap } from "@/hooks/use-app-bootstrap";
import { isFeaturePublic } from "@/lib/platform-features";

export function ThemeSwitcher() {
  const { theme, setTheme, themes, membershipTier } = useTheme();
  const bootstrap = useAppBootstrap();
  const premiumPublic = isFeaturePublic(
    bootstrap.data?.features,
    "personalPremium",
  );
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const currentTheme = themes.find((item) => item.key === theme) ?? themes[0];

  useEffect(() => {
    if (!open) {
      return;
    }

    function handlePointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-label="切换主题"
        className="theme-panel tap-feedback flex h-8 max-w-[104px] items-center gap-1.5 rounded-full px-2.5 text-[11px] font-medium text-foreground/86 transition hover:text-foreground"
        onClick={() => setOpen((value) => !value)}
      >
        <Palette className="size-3.5 shrink-0 text-primary" />
        <span className="min-w-0 truncate">{currentTheme.shortName}</span>
        <ChevronDown className={cn("size-3 shrink-0 transition", open && "rotate-180")} />
      </button>

      {open ? (
        <div className="frosted-sheet fixed left-4 right-4 top-14 z-50 mx-auto max-w-[360px] rounded-[24px] p-3 sm:absolute sm:left-auto sm:right-0 sm:top-10 sm:w-[360px]">
          <div className="mb-2 flex items-center justify-between gap-3 px-1">
            <div className="min-w-0">
              <p className="text-sm font-semibold">一键切换风格</p>
              <p className="line-clamp-1 text-xs text-muted-foreground">刷新后保留上次选择</p>
            </div>
            <span className="theme-panel inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-[11px] text-muted-foreground">
              {currentTheme.mode === "dark" ? (
                <Moon className="size-3" />
              ) : (
                <Sun className="size-3" />
              )}
              {currentTheme.mode === "dark" ? "深色" : "浅色"}
            </span>
          </div>

          <div className="grid gap-2">
            {themes.map((item) => {
              const selected = item.key === theme;
              const available = isThemeAvailable(item.key, membershipTier);

              return (
                <button
                  key={item.key}
                  type="button"
                  disabled={!available}
                  className={cn(
                    "tap-feedback flex min-w-0 items-center gap-3 rounded-[18px] border p-2.5 text-left transition hover:-translate-y-0.5",
                    selected
                      ? "border-primary/60 bg-primary/10 shadow-[var(--glow)]"
                      : "theme-panel hover:border-primary/35",
                    !available && "cursor-not-allowed opacity-55",
                  )}
                  onClick={() => {
                    setTheme(item.key);
                    setOpen(false);
                  }}
                >
                  <span className="flex shrink-0 overflow-hidden rounded-full border border-foreground/10 shadow-sm">
                    {item.preview.map((color) => (
                      <span
                        key={color}
                        className="block h-8 w-4"
                        style={{ backgroundColor: color }}
                      />
                    ))}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="truncate text-sm font-semibold">{item.name}</span>
                      {selected ? <Check className="size-4 shrink-0 text-primary" /> : !available ? <LockKeyhole className="size-3.5 shrink-0 text-muted-foreground" /> : null}
                    </span>
                    <span className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">
                      {item.description}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          {premiumPublic && membershipTier !== "pro" ? (
            <Link href="/me/premium" className="mt-2 flex min-h-10 items-center justify-center rounded-[14px] bg-primary/10 px-3 text-xs font-bold text-primary" onClick={() => setOpen(false)}>
              查看高级主题权益
            </Link>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
