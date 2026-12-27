import type { MarketPricingViewModel } from "@/lib/community/types";

function textValue(value: unknown) {
  return typeof value === "string" ? value.trim().slice(0, 60) : "";
}

function priceIdentity(value: string) {
  const normalized = value
    .replace(/^原价\s*[:：]?\s*/u, "")
    .replace(/^(?:人民币|rmb|cny)\s*/iu, "")
    .replace(/\s*(?:人民币|元)\s*$/u, "")
    .replace(/[¥￥\s,，]/gu, "")
    .toLocaleLowerCase("zh-CN");
  return /^\d+(?:\.\d+)?$/u.test(normalized)
    ? `numeric:${Number(normalized)}`
    : normalized;
}

function displayPrice(value: string) {
  const withoutOriginalLabel = value.replace(/^原价\s*[:：]?\s*/u, "").trim();
  return /^\d+(?:\.\d{1,2})?$/u.test(withoutOriginalLabel)
    ? `¥${withoutOriginalLabel}`
    : withoutOriginalLabel;
}

export function buildMarketPricing(
  saleValue: unknown,
  originalValue?: unknown,
): MarketPricingViewModel {
  const rawSale = textValue(saleValue);
  const rawOriginal = textValue(originalValue);
  const sale = rawSale ? displayPrice(rawSale) : "价格面议";
  const original = rawOriginal ? displayPrice(rawOriginal) : "";

  return {
    sale,
    original:
      original && priceIdentity(original) !== priceIdentity(sale)
        ? original
        : undefined,
  };
}

export function sanitizeMarketFeatureData<T extends Record<string, unknown>>(
  type: string,
  data: T,
): T {
  if (type !== "market") return data;
  const sanitized = { ...data } as T;
  const mutable = sanitized as Record<string, unknown>;
  for (const key of ["price", "originalPrice"] as const) {
    if (typeof mutable[key] === "string") {
      mutable[key] = mutable[key].trim().slice(0, 60);
    }
  }
  return sanitized;
}
