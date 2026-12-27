"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, MapPin, Pencil, Plus, Search } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiRequest } from "@/lib/api-client";
import {
  CAMPUS_PLACE_CATEGORIES,
  CAMPUS_PLACE_CATEGORY_LABELS,
  CAMPUS_PLACE_SOURCE_LABELS,
  type CampusPlaceCategory,
  type CampusPlaceSourceType,
  type CampusPlaceViewModel,
} from "@/lib/campus-places";
import { cn } from "@/lib/utils";

type Editor = {
  id?: string;
  campus: string;
  canonicalName: string;
  aliases: string;
  category: CampusPlaceCategory;
  parentPlaceId: string;
  address: string;
  enabled: boolean;
  sortOrder: string;
  helpAllowed: boolean;
  meetingAllowed: boolean;
  sourceType: CampusPlaceSourceType;
  sourceNote: string;
  reason: string;
};

function emptyEditor(): Editor {
  return {
    campus: "白云山校区",
    canonicalName: "",
    aliases: "",
    category: "other",
    parentPlaceId: "",
    address: "",
    enabled: true,
    sortOrder: "500",
    helpAllowed: true,
    meetingAllowed: true,
    sourceType: "community_operations",
    sourceNote: "",
    reason: "",
  };
}

function editorFromPlace(place: CampusPlaceViewModel): Editor {
  return {
    id: place.id,
    campus: place.campus,
    canonicalName: place.canonicalName,
    aliases: place.aliases.join("、"),
    category: place.category,
    parentPlaceId: place.parentPlaceId ?? "",
    address: place.address,
    enabled: place.enabled,
    sortOrder: String(place.sortOrder),
    helpAllowed: place.helpAllowed,
    meetingAllowed: place.meetingAllowed,
    sourceType: place.sourceType,
    sourceNote: place.sourceNote,
    reason: "",
  };
}

function Toggle({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className={cn(
        "flex min-h-11 items-center justify-between rounded-[12px] border px-3 text-sm font-semibold",
        checked ? "border-primary/40 bg-primary/8 text-primary" : "border-border bg-card",
      )}
      onClick={() => onChange(!checked)}
    >
      {label}
      <span className={cn("grid size-6 place-items-center rounded-full", checked ? "bg-primary text-primary-foreground" : "bg-muted text-transparent")}>
        <Check className="size-3.5" />
      </span>
    </button>
  );
}

