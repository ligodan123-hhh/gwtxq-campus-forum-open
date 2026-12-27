import { cn } from "@/lib/utils";
import type { MarketPricingViewModel } from "@/lib/community/types";

export function MarketPricing({
  pricing,
  compact = false,
  tag = false,
  meta,
  className,
}: {
  pricing: MarketPricingViewModel;
  compact?: boolean;
  /** v2：以牛皮纸价签呈现（大厅卡片、详情页） */
  tag?: boolean;
  /** 价签下方的一行补充：成色 · 交易地点 */
  meta?: string;
  className?: string;
}) {
  return (
    <div
      data-market-price-tag={tag ? "kraft" : undefined}
      className={cn(
        "flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5",
        tag && "obj-kraft-tag w-fit min-w-[60%] pr-5",
        className,
      )}
    >
      <strong
        data-market-sale-price
        className={cn(
          "break-all font-black tabular-nums",
          tag ? "num text-current" : "text-primary",
          compact ? "text-[14px] leading-5" : tag ? "text-[28px] leading-8" : "text-[20px] leading-7",
        )}
      >
        {pricing.sale}
      </strong>
      {pricing.original ? (
        <del
          data-market-original-price
          className={cn(
            "break-all font-medium tabular-nums decoration-current",
            tag ? "text-current opacity-70" : "text-muted-foreground/70",
            compact ? "text-[10px]" : "text-xs",
          )}
        >
          原价 {pricing.original}
        </del>
      ) : null}
      {tag && meta ? (
        <span data-market-meta className="basis-full text-[12px] font-medium leading-4 opacity-90">{meta}</span>
      ) : null}
    </div>
  );
}
