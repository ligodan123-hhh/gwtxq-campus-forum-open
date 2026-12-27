"use client";

import Link from "next/link";
import {
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  GripVertical,
  Pencil,
  X,
} from "lucide-react";

import { BadgeMedallion } from "@/components/badge-medallion";
import { MockSheet } from "@/components/mock-sheet";
import { Button } from "@/components/ui/button";
import type { BadgeDashboardItemView, BadgeShowcaseItem } from "@/lib/badge-experience";
import { cn } from "@/lib/utils";

export function BadgePageShell({
  title,
  description,
  backHref,
  children,
  trailing,
  tabs,
}: {
  title: string;
  description: string;
  backHref: string;
  children: ReactNode;
  trailing?: ReactNode;
  tabs?: Array<{
    value: string;
    label: string;
    href: string;
    active: boolean;
  }>;
}) {
  return (
    <div
      data-testid="badge-page-shell"
      className="mx-auto min-h-dvh w-full max-w-[520px] px-4 pb-[calc(env(safe-area-inset-bottom)+8.5rem)] pt-4"
    >
      <header className="frosted-nav sticky top-0 z-20 -mx-4 mb-4 flex h-14 items-center gap-2 px-4 shadow-navA">
        <Button asChild variant="ghost" size="icon" className="shrink-0 rounded-full border border-border/40 bg-background/70 shadow-sm">
          <Link href={backHref} aria-label="返回">
            <ArrowLeft className="size-5" />
          </Link>
        </Button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[18px] font-black tracking-tight">{title}</h1>
          <p className="truncate text-[11px] text-muted-foreground">{description}</p>
        </div>
        {trailing}
      </header>
      {tabs?.length ? (
        <nav
          aria-label="身份与成就分类"
          className="mb-4 frosted-chipbar rounded-[22px] p-1.5"
        >
          <div className="grid grid-cols-3 gap-1">
            {tabs.map((tab) => (
              <Link
                key={tab.value}
                href={tab.href}
                aria-current={tab.active ? "page" : undefined}
                className={cn(
                  "tap-feedback flex min-h-12 items-center justify-center rounded-[16px] px-2 text-[13px] font-bold transition-all duration-200",
                  tab.active
                    ? "bg-[var(--theme-gradient-primary)] text-background shadow-cardA"
                    : "text-foreground/60 hover:text-foreground/80",
                )}
              >
                {tab.label}
              </Link>
            ))}
          </div>
        </nav>
      ) : null}
      {children}
    </div>
  );
}

export type BadgeShowcaseLayout = Array<{
  slot: 1 | 2 | 3;
  badgeId: string | null;
}>;

