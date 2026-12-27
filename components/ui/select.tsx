"use client";

import * as React from "react";
import { Check, ChevronDown } from "lucide-react";

import { cn } from "@/lib/utils";

export type SelectOption = {
  value: string;
  label: string;
  /** 危险操作项（红色） */
  destructive?: boolean;
};

export type CustomSelectProps = {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  /** 触发按钮高度风格，对齐现有表单 */
  size?: "md" | "lg";
  className?: string;
  disabled?: boolean;
};

/**
 * 现代自定义下拉：圆角 + 阴影 + 图标+文字 + hover 高亮。
 * 进入 scale 0.95→1 + fade（150ms），点击外部 / ESC 关闭。
 * 对齐 APP22_INTERACTION_BASELINE「下拉菜单 / 长按菜单」规格。
 */
export function CustomSelect({
  value,
  options,
  onChange,
  placeholder = "请选择",
  ariaLabel,
  size = "md",
  className,
  disabled,
}: CustomSelectProps) {
  const [open, setOpen] = React.useState(false);
  const rootRef = React.useRef<HTMLDivElement | null>(null);

  const selected = options.find((option) => option.value === value);

  // 点击外部关闭
  React.useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  const buttonHeight = size === "lg" ? "min-h-12" : "h-11";

  return (
    <div ref={rootRef} className={cn("relative w-full", className)}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
        className={cn(
          "flex w-full items-center justify-between gap-2 rounded-[14px] border border-input bg-background px-3.5 text-sm outline-none transition",
          buttonHeight,
          "focus-visible:ring-2 focus-visible:ring-primary/45",
          "hover:border-primary/40 hover:bg-secondary/40",
          "disabled:cursor-not-allowed disabled:opacity-50",
          open && "border-primary/50 ring-2 ring-primary/30",
        )}
      >
        <span
          className={cn(
            "min-w-0 flex-1 truncate text-left",
            selected ? "text-foreground" : "text-muted-foreground",
          )}
        >
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown
          className={cn(
            "size-4 shrink-0 text-muted-foreground transition-transform duration-200",
            open && "rotate-180 text-primary",
          )}
        />
      </button>

      {open ? (
        <div
          role="listbox"
          aria-label={ariaLabel}
          className="dropdown-panel absolute left-0 right-0 z-50 mt-2 max-h-[260px] overflow-y-auto overscroll-contain rounded-[14px] border border-border/70 bg-popover p-1.5 shadow-[0_8px_30px_rgba(0,0,0,0.15)]"
        >
          {options.length === 0 ? (
            <p className="px-3 py-2.5 text-[13px] text-muted-foreground">
              暂无可选项
            </p>
          ) : (
            options.map((option) => {
              const isSelected = option.value === value;
              return (
                <button
                  key={option.value || option.label}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    onChange(option.value);
                    setOpen(false);
                  }}
                  className={cn(
                    "flex w-full items-center justify-between gap-2 rounded-[10px] px-3 py-2.5 text-left text-sm transition-colors duration-150",
                    "hover:bg-secondary/70",
                    option.destructive
                      ? "text-destructive hover:bg-destructive/10"
                      : isSelected
                        ? "bg-primary/10 font-medium text-primary"
                        : "text-foreground",
                  )}
                >
                  <span className="min-w-0 flex-1 truncate">{option.label}</span>
                  {isSelected ? (
                    <Check className="size-4 shrink-0 text-primary" />
                  ) : null}
                </button>
              );
            })
          )}
        </div>
      ) : null}
    </div>
  );
}
