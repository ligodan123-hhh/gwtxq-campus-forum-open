"use client";

import Link from "next/link";
import { ArrowRight, Clock3, MapPin, Search, Umbrella, UsersRound } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useCampusNow } from "@/hooks/use-campus-now";
import type { CampusNowItem } from "@/lib/campus-now";

export function CampusNowStrip({ initialItems }: { initialItems?: CampusNowItem[] }) {
  const campusNow = useCampusNow(initialItems);
  if (!campusNow.loading && !campusNow.error && !campusNow.items.length) return null;
  return (
    <section
      aria-labelledby="campus-now-title"
      className="overflow-hidden rounded-[14px] bg-pine-deep text-[#E6F0EC]"
      data-testid="campus-now"
    >
      <div className="flex min-h-11 items-center gap-2 pl-3 pr-1">
        <span aria-hidden className="campus-live size-[7px] shrink-0 rounded-full bg-sun" />
        <h2 id="campus-now-title" className="text-[13px] font-bold text-sun">校园即时</h2>
        <span className="text-[11px] text-[#BFD9D0]">现在正在发生</span>
        <Link href="/circles" prefetch={false} className="press ml-auto inline-flex min-h-11 items-center gap-1 rounded-[10px] px-2.5 text-xs font-bold text-[#E6F0EC]">
          查看全部 <ArrowRight className="size-3.5" />
        </Link>
      </div>

      {campusNow.loading ? (
        <div className="flex gap-2 overflow-hidden px-3 pb-3" aria-label="正在加载校园此刻">
          {[0, 1].map((index) => <div key={index} className="h-[72px] min-w-[72%] animate-pulse rounded-[10px] bg-white/10" />)}
        </div>
      ) : campusNow.error ? (
        <div className="flex min-h-[72px] items-center justify-between gap-3 px-3 pb-3 text-xs text-[#BFD9D0]">
          <span>校园此刻暂时加载失败。</span>
          <Button type="button" size="sm" variant="outline" className="min-h-11 rounded-[12px] border-white/20 bg-transparent text-[#E6F0EC] hover:bg-white/10" onClick={() => void campusNow.retry()}>重试</Button>
        </div>
      ) : campusNow.items.length ? (
        <div className="flex snap-x snap-proximity gap-2 overflow-x-auto overscroll-x-contain px-3 pb-3 [scrollbar-width:none] [touch-action:pan-x] [&::-webkit-scrollbar]:hidden">
          {campusNow.items.slice(0, 5).map((item) => (
            <Link
              key={item.id}
              href={item.detailHref}
              prefetch={false}
              className="press min-h-[72px] min-w-[74%] snap-start rounded-[10px] bg-white/[0.07] px-3 py-2.5 sm:min-w-[60%]"
            >
              <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                <span className="inline-flex items-center gap-1 text-sun">
                  {item.kind === "help" ? (
                    <Umbrella className="size-3.5" />
                  ) : item.kind === "buddy" ? (
                    <UsersRound className="size-3.5" />
                  ) : (
                    <Search className="size-3.5" />
                  )}
                  {item.category}
                </span>
                <span className="text-[#BFD9D0]">{item.statusLabel}</span>
              </div>
              <h3 className="mt-1.5 line-clamp-1 text-[14px] font-bold text-white">{item.title}</h3>
              <p className="mt-1 flex items-center gap-1 truncate text-[11px] text-[#BFD9D0]">
                <MapPin className="size-3 shrink-0" />
                <span className="truncate">{item.placeName}</span>
                <Clock3 className="ml-1.5 size-3 shrink-0" />
                <span className="truncate">{item.timingLabel}{item.targetPeople ? ` · ${item.currentPeople}/${item.targetPeople} 人` : ""}</span>
              </p>
            </Link>
          ))}
        </div>
      ) : null}
    </section>
  );
}
