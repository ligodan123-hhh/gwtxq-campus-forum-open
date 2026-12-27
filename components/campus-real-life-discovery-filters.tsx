"use client";

import {
  BUDDY_CATEGORIES,
  BUDDY_DISCOVERY_WINDOWS,
  CAMPUS_HELP_CATEGORIES,
  CAMPUS_HELP_URGENCIES,
  type CampusRealLifeDiscoveryFilter,
} from "@/lib/campus-real-life";
import { cn } from "@/lib/utils";

function FilterRow({
  label,
  items,
  value,
  onChange,
}: {
  label: string;
  items: Array<{ value: string; label: string }>;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <fieldset className="grid gap-1.5">
      <legend className="text-[11px] font-bold text-muted-foreground">{label}</legend>
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {items.map((item) => (
          <button
            key={item.value}
            type="button"
            aria-pressed={value === item.value}
            className={cn(
              "tap-feedback min-h-11 shrink-0 rounded-full border px-3 text-xs font-bold",
              value === item.value
                ? "border-primary bg-primary/10 text-primary"
                : "border-border bg-card text-foreground/70",
            )}
            onClick={() => onChange(item.value)}
          >
            {item.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function CampusRealLifeDiscoveryFilters({
  type,
  value,
  onChange,
}: {
  type: "errand" | "buddy";
  value: CampusRealLifeDiscoveryFilter;
  onChange: (value: CampusRealLifeDiscoveryFilter) => void;
}) {
  if (type === "errand") {
    return (
      <section className="grid gap-3 rounded-[18px] border border-border/55 bg-secondary/25 p-3" aria-label="即时互助筛选">
        <FilterRow
          label="互助类别"
          value={value.category ?? ""}
          items={[{ value: "", label: "全部" }, ...CAMPUS_HELP_CATEGORIES.map((item) => ({ value: item, label: item }))]}
          onChange={(category) => onChange({ ...value, category })}
        />
        <FilterRow
          label="响应时间"
          value={value.urgency ?? ""}
          items={[{ value: "", label: "全部" }, ...CAMPUS_HELP_URGENCIES.map((item) => ({ value: item, label: item }))]}
          onChange={(urgency) => onChange({ ...value, urgency })}
        />
      </section>
    );
  }
  return (
    <section className="grid gap-3 rounded-[18px] border border-border/55 bg-secondary/25 p-3" aria-label="搭子筛选">
      <FilterRow
        label="活动时间"
        value={value.window ?? "recruiting"}
        items={BUDDY_DISCOVERY_WINDOWS.map((item) => ({ value: item.key, label: item.label }))}
        onChange={(window) => onChange({ ...value, window: window as CampusRealLifeDiscoveryFilter["window"] })}
      />
      <FilterRow
        label="一起做什么"
        value={value.category ?? ""}
        items={[{ value: "", label: "全部" }, ...BUDDY_CATEGORIES.map((item) => ({ value: item, label: item }))]}
        onChange={(category) => onChange({ ...value, category })}
      />
    </section>
  );
}