export function ShowcaseCabinet({
  showcase,
  owner,
  onEdit,
  publicDetailBaseHref,
}: {
  showcase: BadgeShowcaseItem[];
  owner: boolean;
  onEdit?: () => void;
  publicDetailBaseHref?: string;
}) {
  return (
    <section className="accent-card p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-black">{owner ? "我的展示" : "公开展示"}</h2>
          <p className="mt-0.5 text-[12px] text-muted-foreground">
            {owner ? "主页展示三枚徽章，第 1 枚为主徽章" : "对方选择公开的校园成长记录"}
          </p>
        </div>
        {owner ? (
          <button
            type="button"
            className="tap-feedback flex h-10 items-center gap-1.5 rounded-[14px] bg-primary/12 px-3 text-[12px] font-bold text-primary border border-primary/15"
            onClick={onEdit}
          >
            <Pencil className="size-3.5" />
            编辑
          </button>
        ) : null}
      </div>

      <div className="mt-4 grid grid-cols-3 gap-3">
        {showcase.map(({ slot, primary, item }) => {
          const content = (
            <span className="flex min-w-0 flex-col items-center text-center rounded-[18px] bg-secondary/30 py-3 px-1 border border-border/30">
              <span className="relative">
                <BadgeMedallion
                  badgeId={item?.definition.id ?? `empty-${slot}`}
                  name={item?.definition.name ?? "未设置"}
                  category={item?.definition.category ?? "achievement"}
                  kind={item?.definition.kind ?? "achievement"}
                  level={item?.level ?? 0}
                  earned={Boolean(item)}
                  percent={item?.percent ?? 0}
                  className="size-[64px]"
                />
                {primary ? (
                  <span className="absolute -right-2 -top-1 rounded-[8px] bg-[var(--tint-coral)] px-1.5 py-0.5 text-[9px] font-black border border-[var(--tint-coral-border)] text-[var(--tint-coral-text)]">
                    主徽章
                  </span>
                ) : null}
              </span>
              <strong className="mt-3 line-clamp-2 min-h-8 text-[12px] leading-4 font-bold">
                {item?.definition.name ?? "待选择"}
              </strong>
              <span className="mt-1 text-[10px] text-muted-foreground font-semibold">
                {item
                  ? item.definition.kind === "growth"
                    ? `Lv.${item.level}`
                    : item.definition.kind === "functional"
                      ? "功能凭证"
                      : "已获得"
                  : `展示位 ${slot}`}
              </span>
            </span>
          );

          return item && publicDetailBaseHref ? (
            <Link
              key={slot}
              href={`${publicDetailBaseHref}/${item.definition.id}`}
              aria-label={`查看${item.definition.name}`}
              className="tap-feedback min-w-0"
            >
              {content}
            </Link>
          ) : (
            <div key={slot} className="min-w-0">
              {content}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function moveItem<T>(items: T[], from: number, to: number) {
  if (from === to) return items;
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

export function ShowcaseEditorSheet({
  open,
  showcase,
  items,
  busy,
  onClose,
  onSave,
}: {
  open: boolean;
  showcase: BadgeShowcaseItem[];
  items: BadgeDashboardItemView[];
  busy: boolean;
  onClose: () => void;
  onSave: (layout: BadgeShowcaseLayout) => void | Promise<void>;
}) {
  const [draft, setDraft] = useState<Array<BadgeDashboardItemView | null>>([
    null,
    null,
    null,
  ]);
  const [selectedSlot, setSelectedSlot] = useState(0);
  const [dragging, setDragging] = useState<number | null>(null);
  const holdTimer = useRef<number | null>(null);
  const dragIndex = useRef<number | null>(null);

  useEffect(() => {
    if (!open) return;
    setDraft(
      ([1, 2, 3] as const).map(
        (slot) => showcase.find((entry) => entry.slot === slot)?.item ?? null,
      ),
    );
    setSelectedSlot(0);
  }, [open, showcase]);

  function clearHold() {
    if (holdTimer.current !== null) window.clearTimeout(holdTimer.current);
    holdTimer.current = null;
  }

  function startHold(
    index: number,
    event: ReactPointerEvent<HTMLDivElement>,
  ) {
    clearHold();
    const target = event.currentTarget;
    const pointerId = event.pointerId;
    holdTimer.current = window.setTimeout(() => {
      dragIndex.current = index;
      setDragging(index);
      target.setPointerCapture(pointerId);
    }, 360);
  }

  function moveHeld(event: ReactPointerEvent<HTMLDivElement>) {
    if (dragIndex.current === null) return;
    const target = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>("[data-showcase-index]");
    const nextIndex = Number(target?.dataset.showcaseIndex);
    if (
      Number.isInteger(nextIndex) &&
      nextIndex >= 0 &&
      nextIndex <= 2 &&
      nextIndex !== dragIndex.current
    ) {
      setDraft((current) => moveItem(current, dragIndex.current!, nextIndex));
      dragIndex.current = nextIndex;
      setDragging(nextIndex);
      setSelectedSlot(nextIndex);
    }
  }

  function stopHold() {
    clearHold();
    dragIndex.current = null;
    setDragging(null);
  }

  function chooseBadge(item: BadgeDashboardItemView) {
    setDraft((current) => {
      const next = [...current];
      const existing = next.findIndex(
        (entry) => entry?.definition.id === item.definition.id,
      );
      if (existing >= 0 && existing !== selectedSlot) {
        [next[existing], next[selectedSlot]] = [
          next[selectedSlot],
          next[existing],
        ];
      } else {
        next[selectedSlot] = item;
      }
      return next;
    });
  }

  return (
    <MockSheet
      open={open}
      title="编辑徽章展示"
      description="长按拖动可排序；也可以使用左右移动按钮。第 1 位是主徽章。"
      onClose={onClose}
    >
      <div className="pb-4">
        <div className="grid grid-cols-3 gap-2">
          {draft.map((item, index) => (
            <div
              key={`${item?.definition.id ?? "empty"}-${index}`}
              data-showcase-index={index}
              className={cn(
                "relative min-w-0 touch-none rounded-2xl border bg-card p-2.5 text-center transition",
                selectedSlot === index
                  ? "border-primary ring-2 ring-primary/12"
                  : "border-border/65",
                dragging === index && "scale-[1.03] shadow-lg",
              )}
              onPointerDown={(event) => startHold(index, event)}
              onPointerMove={moveHeld}
              onPointerUp={stopHold}
              onPointerCancel={stopHold}
            >
              <GripVertical className="absolute left-1.5 top-1.5 size-3.5 text-muted-foreground" />
              <button
                type="button"
                aria-label={`选择展示位 ${index + 1}`}
                aria-pressed={selectedSlot === index}
                className="tap-feedback block w-full rounded-xl pt-2"
                onClick={() => setSelectedSlot(index)}
              >
                <span className="mx-auto block w-fit">
                  <BadgeMedallion
                    badgeId={item?.definition.id ?? `empty-${index}`}
                    name={item?.definition.name ?? "未设置"}
                    category={item?.definition.category ?? "achievement"}
                    kind={item?.definition.kind ?? "achievement"}
                    level={item?.level ?? 0}
                    earned={Boolean(item)}
                    percent={item?.percent ?? 0}
                    className="size-14"
                  />
                </span>
                <strong className="mt-2 block truncate text-[11px]">
                  {item?.definition.name ?? "空展示位"}
                </strong>
                <span className="mt-0.5 block text-[9px] text-muted-foreground">
                  {index === 0 ? "主徽章" : `展示位 ${index + 1}`}
                </span>
              </button>
              <div className="mt-2 flex items-center justify-center gap-1">
                <button
                  type="button"
                  className="tap-feedback grid size-8 place-items-center rounded-lg bg-secondary text-muted-foreground disabled:opacity-35"
                  aria-label={`将展示位 ${index + 1} 左移`}
                  disabled={index === 0}
                  onClick={(event) => {
                    event.stopPropagation();
                    setDraft((current) => moveItem(current, index, index - 1));
                    setSelectedSlot(index - 1);
                  }}
                >
                  <ChevronLeft className="size-4" />
                </button>
                <button
                  type="button"
                  className="tap-feedback grid size-8 place-items-center rounded-lg bg-secondary text-muted-foreground disabled:opacity-35"
                  aria-label={`将展示位 ${index + 1} 右移`}
                  disabled={index === 2}
                  onClick={(event) => {
                    event.stopPropagation();
                    setDraft((current) => moveItem(current, index, index + 1));
                    setSelectedSlot(index + 1);
                  }}
                >
                  <ChevronRight className="size-4" />
                </button>
                <button
                  type="button"
                  className="tap-feedback grid size-8 place-items-center rounded-lg bg-secondary text-muted-foreground disabled:opacity-35"
                  aria-label={`清空展示位 ${index + 1}`}
                  disabled={!item}
                  onClick={(event) => {
                    event.stopPropagation();
                    setDraft((current) =>
                      current.map((entry, entryIndex) =>
                        entryIndex === index ? null : entry,
                      ),
                    );
                  }}
                >
                  <X className="size-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-5 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold">
              选择展示位 {selectedSlot + 1}
            </h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              只显示已获得且允许公开的徽章
            </p>
          </div>
          <ArrowRight className="size-4 text-muted-foreground" />
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2">
          {items.length ? (
            items.map((item) => {
              const selected = draft.some(
                (entry) => entry?.definition.id === item.definition.id,
              );
              return (
                <button
                  key={item.definition.id}
                  type="button"
                  className={cn(
                    "tap-feedback flex min-h-[76px] items-center gap-2 rounded-2xl border p-2.5 text-left",
                    selected
                      ? "border-primary/45 bg-primary/5"
                      : "border-border/60 bg-card",
                  )}
                  onClick={() => chooseBadge(item)}
                >
                  <BadgeMedallion
                    badgeId={item.definition.id}
                    name={item.definition.name}
                    category={item.definition.category}
                    kind={item.definition.kind}
                    level={item.level}
                    earned
                    percent={100}
                    className="size-12"
                  />
                  <span className="min-w-0 flex-1">
                    <strong className="line-clamp-2 text-xs leading-4">
                      {item.definition.name}
                    </strong>
                    <span className="mt-1 block text-[10px] text-muted-foreground">
                      {selected ? "已在展示柜" : "点击选择"}
                    </span>
                  </span>
                  {selected ? (
                    <Check className="size-3.5 shrink-0 text-primary" />
                  ) : null}
                </button>
              );
            })
          ) : (
            <div className="col-span-2 rounded-2xl bg-secondary/45 p-5 text-center text-sm text-muted-foreground">
              还没有可展示的徽章。
            </div>
          )}
        </div>

        <div className="sticky bottom-0 mt-5 grid grid-cols-2 gap-2 border-t border-border/60 bg-background/95 pb-[env(safe-area-inset-bottom)] pt-3 backdrop-blur">
          <Button
            type="button"
            variant="secondary"
            className="min-h-11 rounded-xl"
            disabled={busy}
            onClick={onClose}
          >
            取消
          </Button>
          <Button
            type="button"
            className="min-h-11 rounded-xl"
            disabled={busy}
            onClick={async () => {
              await onSave(
                draft.map((item, index) => ({
                  slot: (index + 1) as 1 | 2 | 3,
                  badgeId: item?.definition.id ?? null,
                })),
              );
            }}
          >
            保存展示
          </Button>
        </div>
      </div>
    </MockSheet>
  );
}
