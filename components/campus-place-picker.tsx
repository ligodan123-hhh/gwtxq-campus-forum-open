"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Check,
  ChevronRight,
  Clock3,
  LoaderCircle,
  MapPin,
  Search,
} from "lucide-react";

import { MockSheet } from "@/components/mock-sheet";
import { useDatabaseBackend } from "@/components/server-state-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiRequest } from "@/lib/api-client";
import {
  campusPlaceDisplayLabel,
  campusPlaceSeedViewModels,
  filterCampusPlaces,
  type CampusPlaceUsage,
  type CampusPlaceViewModel,
} from "@/lib/campus-places";
import { cn } from "@/lib/utils";

const RECENT_KEY = "gdufs-campus-place-recent-v1";

type Props = {
  label: string;
  selectedId: string | null;
  selectedLabel?: string;
  usage: Exclude<CampusPlaceUsage, "any">;
  required?: boolean;
  disabled?: boolean;
  onChange: (place: CampusPlaceViewModel | null) => void;
};

function readRecentIds() {
  if (typeof window === "undefined") return [];
  try {
    const value = JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(value)
      ? value.filter((item): item is string => typeof item === "string").slice(0, 4)
      : [];
  } catch {
    return [];
  }
}

function rememberPlace(placeId: string) {
  const next = [placeId, ...readRecentIds().filter((id) => id !== placeId)].slice(0, 4);
  window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
}

export function CampusPlacePicker({
  label,
  selectedId,
  selectedLabel,
  usage,
  required = false,
  disabled = false,
  onChange,
}: Props) {
  const database = useDatabaseBackend();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const remote = useQuery({
    queryKey: ["campus-places", usage],
    queryFn: () =>
      apiRequest<{ items: CampusPlaceViewModel[] }>(
        `/api/campus-places?usage=${encodeURIComponent(usage)}`,
      ),
    enabled: database && open,
    staleTime: 5 * 60_000,
  });
  const source = database ? remote.data?.items ?? [] : campusPlaceSeedViewModels();
  const places = useMemo(
    () => filterCampusPlaces(source, { query, usage }),
    [query, source, usage],
  );
  const selected = source.find((place) => place.id === selectedId) ?? null;
  const recent = recentIds
    .map((id) => source.find((place) => place.id === id))
    .filter((place): place is CampusPlaceViewModel => Boolean(place));
  const grouped = useMemo(() => {
    const groups = new Map<string, CampusPlaceViewModel[]>();
    for (const place of places) {
      const key = `${place.campus} · ${place.categoryLabel}`;
      groups.set(key, [...(groups.get(key) ?? []), place]);
    }
    return [...groups.entries()];
  }, [places]);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setRecentIds(readRecentIds());
  }, [open]);

  function choose(place: CampusPlaceViewModel) {
    if (!place.enabled) return;
    rememberPlace(place.id);
    setRecentIds(readRecentIds());
    onChange(place);
    setOpen(false);
  }

  return (
    <>
      <label className="grid gap-2 text-sm font-semibold">
        <span>
          {label}
          {required ? <span className="ml-1 text-destructive">必填</span> : null}
        </span>
        <button
          type="button"
          data-testid="campus-place-picker-trigger"
          aria-label={selectedId ? `${label}：${selected?.canonicalName ?? selectedLabel}` : `选择${label}`}
          disabled={disabled}
          className="tap-feedback flex min-h-12 w-full items-center gap-3 rounded-[14px] border border-input bg-background px-3 text-left disabled:cursor-not-allowed disabled:bg-secondary/55 disabled:text-muted-foreground"
          onClick={() => setOpen(true)}
        >
          <MapPin className="size-4 shrink-0 text-primary" />
          <span
            className={cn(
              "min-w-0 flex-1 truncate text-sm",
              !selectedId && !selectedLabel && "text-muted-foreground",
            )}
          >
            {selected ? campusPlaceDisplayLabel(selected) : selectedLabel || `选择${label}`}
          </span>
          <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
        </button>
      </label>

      <MockSheet
        open={open}
        title={`选择${label}`}
        description="搜索正式名称或学生常用简称；这里只记录校园公共地点，不使用定位。"
        surface="solid"
        onClose={() => setOpen(false)}
      >
        <label className="relative block">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            aria-label="搜索校园地点"
            placeholder="例如：第二教学楼或二教"
            className="min-h-12 rounded-[14px] pl-10"
            autoFocus
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>

        {!query && recent.length ? (
          <section className="mt-4" aria-label="最近使用地点">
            <p className="flex items-center gap-1.5 text-xs font-bold text-muted-foreground">
              <Clock3 className="size-3.5" />最近使用
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {recent.map((place) => (
                <button
                  key={place.id}
                  type="button"
                  className="chip-a min-h-11"
                  onClick={() => choose(place)}
                >
                  {place.canonicalName}
                </button>
              ))}
            </div>
          </section>
        ) : null}

        {database && remote.isLoading ? (
          <div role="status" className="mt-5 flex min-h-40 items-center justify-center gap-2 text-sm text-muted-foreground">
            <LoaderCircle className="size-5 animate-spin text-primary" />正在加载校园地点
          </div>
        ) : database && remote.isError ? (
          <div role="alert" className="mt-5 rounded-[16px] bg-destructive/10 p-4 text-sm text-destructive">
            地点目录暂时无法加载。
            <Button type="button" variant="outline" className="mt-3 min-h-11 w-full rounded-[13px]" onClick={() => void remote.refetch()}>
              重新加载
            </Button>
          </div>
        ) : grouped.length ? (
          <div className="mt-5 grid gap-5" data-testid="campus-place-picker-list">
            {grouped.map(([group, items]) => (
              <section key={group}>
                <p className="text-xs font-bold text-muted-foreground">{group}</p>
                <div className="mt-2 grid gap-2">
                  {items.map((place) => (
                    <button
                      key={place.id}
                      type="button"
                      disabled={!place.enabled}
                      aria-pressed={selectedId === place.id}
                      className={cn(
                        "tap-feedback flex min-h-12 items-center gap-3 rounded-[14px] border px-3 text-left",
                        selectedId === place.id
                          ? "border-primary bg-primary/8 text-primary"
                          : "border-border bg-card",
                        !place.enabled && "cursor-not-allowed opacity-45",
                      )}
                      onClick={() => choose(place)}
                    >
                      <MapPin className="size-4 shrink-0" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-bold">{place.canonicalName}</span>
                        <span className="mt-0.5 block text-xs text-muted-foreground">
                          {place.aliases.length ? `别名：${place.aliases.join("、")}` : place.parentName ?? place.campus}
                        </span>
                      </span>
                      {selectedId === place.id ? <Check className="size-4 shrink-0" /> : null}
                    </button>
                  ))}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <div className="mt-5 rounded-[16px] border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            没有找到这个地点。可换用正式名称或已确认的简称；未收录地点暂不自行猜测。
          </div>
        )}
      </MockSheet>
    </>
  );
}