export function ServerAdminCampusPlacesClient() {
  const queryClient = useQueryClient();
  const [searchInput, setSearchInput] = useState("");
  const [queryText, setQueryText] = useState("");
  const [editor, setEditor] = useState<Editor | null>(null);
  const [notice, setNotice] = useState("");
  const places = useQuery({
    queryKey: ["admin", "campus-places", queryText],
    queryFn: () => apiRequest<{ items: CampusPlaceViewModel[] }>(
      `/api/admin/campus-places?q=${encodeURIComponent(queryText)}`,
    ),
  });
  const allItems = places.data?.items ?? [];
  const parents = useMemo(
    () => allItems.filter((place) => place.id !== editor?.id),
    [allItems, editor?.id],
  );
  const save = useMutation({
    mutationFn: (draft: Editor) => apiRequest<CampusPlaceViewModel>(
      "/api/admin/campus-places",
      {
        method: draft.id ? "PATCH" : "POST",
        body: JSON.stringify({
          id: draft.id,
          campus: draft.campus,
          canonicalName: draft.canonicalName,
          aliases: draft.aliases.split(/[，,、\n]+/).map((item) => item.trim()).filter(Boolean),
          category: draft.category,
          parentPlaceId: draft.parentPlaceId || null,
          address: draft.address,
          enabled: draft.enabled,
          sortOrder: Number(draft.sortOrder),
          helpAllowed: draft.helpAllowed,
          meetingAllowed: draft.meetingAllowed,
          sourceType: draft.sourceType,
          sourceNote: draft.sourceNote,
          reason: draft.reason,
          idempotencyKey: crypto.randomUUID(),
        }),
      },
    ),
    onSuccess: async (saved) => {
      setNotice(`“${saved.canonicalName}”已保存，并写入平台审计日志。`);
      setEditor(editorFromPlace(saved));
      await queryClient.invalidateQueries({ queryKey: ["admin", "campus-places"] });
    },
    onError: (error) => setNotice(error instanceof Error ? error.message : "地点保存失败。"),
  });

  function update<K extends keyof Editor>(key: K, value: Editor[K]) {
    setEditor((current) => current ? { ...current, [key]: value } : current);
    setNotice("");
  }

  return (
    <section className="grid gap-4" data-testid="admin-campus-places">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold"><MapPin className="size-5 text-primary" />校园地点目录</h2>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
            统一维护正式名称、核实别名和可用场景。已发布内容引用的地点只能停用，不做破坏性删除。
          </p>
        </div>
        <Button type="button" className="min-h-11 rounded-[12px]" onClick={() => { setEditor(emptyEditor()); setNotice(""); }}>
          <Plus className="size-4" />新增地点
        </Button>
      </div>

      <form
        className="flex gap-2"
        onSubmit={(event) => { event.preventDefault(); setQueryText(searchInput.trim()); }}
      >
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={searchInput} className="min-h-11 pl-9" placeholder="搜索正式名称、别名或校区" onChange={(event) => setSearchInput(event.target.value)} />
        </div>
        <Button type="submit" variant="outline" className="min-h-11">搜索</Button>
      </form>

      {places.isLoading ? <p className="text-sm text-muted-foreground">正在读取地点目录…</p> : null}
      {places.isError ? <p role="alert" className="text-sm text-destructive">地点目录加载失败，请重试。</p> : null}
      <div className="grid gap-2 lg:grid-cols-2">
        {allItems.map((place) => (
          <button
            key={place.id}
            type="button"
            className={cn(
              "min-h-20 rounded-[14px] border p-3 text-left transition hover:border-primary/45",
              editor?.id === place.id ? "border-primary bg-primary/5" : "border-border bg-card",
            )}
            onClick={() => { setEditor(editorFromPlace(place)); setNotice(""); }}
          >
            <span className="flex items-start justify-between gap-3">
              <span className="min-w-0">
                <strong className="block truncate text-sm">{place.canonicalName}</strong>
                <span className="mt-1 block truncate text-xs text-muted-foreground">
                  {place.aliases.length ? `别名：${place.aliases.join("、")}` : "暂无别名"} · {place.categoryLabel}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-1.5">
                <Badge variant={place.enabled ? "secondary" : "outline"}>{place.enabled ? "启用" : "停用"}</Badge>
                <Pencil className="size-4 text-muted-foreground" />
              </span>
            </span>
          </button>
        ))}
      </div>
      {!places.isLoading && !allItems.length ? <p className="rounded-[14px] border border-dashed p-6 text-center text-sm text-muted-foreground">没有匹配的地点。</p> : null}

      {editor ? (
        <form
          className="grid gap-4 rounded-[18px] border border-border bg-secondary/20 p-4"
          onSubmit={(event) => { event.preventDefault(); save.mutate(editor); }}
        >
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-semibold">{editor.id ? "编辑校园地点" : "新增校园地点"}</h3>
            <Button type="button" variant="ghost" onClick={() => setEditor(null)}>关闭</Button>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <label className="grid gap-1.5 text-sm font-semibold">正式名称<Input required maxLength={80} value={editor.canonicalName} onChange={(event) => update("canonicalName", event.target.value)} /></label>
            <label className="grid gap-1.5 text-sm font-semibold">校区<Input required maxLength={80} value={editor.campus} onChange={(event) => update("campus", event.target.value)} /></label>
            <label className="grid gap-1.5 text-sm font-semibold">别名（用顿号分隔）<Input maxLength={300} value={editor.aliases} onChange={(event) => update("aliases", event.target.value)} /></label>
            <label className="grid gap-1.5 text-sm font-semibold">分类
              <select className="min-h-10 rounded-md border border-input bg-background px-3 text-sm" value={editor.category} onChange={(event) => update("category", event.target.value as CampusPlaceCategory)}>
                {CAMPUS_PLACE_CATEGORIES.map((category) => <option key={category} value={category}>{CAMPUS_PLACE_CATEGORY_LABELS[category]}</option>)}
              </select>
            </label>
            <label className="grid gap-1.5 text-sm font-semibold">父地点
              <select className="min-h-10 rounded-md border border-input bg-background px-3 text-sm" value={editor.parentPlaceId} onChange={(event) => update("parentPlaceId", event.target.value)}>
                <option value="">无</option>
                {parents.map((place) => <option key={place.id} value={place.id}>{place.canonicalName} · {place.campus}</option>)}
              </select>
            </label>
            <label className="grid gap-1.5 text-sm font-semibold">排序值<Input required type="number" min={0} max={100000} value={editor.sortOrder} onChange={(event) => update("sortOrder", event.target.value)} /></label>
          </div>
          <label className="grid gap-1.5 text-sm font-semibold">核实地址（可选）<Input maxLength={200} value={editor.address} onChange={(event) => update("address", event.target.value)} /></label>
          <div className="grid gap-2 sm:grid-cols-3">
            <Toggle label="目录启用" checked={editor.enabled} onChange={(value) => update("enabled", value)} />
            <Toggle label="可用于即时互助" checked={editor.helpAllowed} onChange={(value) => update("helpAllowed", value)} />
            <Toggle label="可用于搭子集合" checked={editor.meetingAllowed} onChange={(value) => update("meetingAllowed", value)} />
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <label className="grid gap-1.5 text-sm font-semibold">来源类型
              <select className="min-h-10 rounded-md border border-input bg-background px-3 text-sm" value={editor.sourceType} onChange={(event) => update("sourceType", event.target.value as CampusPlaceSourceType)}>
                {(Object.keys(CAMPUS_PLACE_SOURCE_LABELS) as CampusPlaceSourceType[]).map((source) => <option key={source} value={source}>{CAMPUS_PLACE_SOURCE_LABELS[source]}</option>)}
              </select>
            </label>
            <label className="grid gap-1.5 text-sm font-semibold">来源说明<Input maxLength={300} value={editor.sourceNote} onChange={(event) => update("sourceNote", event.target.value)} /></label>
          </div>
          <label className="grid gap-1.5 text-sm font-semibold">本次修改原因（至少 4 个字）<Textarea required minLength={4} maxLength={300} value={editor.reason} onChange={(event) => update("reason", event.target.value)} /></label>
          {notice ? <p role="status" className="rounded-[12px] bg-secondary p-3 text-sm">{notice}</p> : null}
          <Button type="submit" disabled={save.isPending || editor.reason.trim().length < 4 || !editor.canonicalName.trim()} className="min-h-11 rounded-[12px]">
            {save.isPending ? "正在保存…" : "保存并记录审计"}
          </Button>
        </form>
      ) : null}
      {!editor && notice ? <p role="status" className="rounded-[12px] bg-secondary p-3 text-sm">{notice}</p> : null}
    </section>
  );
}
