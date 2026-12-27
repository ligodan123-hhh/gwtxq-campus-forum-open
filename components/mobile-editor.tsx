import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export function EditorSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="mt-6 grid gap-3">
      <div className="px-1">
        <h2 className="text-[15px] font-black">{title}</h2>
        {description ? <p className="mt-1 text-xs leading-5 text-muted-foreground">{description}</p> : null}
      </div>
      <div className="grid gap-4 rounded-[20px] border border-border/60 bg-card p-4 shadow-[0_8px_28px_rgba(15,23,42,0.04)]">
        {children}
      </div>
    </section>
  );
}

export function EditorField({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="grid gap-2 text-sm font-semibold">
      <span className="flex items-baseline justify-between gap-2">
        <span>{label}</span>
        {hint ? <span className="text-[11px] font-normal text-muted-foreground">{hint}</span> : null}
      </span>
      {children}
    </label>
  );
}

export function EditorChoiceGroup<T extends string>({
  value,
  options,
  onChange,
  columns,
  ariaLabel,
}: {
  value: T;
  options: Array<{ value: T; label: string; description?: string }>;
  onChange: (value: T) => void;
  columns?: 2 | 3 | 4;
  ariaLabel?: string;
}) {
  const trackCount = columns ?? (Math.min(options.length, 4) as 2 | 3 | 4);
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn(
        "grid gap-2 rounded-[15px] bg-secondary/35 p-1.5",
        trackCount === 2 && "grid-cols-2",
        trackCount === 3 && "grid-cols-3",
        trackCount === 4 && "grid-cols-4",
      )}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected}
            className={cn(
              "tap-feedback min-h-11 min-w-0 rounded-[12px] px-2 py-2 text-center text-xs font-bold transition",
              selected ? "bg-card text-primary shadow-sm ring-1 ring-primary/12" : "text-muted-foreground",
            )}
            onClick={() => onChange(option.value)}
          >
            <span className="block truncate">{option.label}</span>
            {option.description ? <span className="mt-0.5 block truncate text-[10px] font-normal opacity-70">{option.description}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

export function EditorStickyActions({ children }: { children: ReactNode }) {
  return (
    <>
      <div className="h-[112px] lg:hidden" aria-hidden="true" />
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border/60 bg-background/96 px-4 pb-[calc(env(safe-area-inset-bottom)+.75rem)] pt-3 shadow-[0_-10px_30px_rgba(15,23,42,.08)] backdrop-blur-lg lg:sticky lg:z-20 lg:-mx-4 lg:mt-6 lg:shadow-none">
        <div className="mx-auto w-full max-w-[520px]">{children}</div>
      </div>
    </>
  );
}
