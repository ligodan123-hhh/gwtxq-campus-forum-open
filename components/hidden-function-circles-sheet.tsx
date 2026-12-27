"use client";

import { EyeOff, RotateCcw } from "lucide-react";

import { MockSheet } from "@/components/mock-sheet";
import { Button } from "@/components/ui/button";
import type { Circle } from "@/lib/mock-data";

type HiddenFunctionCirclesSheetProps = {
  open: boolean;
  circles: Circle[];
  onClose: () => void;
  onRestore: (slug: string) => void;
};

export function HiddenFunctionCirclesSheet({
  open,
  circles,
  onClose,
  onRestore,
}: HiddenFunctionCirclesSheetProps) {
  return (
    <MockSheet
      open={open}
      title="已隐藏功能圈管理"
      description="功能圈默认加入，隐藏后可以在这里恢复显示，不会影响用户自建圈。"
      onClose={onClose}
    >
      {circles.length > 0 ? (
        <div className="grid gap-3">
          {circles.map((circle) => (
            <article
              key={circle.slug}
              className="flex min-w-0 items-center gap-3 rounded-[20px] bg-secondary/35 p-3"
            >
              <span className="flex size-12 shrink-0 items-center justify-center rounded-[18px] bg-background text-base font-black text-primary shadow-sm">
                {circle.shortName?.slice(0, 1) || circle.name.slice(0, 1)}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-black">{circle.name}</p>
                <p className="mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground">
                  {circle.description}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                className="h-10 shrink-0 rounded-full px-3"
                onClick={() => onRestore(circle.slug)}
              >
                <RotateCcw className="size-4" />
                恢复显示
              </Button>
            </article>
          ))}
        </div>
      ) : (
        <div className="grid place-items-center rounded-[24px] bg-secondary/30 px-5 py-10 text-center">
          <span className="flex size-14 items-center justify-center rounded-full bg-background text-primary shadow-sm">
            <EyeOff className="size-6" />
          </span>
          <p className="mt-4 text-base font-black">还没有隐藏的功能圈</p>
          <p className="mt-2 max-w-[260px] text-sm leading-6 text-muted-foreground">
            你隐藏的功能圈会在这里管理，恢复后会重新出现在圈子页和我的圈子里。
          </p>
        </div>
      )}
    </MockSheet>
  );
}
